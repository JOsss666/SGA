import { withTransaction } from '../../app.js';
import SystemAIError from '../core/errors/SystemAIError.js';
import agentRegistry from '../agents/AgentRegistry.js';
import systemAIConfig from '../config/systemAIConfig.js';
import aiProjectService from './aiProjectService.js';

const fail = (message, statusCode = 400, code = 'INVALID_CHAT_REQUEST') => {
    throw new SystemAIError(message, { statusCode, code });
};
const id = value => {
    const result = Number(value);
    if (!Number.isSafeInteger(result) || result <= 0) fail('Identificador de conversación inválido.');
    return result;
};
// El historial anterior sigue disponible aunque aún no se hayan aplicado
// las columnas de preferencias. Los nombres usados en SQL son constantes.
const conversationColumns = async client => (await client.query(`SELECT
    bool_or(attname = 'pinned_at') AS has_pinned,
    bool_or(attname = 'deleted_at') AS has_deleted,
    bool_or(attname = 'project_id') AS has_project
    FROM pg_attribute
    WHERE attrelid = 'ai.conversations'::regclass AND attnum > 0 AND NOT attisdropped
        AND attname IN ('pinned_at', 'deleted_at', 'project_id')`)).rows[0];
const owner = async (client, auth, conversationId, lock = false) => {
    const result = await client.query(`SELECT c.* FROM ai.conversations c WHERE c.id = $1 AND c.company_id = $2 AND c.user_id = $3
        AND to_jsonb(c)->>'deleted_at' IS NULL ${lock ? 'FOR UPDATE' : ''}`,
        [id(conversationId), auth.companyId, auth.userId]);
    if (!result.rowCount) fail('Conversación no encontrada.', 404, 'CHAT_NOT_FOUND');
    return result.rows[0];
};
const validTitle = value => {
    if (typeof value !== 'string' || value.length > 200) fail('El título debe ser texto de hasta 200 caracteres.');
    return value.trim();
};

// Compara nombres sin distinguir mayúsculas ni tildes, también en bases con locale C.
const foldSql = expression => `translate(lower(${expression}),
    'áàäâéèëêíìïîóòöôúùüûñÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑ',
    'aaaaeeeeiiiioooouuuunaaaaeeeeiiiioooouuuun')`;

const ChatAiService = {
    async list(auth, status = 'active', search = '', { projectId, offset = 0 } = {}) {
        if (!['active', 'archived'].includes(status)) fail('Estado de conversación inválido.');
        if (typeof search !== 'string' || search.length > 200) fail('Texto de búsqueda inválido.');
        if (projectId !== undefined && projectId !== 'none'
            && (typeof projectId !== 'string' || !/^\d+$/.test(projectId) || !Number.isSafeInteger(Number(projectId)) || Number(projectId) <= 0)) {
            fail('Proyecto de conversación inválido.');
        }
        if ((typeof offset !== 'number' && typeof offset !== 'string') || !/^\d+$/.test(String(offset))
            || !Number.isSafeInteger(Number(offset)) || Number(offset) > 1000000) fail('Paginación inválida.');
        const term = search.trim();
        return withTransaction(async client => {
            const columns = await conversationColumns(client);
            const pinned = columns?.has_pinned ? 'c.pinned_at' : 'NULL::timestamptz AS pinned_at';
            const project = columns?.has_project ? 'c.project_id' : 'NULL::bigint';
            const visible = columns?.has_deleted ? 'AND c.deleted_at IS NULL' : '';
            const pinnedOrder = columns?.has_pinned ? 'c.pinned_at DESC NULLS LAST, ' : '';
            const values = [auth.companyId, auth.userId, status];
            const parameter = value => { values.push(value); return `$${values.length}`; };
            const matches = term ? `AND strpos(${foldSql("coalesce(c.title, '')")}, ${foldSql(`${parameter(term)}::text`)}) > 0` : '';
            const inProject = projectId === undefined ? '' : projectId === 'none'
                ? (columns?.has_project ? 'AND c.project_id IS NULL' : '')
                : (columns?.has_project ? `AND c.project_id = ${parameter(projectId)}::bigint` : 'AND false');
            const pagination = Number(offset) ? `OFFSET ${parameter(Number(offset))}` : '';
            return (await client.query(`SELECT c.id, c.title, c.status, ${pinned}, ${project} AS project_id,
                c.last_message_at, c.created_at, c.updated_at
                FROM ai.conversations c WHERE c.company_id = $1 AND c.user_id = $2 AND c.status = $3 ${visible} ${matches} ${inProject}
                ORDER BY ${pinnedOrder}c.last_message_at DESC NULLS LAST, c.id DESC LIMIT 100 ${pagination}`, values)).rows;
        });
    },
    async create(auth, title = '', projectId = null) {
        if (projectId !== null) return aiProjectService.createConversation(auth, validTitle(title), projectId);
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
        if (Object.keys(changes).some(key => !['title', 'status', 'pinned', 'deleted'].includes(key))) fail('Campo de conversación no permitido.');
        const title = changes.title === undefined ? null : validTitle(changes.title);
        const status = changes.status === undefined ? null : changes.status;
        const pinned = changes.pinned === undefined ? null : changes.pinned;
        const deleted = changes.deleted === undefined ? false : changes.deleted;
        if (status !== null && !['active', 'archived'].includes(status)) fail('Estado de conversación inválido.');
        if (pinned !== null && typeof pinned !== 'boolean') fail('Estado de fijación inválido.');
        if (typeof deleted !== 'boolean' || (changes.deleted !== undefined && !deleted)) fail('Estado de eliminación inválido.');
        if (title !== null && !title) fail('El título no puede estar vacío.');
        if (deleted && (title !== null || status !== null || pinned !== null)) fail('La eliminación debe solicitarse por separado.');
        if (title === null && status === null && pinned === null && !deleted) fail('No hay cambios que guardar.');
        return withTransaction(async client => {
            await owner(client, auth, conversationId, true);
            if (pinned === null && !deleted) {
                return (await client.query(`UPDATE ai.conversations c SET title = COALESCE($2, title), status = COALESCE($3, status), updated_at = now()
                    WHERE c.id = $1 AND c.company_id = $4 AND c.user_id = $5
                        AND to_jsonb(c)->>'deleted_at' IS NULL RETURNING c.*`,
                [id(conversationId), title, status, auth.companyId, auth.userId])).rows[0];
            }
            const columns = await conversationColumns(client);
            if (!columns?.has_pinned || !columns?.has_deleted) {
                fail('Para fijar o eliminar conversaciones se requiere la migración de preferencias.', 503, 'CHAT_PREFERENCES_UNAVAILABLE');
            }
            return (await client.query(`UPDATE ai.conversations SET title = COALESCE($2, title), status = COALESCE($3, status),
                pinned_at = CASE WHEN $4::boolean IS NULL THEN pinned_at WHEN $4 THEN COALESCE(pinned_at, now()) ELSE NULL END,
                deleted_at = CASE WHEN $5::boolean THEN now() ELSE deleted_at END, updated_at = now()
                WHERE id = $1 AND company_id = $6 AND user_id = $7 AND deleted_at IS NULL RETURNING *`,
            [id(conversationId), title, status, pinned, deleted, auth.companyId, auth.userId])).rows[0];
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
