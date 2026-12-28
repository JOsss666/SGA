/**
 * Guarda los planes de tareas. Es un complemento del chat: si la base falla o
 * la migración no se ha aplicado, el chat responde igual, solo que sin memoria
 * del plan.
 */

const UNDEFINED_TABLE = '42P01';
// Una pregunta sin respuesta deja de ofrecerse pasado este tiempo.
const PENDING_HOURS = 24;
// Un plan que quedó "running" por una caída se puede volver a tomar.
const STALE_MINUTES = 10;
const MAX_INPUT_CHARACTERS = 20000;

const resumable = `(status = 'waiting_user' AND updated_at > now() - interval '${PENDING_HOURS} hours'
    OR status = 'running' AND updated_at < now() - interval '${STALE_MINUTES} minutes'
        AND updated_at > now() - interval '${PENDING_HOURS} hours')`;

const visibleConversation = `EXISTS (SELECT 1 FROM ai.conversations c
    WHERE c.id = $1 AND c.company_id = $2 AND c.user_id = $3 AND to_jsonb(c)->>'deleted_at' IS NULL)`;

const defaultTransaction = async callback => {
    const { withTransaction } = await import('../../app.js');
    return withTransaction(callback);
};

export const createTaskPlanStore = ({ transaction = defaultTransaction } = {}) => {
    let warnedMissingTable = false;

    const safely = async (operation, fallback) => {
        try {
            return await transaction(operation);
        } catch (error) {
            if (error?.code !== UNDEFINED_TABLE) {
                console.error('No fue posible usar el plan de tareas:', error.message);
            } else if (!warnedMissingTable) {
                warnedMissingTable = true;
                console.warn('Falta aplicar la migración 20261219_001_ai_task_plans.sql: los planes no se guardan.');
            }
            return fallback;
        }
    };
    const owner = (context, conversationId) => [Number(conversationId), context.companyId, context.userId];

    return {
        findPending: (context, conversationId) => safely(async client => (await client.query(
            `SELECT id, input, question, plan, outcomes FROM ai.task_plans
             WHERE conversation_id = $1 AND company_id = $2 AND user_id = $3 AND ${visibleConversation} AND ${resumable}
             ORDER BY id DESC LIMIT 1`,
            owner(context, conversationId))).rows[0] || null, null),

        // Solo una solicitud puede retomar el plan, aunque lleguen dos a la vez.
        claim: (context, conversationId, planId) => safely(async client => (await client.query(
            `UPDATE ai.task_plans SET status = 'running', updated_at = now()
             WHERE id = $4 AND conversation_id = $1 AND company_id = $2 AND user_id = $3 AND ${resumable}`,
            [...owner(context, conversationId), planId])).rowCount === 1, false),

        release: (context, conversationId, planId) => safely(async client => (await client.query(
            `UPDATE ai.task_plans SET status = 'waiting_user', updated_at = now()
             WHERE id = $4 AND conversation_id = $1 AND company_id = $2 AND user_id = $3 AND status = 'running'`,
            [...owner(context, conversationId), planId])).rowCount === 1, false),

        save: (context, conversationId, { planId, runId, status, input, question, plan, outcomes }) => safely(async client => {
            const values = [
                ...owner(context, conversationId), runId ?? null, status,
                String(input).slice(0, MAX_INPUT_CHARACTERS), question || null,
                JSON.stringify(plan), JSON.stringify(outcomes)
            ];
            const result = planId
                ? await client.query(
                    `UPDATE ai.task_plans SET run_id = $4, status = $5, input = $6, question = $7,
                        plan = $8::jsonb, outcomes = $9::jsonb, updated_at = now()
                     WHERE id = $10 AND conversation_id = $1 AND company_id = $2 AND user_id = $3 RETURNING id`,
                    [...values, planId])
                : await client.query(
                    `INSERT INTO ai.task_plans (conversation_id, company_id, user_id, run_id, status, input, question, plan, outcomes)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb) RETURNING id`,
                    values);
            return result.rows[0]?.id ?? null;
        }, null),

        // El plan que se muestra al reabrir un chat: el de su última respuesta.
        findLatest: (context, conversationId) => safely(async client => (await client.query(
            `SELECT plan, outcomes, status FROM ai.task_plans
             WHERE conversation_id = $1 AND company_id = $2 AND user_id = $3
                AND ${visibleConversation}
                AND run_id = (SELECT MAX(id) FROM ai.runs WHERE conversation_id = $1)
             ORDER BY id DESC LIMIT 1`,
            owner(context, conversationId))).rows[0] || null, null)
    };
};

export default createTaskPlanStore();
