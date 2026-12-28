import test from 'node:test';
import assert from 'node:assert/strict';
import generalAssistantAgent from '../../../systemAI/agents/definitions/generalAssistant.agent.js';
import { resolveAgentSkills } from '../../../systemAI/skills/skillRegistry.js';
import searchSgaTool from '../../../systemAI/tools/definitions/searchSga.tool.js';
import { buildSearchOptions, createSearchSgaExecutor } from '../../../systemAI/tools/executors/searchSga.executor.js';

const context = { companyId: 12, userId: 34 };

test('el asistente general habilita la habilidad y su herramienta de lectura', () => {
    const [skill] = resolveAgentSkills(generalAssistantAgent.skills);
    assert.equal(skill.id, 'global-search');
    assert.ok(skill.tools.includes(searchSgaTool.id));
    assert.equal(searchSgaTool.operation, 'read');
    assert.throws(() => resolveAgentSkills(['unknown']), error => error.code === 'SKILL_NOT_FOUND');
});

test('la búsqueda usa la identidad del contexto y valida importes y filtros', () => {
    assert.deepEqual(buildSearchOptions({ query: ' 1250.50 ', match: 'amount', category: 'documents', page: 2 }, context), {
        query: '1250.50',
        options: { company_id: 12, user_id: 34, category: 'documents', match: 'amount', page: 2 }
    });
    assert.throws(() => buildSearchOptions({ query: '1.250,50', match: 'amount' }, context));
    assert.throws(() => buildSearchOptions({ query: '1250', match: 'amount', category: 'thirdParties' }, context));
    assert.throws(() => buildSearchOptions({ query: 'Ana' }, { companyId: 12 }));
    assert.throws(() => buildSearchOptions({ query: 'Ana', page: 0 }, context));
});

test('devuelve coincidencias y distingue categorías con error', async () => {
    const execute = createSearchSgaExecutor(async (query, options) => {
        assert.equal(query, 'Ana');
        assert.equal(options.company_id, 12);
        assert.equal(options.user_id, 34);
        return [
            { title: 'thirdParties', status: 'OK', results: [{ id: 1, names: 'Ana' }] },
            { title: 'documents', status: 'ERROR', results: [] }
        ];
    });
    const result = await execute({ arguments: { query: 'Ana' }, context });
    assert.equal(result.returned_count, 1);
    assert.deepEqual(result.failed_categories, ['documents']);
    assert.equal(result.results[0].category, 'thirdParties');
});
