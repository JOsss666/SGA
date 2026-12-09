import { withTransaction } from '../../app.js';
import SystemAIError from '../core/errors/SystemAIError.js';
import agentRegistry from '../agents/AgentRegistry.js';
import systemAIConfig from '../config/systemAIConfig.js';

const fail = (message, statusCode = 400, code = 'INVALID_CHAT_REQUEST') => {
    throw new SystemAIError(message, { statusCode, code });
};
const id = value => {
    const result = Number(value);
    if (!Number.isSafeInteger(result) || result <= 0) fail('Identificador de conversación inválido.');
    return result;
};
const owner = async (client, auth, conversationId, lock = false) => {
    const result = await client.query(`SELECT * FROM ai.conversations WHERE id = $1 AND company_id = $2 AND user_id = $3 ${lock ? 'FOR UPDATE' : ''}`,
        [id(conversationId), auth.companyId, auth.userId]);
    if (!result.rowCount) fail('Conversación no encontrada.', 404, 'CHAT_NOT_FOUND');
    return result.rows[0];
};
const validTitle = value => {
    if (typeof value !== 'string' || value.length > 200) fail('El título debe ser texto de hasta 200 caracteres.');
    return value.trim();
};

const ChatAiService = {
    async list(auth, status = 'active') {
        if (!['active', 'archived'].includes(status)) fail('Estado de conversación inválido.');
        return withTransaction(async client => (await client.query(`SELECT id, title, status, last_message_at, created_at, updated_at
            FROM ai.conversations WHERE company_id = $1 AND user_id = $2 AND status = $3
            ORDER BY last_message_at DESC NULLS LAST, id DESC LIMIT 100`, [auth.companyId, auth.userId, status])).rows);
    },
    async create(auth, title = '') {
        return withTransaction(async client => (await client.query(`INSERT INTO ai.conversations (company_id, user_id, title)
            VALUES ($1, $2, $3) RETURNING *`, [auth.companyId, auth.userId, validTitle(title)])).rows[0]);
    },
    async messages(auth, conversationId) {
        return withTransaction(async client => {
            await owner(client, auth, conversationId);
            return (await client.query(`SELECT id, conversation_id, sequence, role, content, status, created_at, updated_at
                FROM ai.messages WHERE conversation_id = $1 ORDER BY sequence ASC LIMIT 1000`, [id(conversationId)])).rows;
        });
    },
    async runs(auth, conversationId) {
        return withTransaction(async client => {
            await owner(client, auth, conversationId);
            return (await client.query(`SELECT id, input_message_id, output_message_id, request_id, agent_id,
                provider, requested_model, model, tier, status, prompt_tokens, completion_tokens, total_tokens,
                cost, currency, duration_ms, provider_response_id, error_code, started_at, finished_at
                FROM ai.runs WHERE conversation_id = $1 ORDER BY id DESC LIMIT 1000`, [id(conversationId)])).rows;
        });
    },
    async update(auth, conversationId, changes) {
        if (!changes || typeof changes !== 'object' || Array.isArray(changes)) fail('Datos de conversación inválidos.');
        if (Object.keys(changes).some(key => !['title', 'status'].includes(key))) fail('Campo de conversación no permitido.');
        const title = changes.title === undefined ? null : validTitle(changes.title);
        const status = changes.status === undefined ? null : changes.status;
        if (status !== null && !['active', 'archived'].includes(status)) fail('Estado de conversación inválido.');
        if (title === null && status === null) fail('No hay cambios que guardar.');
        return withTransaction(async client => {
            await owner(client, auth, conversationId, true);
            return (await client.query(`UPDATE ai.conversations SET title = COALESCE($2, title), status = COALESCE($3, status), updated_at = now()
                WHERE id = $1 RETURNING *`, [id(conversationId), title, status])).rows[0];
        });
    },
    async start(data) {
        const { context, conversationId } = data;
        const agent = agentRegistry.get(data.agentId);
        const requestedModel = systemAIConfig.modelsById?.[data.model]?.model || systemAIConfig.modelTiers?.[data.tier] || agent.model || systemAIConfig.defaultModel;
        return withTransaction(async client => {
            const chat = await owner(client, { companyId: context.companyId, userId: context.userId }, conversationId, true);
            if (chat.status !== 'active') fail('La conversación está archivada.', 409, 'CHAT_ARCHIVED');
            const sequence = (await client.query('SELECT COALESCE(MAX(sequence), 0) + 1 AS next FROM ai.messages WHERE conversation_id = $1', [chat.id])).rows[0].next;
            const message = (await client.query(`INSERT INTO ai.messages (conversation_id, sequence, role, content, status)
                VALUES ($1, $2, 'user', $3, 'completed') RETURNING id`, [chat.id, sequence, data.input])).rows[0];
            const output = (await client.query(`INSERT INTO ai.messages (conversation_id, sequence, role, status)
                VALUES ($1, $2::bigint + 1, 'assistant', 'pending') RETURNING id`, [chat.id, sequence])).rows[0];
            const run = (await client.query(`INSERT INTO ai.runs (conversation_id, input_message_id, output_message_id, request_id, agent_id, requested_model, tier)
                VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [chat.id, message.id, output.id, context.requestId, data.agentId, requestedModel, data.tier ?? null])).rows[0];
            await client.query('UPDATE ai.conversations SET last_message_at = now(), updated_at = now() WHERE id = $1', [chat.id]);
            return { runId: run.id, outputId: output.id, conversationId: chat.id };
        });
    },
    async finish(record, status, result = {}, errorCode = null, partial = '') {
        return withTransaction(async client => {
            const usage = result.usage || {};
            await client.query(`UPDATE ai.messages SET content = $2, status = $3, updated_at = now() WHERE id = $1`,
                [record.outputId, result.output ?? partial, status]);
            await client.query(`UPDATE ai.runs SET status = $2, provider = $3, model = $4, prompt_tokens = $5,
                completion_tokens = $6, total_tokens = $7, cost = $8, duration_ms = $9,
                provider_response_id = $10, error_code = $11, finished_at = now() WHERE id = $1`,
                [record.runId, status, result.provider ?? null, result.model ?? null, usage.prompt_tokens ?? null,
                    usage.completion_tokens ?? null, usage.total_tokens ?? null, usage.cost ?? null, result.duration_ms ?? null,
                    result.response_id ?? null, errorCode]);
            await client.query('UPDATE ai.conversations SET last_message_at = now(), updated_at = now() WHERE id = $1', [record.conversationId]);
        });
    }
};
export default ChatAiService;
