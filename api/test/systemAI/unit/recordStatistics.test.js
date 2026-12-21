import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStatisticsQueries, createRecordStatisticsExecutor } from '../../../systemAI/tools/executors/getRecordStatistics.executor.js';
import { shapeResult } from '../../../systemAI/tools/executors/sgaQuery.executor.js';

const context = { companyId: 7, userId: 1 };
const role = async () => ({ access: { modules: { process: { use: true } }, sections: {} } });
const args = { dataset: 'processes', group_by: 'day', type: "OP' OR 1=1 --", start_date: '2026-01-01' };

test('agrupa por día comercial, en orden y sin escribir valores en el SQL', () => {
    const sql = buildStatisticsQueries({ args, companyId: 7 });
    assert.deepEqual(sql.values, [7, '2026-01-01', "OP' OR 1=1 --"]);
    assert.ok(!sql.groups.includes('OR 1=1'));
    assert.match(sql.groups, /time_zone/);
    assert.match(sql.groups, /ORDER BY 1 ASC/);
});

test('rechaza agrupaciones y parámetros desconocidos', () => {
    assert.throws(() => buildStatisticsQueries({ args: { dataset: 'users', group_by: 'day' }, companyId: 7 }), /dataset/);
    assert.throws(() => buildStatisticsQueries({ args: { dataset: 'documents', group_by: 'hour' }, companyId: 7 }), /group_by/);
    assert.throws(() => buildStatisticsQueries({ args: { ...args, company_id: 1 }, companyId: 7 }), /permitidos/);
});

test('no entrega una serie incompleta y respeta el permiso del módulo', async () => {
    const tooMany = createRecordStatisticsExecutor({
        getRole: role,
        query: async sql => [true, sql.includes('__groups') ? [{ label: 'a', count: 1, __groups: 900 }] : [{ records: 900 }]]
    });
    await assert.rejects(tooMany({ arguments: args, context }), /900 grupos/);
    await assert.rejects(tooMany({ arguments: { dataset: 'transactions', group_by: 'month' }, context }), { code: 'STATISTICS_FORBIDDEN' });
});

test('una lista recortada se marca como muestra', () => {
    const rows = Array.from({ length: 3 }, () => ({ id: 1, __total_count: 796 }));
    assert.match(shapeResult({ id: 'x' }, rows).warning, /3 de 796/);
    assert.equal(shapeResult({ id: 'x' }, [{ id: 1 }]).warning, undefined);
});

test('"all" significa sin filtro, no un estado llamado all', () => {
    const sql = buildStatisticsQueries({ args: { dataset: 'processes', group_by: 'day', status: 'all', type: 'Todos' }, companyId: 7 });
    assert.deepEqual(sql.values, [7]);
    assert.ok(!sql.groups.includes('lower('));
});
