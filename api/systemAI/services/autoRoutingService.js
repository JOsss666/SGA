import { getModelProvider } from '../providers/ModelProviderFactory.js';
import { fallbackPlan, planPrompt } from '../agents/orchestration/promptPlanner.js';

/**
 * Enruta un pedido del modo Automático. Nunca bloquea el chat: si el
 * planificador falla, responde el asistente general.
 */
export const routePrompt = async ({ input, history, files = [], pending = null, context, signal, provider }) => {
    const startedAt = Date.now();
    let outcome;
    try {
        outcome = await planPrompt({ input, history, files, pending, context, signal, provider: provider || getModelProvider() });
    } catch (error) {
        outcome = { plan: fallbackPlan(), usage: null, model: null, errorCode: error?.code || error?.name || 'PLANNER_FAILED' };
    }

    // Registro para medir aciertos, costo y demora. No incluye el texto del pedido.
    const { plan, usage, model, errorCode } = outcome;
    console.info(JSON.stringify({
        event: 'ai_plan',
        request_id: context.requestId,
        company_id: context.companyId,
        user_id: context.userId,
        agent_id: plan.agent_id,
        complexity: plan.complexity,
        tasks: plan.tasks.length,
        files: files.length,
        clarification: Boolean(plan.clarification),
        fallback: plan.fallback,
        resumes_pending: plan.resumes_pending,
        error_code: errorCode,
        model,
        total_tokens: usage?.total_tokens ?? null,
        cost: usage?.cost ?? null,
        duration_ms: Date.now() - startedAt
    }));

    return { plan, usage };
};
