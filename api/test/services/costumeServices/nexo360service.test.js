import test from 'node:test';
import assert from 'node:assert/strict';
import { createNexo360Service } from '../../../services/costumeServices/nexo360service.js';

const payload = () => ({
    company_id: 7, store_id: 23, thirdParty_id: 212, created_by: 83,
    items: [{ id: 1, units: 2 }, { id: 2, units: 0.5 }],
    componentValues: { 10: 5, 11: 2 }, instance_id: 1000
});

function fixture({ components, scope, instance, failure, prices, unassigned } = {}) {
    const events = [];
    const writes = [];
    const client = {
        async query(sql, values) {
            if (sql.includes('preset_movement_lines')) {
                assert.deepEqual(values.slice(1, 3), ['7', 100]);
                writes.push(['presetLines', structuredClone(values)]);
                return { rowCount: failure === 'presetLines' ? 0 : values[3].length };
            }
            if (sql.includes('"Inventory".preset_movements(')) {
                writes.push(['preset', structuredClone(values)]);
                return { rows: [{ id: 500 }] };
            }
            assert.equal(values[0], '7', 'Cada lectura debe delimitar la compañía');
            if (sql.includes('thirdparties_pricesList')) {
                assert.deepEqual(values, ['7', '212', '24']);
                return { rows: unassigned ? [] : [{ '?column?': 1 }] };
            }
            if (sql.includes('priceList_items')) {
                assert.equal(values[1], '24');
                assert.ok(sql.includes('unit_price'));
                return { rows: prices ?? [{ product_id: 10, unit_price: '7.5' }, { product_id: 11, unit_price: '20' }] };
            }
            if (sql.includes('AS store_ok')) return { rows: [scope ?? { store_ok: true, third_party_ok: true, user_ok: true }] };
            if (sql.includes('process_instance')) return { rows: [instance ?? { id: 1000, thirdParty_id: 212, step_id: 70 }] };
            assert.ok(sql.includes('preset.company_id = $1') || sql.includes('products&services'));
            return { rows: components ?? [
                { preset_id: 1, product_id: 10, units: '3', available_product_id: 10 },
                { preset_id: 1, product_id: 11, units: '0.5', available_product_id: 11 },
                { preset_id: 2, product_id: 10, units: '4', available_product_id: 10 }
            ] };
        }
    };
    const service = createNexo360Service({
        async withTransaction(callback) {
            events.push('BEGIN');
            try {
                const result = await callback(client);
                events.push('COMMIT');
                return result;
            } catch (error) {
                events.push('ROLLBACK');
                throw error;
            }
        },
        async registerDocument(info, options) {
            assert.equal(options.client, client);
            assert.equal(options.includeProcessFields, true);
            writes.push(['document', structuredClone(info)]);
            if (failure === 'document') return {};
            return { id: 100, ownSerial: 25 };
        },
        async registerPurchaseItems(info, docId, options) {
            assert.equal(options.client, client);
            assert.equal(docId, 100);
            writes.push(['items', structuredClone(info.items)]);
            return {
                status: failure === 'items' ? 'Error' : 'OK',
                items: info.items.map((_item, index) => ({ id: 900 + index }))
            };
        },
        async linkDocumentInstances(docId, info, options) {
            assert.equal(options.client, client);
            assert.equal(docId, 100);
            writes.push(['instances', structuredClone(info.instances)]);
            if (failure === 'instances') throw new Error('Fallo al vincular');
            return { status: info.instances.length ? 'OK' : 'skipped' };
        }
    });
    return { service, events, writes };
}

test('expande presets, conserva fracciones y registra la orden con el mismo cliente transaccional', async () => {
    const { service, events, writes } = fixture();
    const input = payload();
    const before = structuredClone(input);
    const order = await service.generateClientOrder(input);
    assert.deepEqual(input, before);
    assert.deepEqual(order.items.map(item => item.units), [6, 1, 2]);
    assert.deepEqual(order.items.map(item => item.total), [30, 2, 10]);
    assert.equal(order.total, 42);
    assert.equal(order.id, 100);
    assert.equal(writes[0][1].doc_type, 'Client Order');
    assert.deepEqual(writes.at(-1)[1], [{ instance_id: '1000', step_id: 70 }]);
    assert.deepEqual(events, ['BEGIN', 'COMMIT']);
});

test('transformPresets conserva líneas repetidas sin perder sus cantidades', async () => {
    const { service } = fixture();
    const items = await service.transformPresets([{ id: 2, units: 1 }, { id: 2, units: 2 }], { company_id: 7 });
    assert.deepEqual(items.map(item => item.units), [4, 8]);
});

test('rechaza cantidades e identificadores inválidos antes de abrir la transacción', async () => {
    for (const input of [
        { ...payload(), items: [] },
        { ...payload(), items: [{ id: 1, units: 0 }] },
        { ...payload(), items: [{ id: 1, units: Infinity }] },
        { ...payload(), company_id: '7;SELECT' },
        { ...payload(), created_by: true },
        { ...payload(), componentValues: undefined }
    ]) {
        const { service, events } = fixture();
        await assert.rejects(service.generateClientOrder(input));
        assert.deepEqual(events, []);
    }
});

