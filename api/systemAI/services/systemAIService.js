import agentRegistry from '../agents/AgentRegistry.js';
import AgentRunner from '../agents/orchestration/AgentRunner.js';
import systemAIConfig, { validateSystemAIConfig } from '../config/systemAIConfig.js';
import { getModelProvider } from '../providers/ModelProviderFactory.js';
import TaskOrchestrator from '../agents/orchestration/TaskOrchestrator.js';
import { createSearchResultSession } from './searchResultSession.js';

const systemAIService = {
    health() {
        const configurationErrors = validateSystemAIConfig();
        return {
            enabled: systemAIConfig.enabled,
            ready: configurationErrors.length === 0,
            provider: systemAIConfig.provider,
            configured_agents: agentRegistry.list().length,
            configuration_errors: configurationErrors
        };
    },

    listAgents() {
        return agentRegistry.list();
    },

    listModels() {
        return systemAIConfig.availableModels.map(({ id, label, brand, description }) => ({
            id, label, brand, description
        }));
    },

    async runAgent(data) {
        const runner = new AgentRunner({
            agentRegistry,
            provider: getModelProvider()
        });
        return runner.run(data);
    },

    async streamAgent(data, handlers = {}) {
        const runner = new AgentRunner({
            agentRegistry,
            provider: getModelProvider()
        });
        return runner.runStream({ ...data, ...handlers });
    },

    isAction(plan) {
        return Boolean(plan?.tasks?.some(task => task.tools.some(tool => tool.startsWith('propose-'))));
    },

    shouldOrchestrate(plan) {
        return Boolean(plan)
            && plan.agent_id === 'general-assistant'
            && plan.complexity === 'compound'
            && !plan.clarification
            // Preparar una acción necesita todos los datos en una sola conversación con las tools.
            && !systemAIService.isAction(plan);
    },

    async streamPlan(data, handlers = {}) {
        const orchestrator = new TaskOrchestrator({
            runner: new AgentRunner({ agentRegistry, provider: getModelProvider() }),
            searchResultSession: createSearchResultSession(data.context),
            taskModel: systemAIConfig.taskModel,
            costLimit: systemAIConfig.enforceCostLimit ? systemAIConfig.maxCostPerRun : Infinity
        });
        return orchestrator.runStream({ ...data, ...handlers });
    }
};

export default systemAIService;
