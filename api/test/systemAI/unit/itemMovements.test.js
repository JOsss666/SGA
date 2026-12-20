import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildItemMovementFilters, createItemMovementsExecutor } from '../../../systemAI/tools/executors/getItemMovements.executor.js';

const role = async () => ({ access: { modules: { inventory: { use: true } }, sections: {} } });
const context = { companyId: 7, userId: 1 };

test('los valores del usuario viajan como parámetros y la compañía sale del contexto', () => {
    const { where, values } = buildItemMovementFilters({
        companyId: 7,
        args: { start_date: '2026-12-01', end_date: '2026-12-19', product: "caja' OR 1=1 --", document_types: ['Client Order'] }
    });
    assert.equal(values[0], 7);
    assert.ok(!where.includes('OR 1=1'));
    assert.ok(where.includes("NOT IN ('cancelled', 'draft')"));
    assert.deepEqual(values.slice(1, 4), ['2026-12-01', '2026-12-19', ['Client Order']]);
});

test('rechaza parámetros, fechas y tipos que no existen', () => {
    for (const args of [{ initial_date: '2026-12-01' }, { start_date: '2026-13-01' }, { document_types: ['Otro'] }, { company_id: 1 }]) {
        assert.throws(() => buildItemMovementFilters({ args, companyId: 7 }), /permitidos|fecha|admite/);
    }
});

test('devuelve totales por producto y preset sin consultar el detalle si no se pide', async () => {
    const sentences = [];
    const run = createItemMovementsExecutor({
        getRole: role,
        query: async sql => {
            sentences.push(sql);
            return sql.includes('applied') ? [false, []] : [true, [{ product_name: 'Caja', units: 3, __total: 1 }]];
        }
    });
    const result = await run({ arguments: {}, context });
    assert.equal(sentences.length, 2);
    assert.equal(result.total_count, 1);
    assert.deepEqual(result.by_preset, []);
    assert.ok(!('__total' in result.by_product[0]));
});

test('sin permiso de inventario no consulta nada', async () => {
    const run = createItemMovementsExecutor({
        getRole: async () => ({ access: { modules: {}, sections: {} } }),
        query: async () => { throw new Error('no debía consultar'); }
    });
    await assert.rejects(run({ arguments: {}, context }), { code: 'ITEM_MOVEMENTS_FORBIDDEN' });
});