test('rechaza presets inexistentes, vacíos o con productos de otra compañía antes de escribir', async () => {
    for (const components of [[], [{ preset_id: 1, product_id: 10, units: 3, available_product_id: null }]]) {
        const { service, writes, events } = fixture({ components });
        await assert.rejects(service.generateClientOrder(payload()), /preset/);
        assert.deepEqual(writes, []);
        assert.deepEqual(events, ['BEGIN', 'ROLLBACK']);
    }
});

test('rechaza referencias ajenas a la compañía y procesos de otro cliente', async () => {
    for (const options of [
        { scope: { store_ok: false, third_party_ok: true, user_ok: true } },
        { instance: { id: 1000, thirdParty_id: 999, step_id: 70 } }
    ]) {
        const { service, writes } = fixture(options);
        await assert.rejects(service.generateClientOrder(payload()), { statusCode: 422 });
        assert.deepEqual(writes, []);
    }
});

test('no inventa precios ni descarta diferencias en el total de origen', async () => {
    for (const input of [
        { ...payload(), componentValues: { 10: 5 } },
        { ...payload(), componentValues: { 10: -1, 11: 2 } },
        { ...payload(), total: 43 }
    ]) {
        const { service, writes } = fixture();
        await assert.rejects(service.generateClientOrder(input));
        assert.deepEqual(writes, []);
    }
});

test('propaga fallos de cada escritura para que withTransaction revierta la operación', async () => {
    for (const [failure, last] of [['document', 'document'], ['items', 'items'], ['presetLines', 'presetLines'], ['instances', 'instances']]) {
        const { service, events, writes } = fixture({ failure });
        await assert.rejects(service.generateClientOrder(payload()));
        assert.deepEqual(events, ['BEGIN', 'ROLLBACK']);
        assert.equal(writes.at(-1)[0], last);
    }
});

test('con priceList_id cobra unit_price de la lista e ignora componentValues', async () => {
    const { service, writes } = fixture();
    const order = await service.generateClientOrder({ ...payload(), priceList_id: 24, componentValues: { 10: 999, 11: 999 } });
    assert.deepEqual(order.items.map(item => item.unit_value), [7.5, 20, 7.5]);
    assert.deepEqual(order.items.map(item => item.total), [45, 20, 15]);
    assert.equal(order.total, 80);
    assert.equal(writes[0][1].total, 80);
});

test('con priceList_id funciona sin componentValues y falla si un componente no tiene precio', async () => {
    const ok = fixture();
    const result = await ok.service.generateClientOrder({ ...payload(), priceList_id: '24', componentValues: undefined });
    assert.equal(result.total, 80);
    const missing = fixture({ prices: [{ product_id: 10, unit_price: '7.5' }] });
    await assert.rejects(
        missing.service.generateClientOrder({ ...payload(), priceList_id: 24 }),
        { statusCode: 422, message: /sin precio en la lista 24: 11/ }
    );
    assert.deepEqual(missing.writes, []);
    assert.deepEqual(missing.events, ['BEGIN', 'ROLLBACK']);
});

test('rechaza una lista de precios que no está asignada al cliente de la orden', async () => {
    const { service, writes, events } = fixture({ unassigned: true });
    await assert.rejects(service.generateClientOrder({ ...payload(), priceList_id: 24 }), { statusCode: 422, message: /no está asignada/ });
    assert.deepEqual(writes, []);
    assert.deepEqual(events, ['BEGIN', 'ROLLBACK']);
});

test('permite importes cero explícitos y órdenes sin instancia', async () => {
    const { service, writes } = fixture();
    const result = await service.generateClientOrder({ ...payload(), instance_id: undefined, componentValues: { 10: 0, 11: 0 }, total: 0 });
    assert.equal(result.total, 0);
    assert.deepEqual(writes.at(-1)[1], []);
});

test('registra una agrupación por línea de preset y relaciona cada ítem con su cálculo', async () => {
    const { service, writes } = fixture({ components: [
        { preset_id: 1, preset_name: 'Caja', product_id: 10, units: '1', unit_measure: 'cm2', available_product_id: 10 },
        { preset_id: 1, preset_name: 'Caja', product_id: 11, units: '2', unit_measure: 'unit', available_product_id: 11 }
    ] });
    const order = await service.generateClientOrder({ ...payload(), items: [
        { id: 1, units: 2, areaWidth: 10, areaHeight: 5 }, { id: 1, units: 3, areaWidth: 4, areaHeight: 2 }
    ] });
    assert.deepEqual(order.items.map(item => item.units), [100, 4, 24, 6]);
    const headers = writes.filter(([name]) => name === 'preset').map(([, values]) => values);
    assert.deepEqual(headers.map(values => [values[2], values[3], values[4]]), [['1', 'Caja', 2], ['1', 'Caja', 3]]);
    assert.deepEqual(JSON.parse(headers[0][5]).measures.map(m => [m.key, m.value, m.unit]), [['width', 10, 'cm'], ['height', 5, 'cm']]);
    const lines = writes.filter(([name]) => name === 'presetLines').map(([, values]) => values.slice(3));
    assert.deepEqual(lines, [
        [[900, 901], ['1', '2'], ['area', 'unit'], [50, 1]],
        [[902, 903], ['1', '2'], ['area', 'unit'], [8, 1]]
    ]);
});

