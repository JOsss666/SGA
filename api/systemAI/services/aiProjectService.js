import { withTransaction } from '../../app.js';
import SystemAIError from '../core/errors/SystemAIError.js';

const fail = (message, statusCode = 400, code = 'INVALID_AI_PROJECT') => {
    throw new SystemAIError(message, { statusCode, code });
};

const projectId = value => {
    if ((typeof value !== 'number' && typeof value !== 'string')
        || (typeof value === 'string' && !/^\d+$/.test(value))) fail('Identificador inválido.');
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id <= 0) fail('Identificador de proyecto inválido.');
    return id;
};

const fields = { title: 200, objective: 2000, context: 12000, instructions: 4000 };
const validate = (data, partial = false) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)
        || Object.keys(data).some(key => !Object.hasOwn(fields, key))) fail('Datos de proyecto inválidos.');
    const result = {};
    for (const [key, max] of Object.entries(fields)) {
        if (data[key] === undefined && partial) continue;
        const value = data[key] ?? '';
        if (typeof value !== 'string' || value.length > max) fail(`El campo ${key} supera el límite permitido.`);
        result[key] = value.trim();
    }
    if ((!partial || Object.hasOwn(result, 'title')) && !result.title) fail('El nombre del proyecto es obligatorio.');
    if (partial && !Object.keys(result).length) fail('No hay cambios que guardar.');
    return result;
};

const requireProjects = async client => {
    const { rows } = await client.query("SELECT to_regclass('ai.projects') AS projects");
    if (!rows[0]?.projects) fail('La función de proyectos requiere aplicar la migración de proyectos.', 503, 'AI_PROJECTS_UNAVAILABLE');
};

const ownedProject = async (client, auth, id) => {
    const { rows } = await client.query(`SELECT * FROM ai.projects
        WHERE id = $1 AND company_id = $2 AND user_id = $3`, [projectId(id), auth.companyId, auth.userId]);
    if (!rows.length) fail('Proyecto no encontrado.', 404, 'AI_PROJECT_NOT_FOUND');
    return rows[0];
};

const ownedConversation = async (client, auth, id, lock = false) => {
    const { rows } = await client.query(`SELECT c.* FROM ai.conversations c
        WHERE c.id = $1 AND c.company_id = $2 AND c.user_id = $3
        AND to_jsonb(c)->>'deleted_at' IS NULL ${lock ? 'FOR UPDATE' : ''}`,
    [projectId(id), auth.companyId, auth.userId]);
    if (!rows.length) fail('Conversación no encontrada.', 404, 'CHAT_NOT_FOUND');
    return rows[0];
};

const aiProjectService = {
    async list(auth) {
        return withTransaction(async client => {
            await requireProjects(client);
            return (await client.query(`SELECT * FROM ai.projects WHERE company_id = $1 AND user_id = $2
                ORDER BY updated_at DESC, id DESC`, [auth.companyId, auth.userId])).rows;
        });
    },

    async create(auth, data) {
        const value = validate(data);
        return withTransaction(async client => {
            await requireProjects(client);
            return (await client.query(`INSERT INTO ai.projects (company_id, user_id, title, objective, context, instructions)
                VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            [auth.companyId, auth.userId, value.title, value.objective, value.context, value.instructions])).rows[0];
        });
    },

    async update(auth, id, data) {
        const value = validate(data, true);
        return withTransaction(async client => {
            await requireProjects(client);
            await ownedProject(client, auth, id);
            return (await client.query(`UPDATE ai.projects SET title = COALESCE($2, title),
                objective = COALESCE($3, objective), context = COALESCE($4, context),
                instructions = COALESCE($5, instructions), updated_at = now()
                WHERE id = $1 AND company_id = $6 AND user_id = $7 RETURNING *`,
            [projectId(id), value.title ?? null, value.objective ?? null, value.context ?? null,
                value.instructions ?? null, auth.companyId, auth.userId])).rows[0];
        });
    },

    async conversation(auth, id) {
        return withTransaction(client => ownedConversation(client, auth, id));
    },

    async forConversation(auth, id) {
        return withTransaction(async client => {
            const conversation = await ownedConversation(client, auth, id);
            return conversation.project_id ? ownedProject(client, auth, conversation.project_id) : null;
        });
    },

    async moveConversation(auth, id, target) {
        if (target === undefined) fail('Indica el proyecto o null para quitar la asociación.');
        const targetId = target === null ? null : projectId(target);
        return withTransaction(async client => {
            await requireProjects(client);
            await ownedConversation(client, auth, id, true);
            if (targetId !== null) await ownedProject(client, auth, targetId);
            return (await client.query(`UPDATE ai.conversations SET project_id = $2, updated_at = now()
                WHERE id = $1 AND company_id = $3 AND user_id = $4 RETURNING *`,
            [projectId(id), targetId, auth.companyId, auth.userId])).rows[0];
        });
    },

    async createConversation(auth, title, target) {
        return withTransaction(async client => {
            await requireProjects(client);
            const project = await ownedProject(client, auth, target);
            return (await client.query(`INSERT INTO ai.conversations (company_id, user_id, title, project_id)
                VALUES ($1, $2, $3, $4) RETURNING *`, [auth.companyId, auth.userId, title, project.id])).rows[0];
        });
    }
};

export default aiProjectService;
