import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { QUERY_CATALOG } from '../../../systemAI/tools/queries/queryCatalog.js';
import { buildParams, createSgaQueryExecutors, extractData, shapeResult } from '../../../systemAI/tools/executors/sgaQuery.executor.js';

const context = { companyId: 12, userId: 34 };
const fullRole = async () => ({ access: {
    modules: Object.fromEntries(['process', 'inventory', 'treasury', 'facturation', 'contability'].map(key => [key, { use: true }])),
    sections: Object.fromEntries(['thirdparties', 'users', 'concepts', 'cashBoxes', 'products'].map(key => [key, { overAll: true }]))
} });
const emptyRole = async () => ({ access: {} });
const entry = id => QUERY_CATALOG.find(item => item.id === id);
const recorder = result => {
    const calls = [];
    return { calls, invoke: async (item, payload) => { calls.push([item.id, payload]); return result(item); } };
};

test('cada consulta del catálogo apunta a un controlador que existe', () => {
    assert.equal(new Set(QUERY_CATALOG.map(item => item.id)).size, QUERY_CATALOG.length);
    for (const item of QUERY_CATALOG) {
        const url = new URL(`../../../controllers/${item.controller}`, import.meta.url);
        assert.ok(existsSync(url), item.id);
        assert.match(readFileSync(url, 'utf8'), new RegExp(`\\b${item.method}\\b`), item.id);
        assert.doesNotMatch(item.method, /^(create|update|delete|new|register|open|close|block|unblock|disable|insert|save)/i, item.id);
    }
});

test('solo admite parámetros declarados y con su tipo', () => {
    const things = entry('third_parties');
    assert.deepEqual(buildParams(things, { limit: 5 }), { limit: 5 });
    // Estos controladores interpolan en el SQL: nada de texto donde va un número.
    assert.throws(() => buildParams(things, { limit: '1; DROP TABLE x' }));
    assert.throws(() => buildParams(things, { company_id: 1 }));
    assert.throws(() => buildParams(entry('process_history'), { limint: '1 OR 1=1' }));
    assert.throws(() => buildParams(entry('monthly_sales_report'), { start_date: '2026-02-30', end_date: '2026-03-01' }));
    assert.throws(() => buildParams(entry('third_party_details'), {}));
});

test('la compañía y el usuario salen siempre del contexto', async () => {
    const { calls, invoke } = recorder(() => [true, [{ id: 1 }]]);
    const { run } = createSgaQueryExecutors({ invoke, getRole: fullRole });
    await run({ arguments: { query: 'available_processes' }, context });
    assert.deepEqual(calls[0][1], { user_id: 34, company_id: 12 });
});

test('el rol decide qué consultas se ven y se ejecutan', async () => {
    const { calls, invoke } = recorder(() => [true, []]);
    const { list, run } = createSgaQueryExecutors({ invoke, getRole: emptyRole });
    const visible = (await list({ context })).queries.map(item => item.query);
    assert.ok(visible.includes('stores'));
    assert.ok(!visible.includes('users') && !visible.includes('receivables'));
    await assert.rejects(run({ arguments: { query: 'users' }, context }), error => error.code === 'SGA_QUERY_FORBIDDEN');
    const outsider = createSgaQueryExecutors({ invoke, getRole: async () => null });
    await assert.rejects(outsider.run({ arguments: { query: 'stores' }, context }), error => error.code === 'SGA_QUERY_FORBIDDEN');
    assert.equal(calls.length, 0);
});

test('un registro de otra compañía no se consulta', async () => {
    const { calls, invoke } = recorder(() => [false, []]);
    const { run } = createSgaQueryExecutors({ invoke, getRole: fullRole });
    await assert.rejects(run({ arguments: { query: 'cash_register_report', params: { shift_id: 9 } }, context }),
        error => error.code === 'SGA_QUERY_RECORD_NOT_FOUND');
    assert.deepEqual(calls.map(([id]) => id), ['register_shifts']);
});

test('quita secretos, recorta y distingue vacío de error', () => {
    const rows = Array.from({ length: 50 }, (_, index) => ({ user_id: index, user_name: 'Ana', password: 'x', user_key: 'y' }));
    const users = shapeResult(entry('users'), rows, 10);
    assert.equal(users.total_count, 50);
    assert.equal(users.returned_count, 10);
    assert.deepEqual(users.records[0], { user_id: 0, user_name: 'Ana' });
    const raw = shapeResult(entry('stores'), [{ id: 1, access_key: 'z', token: 't', nested: { password_hash: 'h', ok: 1 } }]);
    assert.deepEqual(raw.records[0], { id: 1, nested: { ok: 1 } });
    assert.deepEqual(extractData([false, []]), []);
    assert.deepEqual(extractData({ status: 'OK', advances: [1] }), [1]);
    assert.throws(() => extractData([false, { code: '42601' }]));
    assert.throws(() => extractData({ status: 'Error', message: 'x' }));
});