test('las órdenes por productos no registran presets', async () => {
    const { service, writes } = fixture({ components: [{ id: 10 }] });
    await service.generateClientOrder({ ...payload(), componentValues: undefined, items: [{ product_id: 10, units: 1, unit_value: 3 }] });
    assert.deepEqual(writes.map(([name]) => name), ['document', 'items', 'instances']);
});

const deliveryFixture = (stages) => {
    const linked = [];
    const client = {
        async query(sql, values) {
            assert.equal(values[0], '7', 'Cada lectura debe delimitar la compañía');
            if (sql.includes('"Process".process_instance')) {
                return { rows: stages.map((step_name, index) => ({
                    instance_id: String(1000 + index), process_id: '9',
                    own_serial: String(50 + index), step_name
                })) };
            }
            return { rows: [{ process_id: '9', step_id: '73' }] };
        }
    };
    const service = createNexo360Service({
        async linkDocumentInstances(docId, info) {
            linked.push([docId, info.instances]);
            return { status: 'OK' };
        }
    });
    const run = () => service.create4KDeliveryOrder({
        payload: { values: {
            parentInstanceIds: stages.map((_, index) => 1000 + index),
            deliveryNumber: '1', authorizedName: 'Entrega', deliveryDate: '2026-12-02'
        } },
        context: { company_id: '7', user_id: '83' },
        doc_id: 900
    }, { client });
    return { run, linked };
};

test('la orden de entrega se vincula cuando todos los procesos están en Terminando', async () => {
    const { run, linked } = deliveryFixture(['Terminando', ' terminando ']);
    await run();
    assert.equal(linked.length, 1);
});

test('la orden de entrega se rechaza si algún proceso no está en Terminando', async () => {
    for (const stage of ['En ejecución', 'Entregado a cliente', 'Facturado', null]) {
        const { run, linked } = deliveryFixture(['Terminando', stage]);
        await assert.rejects(run, (error) => {
            assert.equal(error.statusCode, 409);
            assert.match(error.message, /#51/);
            assert.doesNotMatch(error.message, /#50/);
            return true;
        });
        assert.equal(linked.length, 0);
    }
});

const advanceFixture = ({ company_id = '7', deliveryType = 'Total', advance } = {}) => {
    const advanced = [];
    const client = {
        async query(sql) {
            if (sql.includes('"Process".process_instance')) {
                assert.match(sql, /FOR UPDATE OF instance/);
                return { rows: [1000, 1001].map((instance_id, index) => ({
                    instance_id: String(instance_id), process_id: '9', own_serial: String(50 + index),
                    step_id: '72', step_name: 'Terminando'
                })) };
            }
            return { rows: [{ process_id: '9', step_id: '73' }] };
        }
    };
    const service = createNexo360Service({
        async linkDocumentInstances() { return { status: 'OK' }; },
        async advanceProcessInstance(received, info) {
            assert.equal(received, client, 'El avance usa la transacción de la entrega');
            advanced.push(info);
            return advance ? advance(info) : { success: true, nextStepId: '73' };
        }
    });
    const run = () => service.create4KDeliveryOrder({
        payload: { values: {
            parentInstanceIds: [1000, 1001, 1000], deliveryType,
            deliveryNumber: '1', authorizedName: 'Entrega', deliveryDate: '2026-12-03'
        } },
        context: { company_id, user_id: '83' },
        doc_id: 900
    }, { client });
    return { run, advanced };
};

test('la entrega total de 4K 360 avanza una vez cada proceso desde su etapa actual', async () => {
    const { run, advanced } = advanceFixture();
    const result = await run();
    assert.deepEqual(result.advancedInstances, ['1000', '1001']);
    assert.deepEqual(advanced.map(info => [info.company_id, info.instance_id, info.previous_step, info.user_id, info.bypassRoll]),
        [['7', '1000', '72', '83', true], ['7', '1001', '72', '83', true]]);
});

test('no avanza en entregas parciales ni para otras compañías', async () => {
    for (const options of [{ deliveryType: 'Parcial' }, { deliveryType: null }, { company_id: '8' }]) {
        const { run, advanced } = advanceFixture({ deliveryType: 'Total', ...options });
        assert.deepEqual((await run()).advancedInstances, []);
        assert.equal(advanced.length, 0);
    }
});

test('si un proceso no puede avanzar la entrega falla para que se revierta', async () => {
    for (const advance of [
        () => ({ success: false, message: 'El proceso ya ha finalizado.' }),
        () => { throw new Error('Hay ítems pendientes.'); }
    ]) {
        await assert.rejects(advanceFixture({ advance }).run, error => {
            assert.equal(error.statusCode, 409);
            assert.match(error.message, /#50: .*no se registró/);
            return true;
        });
    }
    const databaseError = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    await assert.rejects(advanceFixture({ advance: () => { throw databaseError; } }).run, error => error === databaseError);
});
