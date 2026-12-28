import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createSearchResultSession } from '../../../systemAI/services/searchResultSession.js';
import { createGetSearchResultExecutor } from '../../../systemAI/tools/executors/getSearchResult.executor.js';
import generalAssistantAgent from '../../../systemAI/agents/definitions/generalAssistant.agent.js';
import { resolveAgentSkills } from '../../../systemAI/skills/skillRegistry.js';

const context = { companyId: 7, userId: 4 };
const search = { results: [{ category: 'thirdParties', records: [{ id: '42', names: 'Cámara' }] }] };

test('el detalle exige un resultado de la misma ejecución, usuario y compañía', async () => {
    const session = createSearchResultSession(context);
    const scoped = { ...context, searchResultSession: session };
    let allowed = true;
    let reads = 0;
    const execute = createGetSearchResultExecutor({
        canRead: async () => allowed,
        read: async (category, record, actor) => {
            reads++;
            assert.equal(category, 'thirdParties');
            assert.equal(actor.companyId, 7);
            return { record };
        }
    });
    const args = { category: 'thirdParties', id: 42 };
    const denied = error => error.code === 'SEARCH_RESULT_NOT_AUTHORIZED';
    await assert.rejects(() => execute({ arguments: args, context: scoped }), denied);
    session.remember(search);
    assert.equal((await execute({ arguments: args, context: scoped })).record.id, 42);
    await assert.rejects(() => execute({ arguments: { ...args, category: 'documents' }, context: scoped }), denied);
    await assert.rejects(() => execute({ arguments: args, context: { ...scoped, companyId: 8 } }), denied);
    await assert.rejects(() => execute({ arguments: args, context: { ...scoped, userId: 5 } }), denied);
    await assert.rejects(() => execute({ arguments: args, context: { ...context, searchResultSession: createSearchResultSession(context) } }), denied);
    allowed = false;
    await assert.rejects(() => execute({ arguments: args, context: scoped }), denied);
    assert.equal(reads, 1);
});

// Ejecutar con node --experimental-test-module-mocks --test.
test('la habilidad ofrece búsqueda y detalle y el runner registra los resultados', async () => {
    mock.module('../../../app.js', {
        exports: {
            useDataBase: async () => { throw new Error('No se permite acceder a la base de datos'); },
            queryDataBase: async () => { throw new Error('No se permite acceder a la base de datos'); }
        }
    });
    try {
        const { default: AgentRunner } = await import('../../../systemAI/agents/orchestration/AgentRunner.js');
        const [skill] = resolveAgentSkills(generalAssistantAgent.skills);
        assert.deepEqual(skill.tools, ['search-sga', 'get-search-result']);
        const session = createSearchResultSession(context);
        const tool = { id: 'search-sga' };
        const runner = new AgentRunner({
            agentRegistry: {},
            provider: {},
            toolExecutor: { execute: async () => search }
        });
        const messages = [];
        await runner.executeToolCalls({
            result: {
                assistantMessage: { role: 'assistant' },
                toolCalls: [{ id: 'call-1', function: { name: 'search_sga', arguments: '{}' } }]
            },
            messages, toolsByFunctionName: new Map([['search_sga', tool]]),
            context: { ...context, searchResultSession: session }
        });
        assert.equal(session.find(context, 'thirdParties', 42).id, 42);
        assert.equal(messages.at(-1).role, 'tool');
    } finally {
        mock.restoreAll();
    }
});
