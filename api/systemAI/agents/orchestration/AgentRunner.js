import systemAIConfig from '../../config/systemAIConfig.js';
import SystemAIError from '../../core/errors/SystemAIError.js';
import toolRegistry from '../../tools/ToolRegistry.js';
import ToolExecutor from '../../tools/ToolExecutor.js';
import { resolveAgentSkills } from '../../skills/skillRegistry.js';
import { createSearchResultSession } from '../../services/searchResultSession.js';
import { formatProjectContext } from '../../services/projectContext.js';
import { mergeUsage } from './usage.js';

export { mergeUsage };

const assertCostLimit = usage => {
    if (systemAIConfig.enforceCostLimit && Number(usage?.cost ?? 0) > systemAIConfig.maxCostPerRun) {
        throw new SystemAIError('La solicitud superó el costo máximo permitido.', {
            statusCode: 422,
            code: 'AI_MAX_COST_EXCEEDED'
        });
    }
};

const warnCost = (usage, context) => {
    const cost = Number(usage?.cost ?? 0);
    if (Number.isFinite(cost) && cost > systemAIConfig.maxCostPerRun) {
        console.warn(`Ejecución ${context.requestId} superó el costo configurado: ${cost}.`);
    }
};

// Evita que el modelo invente la compañía en la firma CC__ usando un ID de otro registro.
const companyInstruction = context => context?.companyId
    ? `company_id de la sesión, solo para la firma CC__: ${Number(context.companyId)}.`
    : null;

class AgentRunner {
    constructor({ agentRegistry, provider, tools = toolRegistry, toolExecutor = new ToolExecutor() }) {
        this.agentRegistry = agentRegistry;
        this.provider = provider;
        this.tools = tools;
        this.toolExecutor = toolExecutor;
    }

    // Prioridad: modelo elegido por el usuario (ya validado contra la
    // allowlist) > modelo del tier > modelo propio del agente > por defecto.
    resolveModel(agent, tier, modelId, purposeModel) {
        return systemAIConfig.modelsById?.[modelId]?.model
            || purposeModel
            || systemAIConfig.modelTiers?.[tier]
            || agent.model
            || systemAIConfig.defaultModel;
    }

    resolveInstructions(agent, mode, clock) {
        const modeInstruction = systemAIConfig.modeInstructions?.[mode];
        const skillInstructions = resolveAgentSkills(agent.skills).map(skill => skill.instructions);
        const dateInstruction = clock?.today
            ? `Hoy es ${clock.today} en la zona horaria de la compañía (${clock.timeZone}). Calcula "hoy", "ayer", "este mes" y otros periodos relativos a partir de esta fecha.`
            : null;
        return [agent.instructions, ...skillInstructions, modeInstruction, dateInstruction].filter(Boolean).join('\n');
    }

    // `toolIds` solo puede reducir las tools del agente, nunca ampliarlas.
    resolveTools(agent, toolIds) {
        const skillTools = resolveAgentSkills(agent.skills).flatMap(skill => skill.tools);
        const allowed = [...new Set([...(agent.tools || []), ...skillTools])];
        return this.tools.resolve(toolIds ? allowed.filter(id => toolIds.includes(id)) : allowed);
    }

    buildMessages(history, input, project) {
        const projectContext = formatProjectContext(project);
        const content = projectContext && typeof input === 'string'
            ? `${projectContext}\n\nSolicitud actual:\n${input}`
            : input;
        return [
            ...(history || []),
            ...(projectContext && typeof input !== 'string' ? [{ role: 'user', content: projectContext }] : []),
            { role: 'user', content }
        ];
    }

    async executeToolCalls({ result, messages, toolsByFunctionName, context, onToolCall, onToolResult, recoverToolErrors = false }) {
        messages.push(result.assistantMessage);
        for (const toolCall of result.toolCalls) {
            const tool = toolsByFunctionName.get(toolCall?.function?.name);
            if (!tool) {
                throw new SystemAIError('El modelo solicitó una tool no autorizada para este agente.', {
                    statusCode: 403,
                    code: 'AI_TOOL_NOT_ALLOWED'
                });
            }

            let args;
            try {
                args = JSON.parse(toolCall.function.arguments || '{}');
            } catch {
                throw new SystemAIError('El modelo produjo argumentos inválidos para la tool.', {
                    statusCode: 400,
                    code: 'INVALID_TOOL_ARGUMENTS'
                });
            }

            await onToolCall?.({ name: toolCall.function.name, arguments: args });
            let toolResult;
            try {
                toolResult = await this.toolExecutor.execute({ tool, arguments: args, context });
                if (tool.id === 'search-sga') context.searchResultSession?.remember(toolResult);
            } catch (error) {
                // Opt-in por agente: el modelo recibe el error y puede corregir la
                // llamada en vez de abortar toda la ejecución. Los permisos se
                // siguen respetando (la tool no se ejecutó).
                if (!recoverToolErrors) throw error;
                toolResult = { error: error?.message || 'La tool falló.', code: error?.code };
            }
            await onToolResult?.({ name: toolCall.function.name, result: toolResult });

            messages.push({
                role: 'tool',
                tool_call_id: toolCall.id,
                content: JSON.stringify(toolResult)
            });
        }
    }

    async run({ agentId, input, history, tier, model, mode, context, signal, onToolCall, onToolResult, toolIds, extraInstructions, maxSteps: stepLimit, purposeModel }) {
        const agent = this.agentRegistry.get(agentId);
        const runContext = { ...context, searchResultSession: context.searchResultSession || createSearchResultSession(context) };
        const startedAt = Date.now();

        const availableTools = this.resolveTools(agent, toolIds);
        const toolsByFunctionName = new Map(
            availableTools.map(tool => [tool.definition.function.name, tool])
        );
        const messages = this.buildMessages(history, input, context.project);
        const maxSteps = Math.max(1, Math.min(agent.limits?.maxSteps || 1, stepLimit || Infinity));
        let result;
        let usage = null;

        for (let step = 0; step < maxSteps; step += 1) {
            result = await this.provider.generate({
                model: this.resolveModel(agent, tier, model, purposeModel),
                instructions: [this.resolveInstructions(agent, mode, context.clock), companyInstruction(context), extraInstructions].filter(Boolean).join('\n'),
                input,
                messages,
                tools: availableTools.map(tool => tool.definition),
                outputSchema: agent.outputSchema,
                documentProcessing: agent.documentProcessing,
                maxOutputTokens: Math.min(
                    agent.limits?.maxOutputTokens || systemAIConfig.maxOutputTokens,
                    systemAIConfig.maxOutputTokens
                ),
                metadata: {
                    agentId,
                    companyId: context.companyId,
                    userId: context.userId,
                    requestId: context.requestId
                },
                signal
            });
            usage = mergeUsage(usage, result.usage);

            if (!result.toolCalls?.length) break;
            if (step === maxSteps - 1) {
                throw new SystemAIError('El agente excedió el número máximo de pasos.', {
                    statusCode: 422,
                    code: 'AI_MAX_STEPS_EXCEEDED'
                });
            }
            assertCostLimit(usage);

            await this.executeToolCalls({
                result,
                messages,
                toolsByFunctionName,
                context: runContext,
                onToolCall,
                onToolResult,
                recoverToolErrors: agent.limits?.recoverToolErrors === true
            });
        }

        warnCost(usage, context);

        if (!result?.output) {
            throw new SystemAIError('El agente no produjo una respuesta.', {
                statusCode: 502,
                code: 'EMPTY_AGENT_OUTPUT'
            });
        }

        return {
            agent: { id: agent.id, name: agent.name, version: agent.version },
            output: result.output,
            model: result.model,
            provider: result.provider,
            response_id: result.responseId,
            usage,
            duration_ms: Date.now() - startedAt,
            request_id: context.requestId
        };
    }

    async runStream({ agentId, input, history, tier, model, mode, context, signal, onDelta, onToolCall, onToolResult, toolIds, extraInstructions, purposeModel }) {
        const agent = this.agentRegistry.get(agentId);
        const runContext = { ...context, searchResultSession: context.searchResultSession || createSearchResultSession(context) };
        const startedAt = Date.now();
        const availableTools = this.resolveTools(agent, toolIds);
        const toolsByFunctionName = new Map(
            availableTools.map(tool => [tool.definition.function.name, tool])
        );
        const messages = this.buildMessages(history, input, context.project);
        const maxSteps = Math.max(1, agent.limits?.maxSteps || 1);
        let result;
        let usage = null;

        for (let step = 0; step < maxSteps; step += 1) {
            result = await this.provider.generateStream({
                model: this.resolveModel(agent, tier, model, purposeModel),
                instructions: [this.resolveInstructions(agent, mode, context.clock), companyInstruction(context), extraInstructions].filter(Boolean).join('\n'),
                input,
                messages,
                tools: availableTools.map(tool => tool.definition),
                maxOutputTokens: Math.min(
                    agent.limits?.maxOutputTokens || systemAIConfig.maxOutputTokens,
                    systemAIConfig.maxOutputTokens
                ),
                metadata: {
                    agentId,
                    companyId: context.companyId,
                    userId: context.userId,
                    requestId: context.requestId
                },
                signal,
                onDelta
            });
            usage = mergeUsage(usage, result.usage);

            if (!result.toolCalls?.length) break;
            if (step === maxSteps - 1) {
                throw new SystemAIError('El agente excedió el número máximo de pasos.', {
                    statusCode: 422,
                    code: 'AI_MAX_STEPS_EXCEEDED'
                });
            }
            assertCostLimit(usage);

            await this.executeToolCalls({
                result,
                messages,
                toolsByFunctionName,
                context: runContext,
                onToolCall,
                onToolResult,
                recoverToolErrors: agent.limits?.recoverToolErrors === true
            });
        }

        warnCost(usage, context);
        if (!result?.output) {
            throw new SystemAIError('El agente no produjo una respuesta.', {
                statusCode: 502,
                code: 'EMPTY_AGENT_OUTPUT'
            });
        }
        return {
            agent: { id: agent.id, name: agent.name, version: agent.version },
            output: result.output,
            model: result.model,
            provider: result.provider,
            response_id: result.responseId,
            usage,
            duration_ms: Date.now() - startedAt,
            request_id: context.requestId
        };
    }
}

export default AgentRunner;
