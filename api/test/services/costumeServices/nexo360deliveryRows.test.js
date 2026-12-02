import test from 'node:test';
import assert from 'node:assert/strict';
import { groupByPreset } from '../../../services/presetMovementService.js';
import { buildDeliveryRows, getComponentDeliveries } from '../../../../costume-modules/nexo360/src/services/deliveryPresetRows.mjs';

// Componentes como los entrega el informe NEXO 360.
const component = (id, units, name = `Producto ${id}`) => ({ id, units, name });
// Vista como la responde getDocumentPresets: se arma con la transformación real.
const viewOf = (components, presetByItem) => groupByPreset(components.map(({ id, units }) => {
    const preset = presetByItem[id];
    return {
        id: String(id), units, total: 0,
        preset_movement_id: preset?.movement ?? null,
        preset_name: preset?.name, preset_quantity: preset?.quantity, preset_parameters: preset?.parameters ?? {}
    };
}));
const kit = { movement: '7', name: 'Kit vitrina', quantity: '2' };
const summary = rows => rows.map(row => [row.product.name, row.product.units]);
const delivered = (components, rows, values) => getComponentDeliveries(components, rows, values)
    .map(({ component: item, orderedQuantity, deliveredQuantity }) => [item.id, orderedQuantity, deliveredQuantity]);

test('agrupa los ítems de un preset en una fila y conserva los sobrantes sueltos', () => {
    // El producto 1 aparece en el preset y además como sobrante suelto.
    const components = [component(11, 4, 'Producto 1'), component(12, 3, 'Producto 3'),
        component(13, 2, 'Producto 2'), component(14, 1.5, 'Producto 1')];
    const rows = buildDeliveryRows(components, viewOf(components, { 11: kit, 13: kit }));
    assert.deepEqual(summary(rows), [['Kit vitrina', 2], ['Producto 3', 3], ['Producto 1', 1.5]]);
    assert.deepEqual(rows[0].componentKeys, ['11', '13']);
    assert.equal(rows[1].product, components[1], 'El ítem suelto queda igual');
});

test('muestra las medidas del preset y separa dos líneas del mismo preset', () => {
    const components = [component(1, 6), component(2, 8)];
    const area = { name: 'Aviso', quantity: 1, parameters: { measures: [{ label: 'Ancho', value: 2, unit: 'm' }] } };
    const rows = buildDeliveryRows(components, viewOf(components, {
        1: { ...area, movement: '7' }, 2: { ...area, movement: '8' }
    }));
    assert.deepEqual(summary(rows), [['Aviso · Ancho: 2 m', 1], ['Aviso · Ancho: 2 m', 1]]);
    assert.notEqual(rows[0].key, rows[1].key);
});

test('sin vista, con error o sin presets las filas son los mismos ítems', () => {
    const components = [component(1, 2), component(2, 3)];
    for (const view of [undefined, { error: 'fallo' }, viewOf(components, {})]) {
        const rows = buildDeliveryRows(components, view);
        assert.deepEqual(rows.map(row => row.product), components);
        assert.deepEqual(rows.map(row => row.key), ['1', '2']);
    }
});

test('no agrupa un preset incompleto', () => {
    const components = [component(1, 4), component(2, 2)];
    const view = viewOf(components, { 1: kit, 2: kit });
    const rows = buildDeliveryRows(components.slice(0, 1), view);
    assert.deepEqual(rows.map(row => row.product), [components[0]]);
});

test('por defecto se guardan las cantidades originales por ítem y en su orden', () => {
    const components = [component(1, 4), component(2, 3), component(3, 2)];
    const rows = buildDeliveryRows(components, viewOf(components, { 1: kit, 3: kit }));
    const expected = [[1, 4, '4'], [2, 3, '3'], [3, 2, '2']];
    assert.deepEqual(delivered(components, rows, {}), expected);
    assert.deepEqual(delivered(components, rows, { 'preset-7': '2' }), expected);
});

test('una entrega parcial del preset se reparte entre sus ítems sin tocar los sueltos', () => {
    const components = [component(1, 4), component(2, 3), component(3, 1)];
    const rows = buildDeliveryRows(components, viewOf(components, { 1: kit, 3: kit }));
    assert.deepEqual(delivered(components, rows, { 'preset-7': '1', 2: '2' }),
        [[1, 4, '2'], [2, 3, '2'], [3, 1, '0.5']]);
    assert.deepEqual(delivered(components, rows, { 'preset-7': '0' }),
        [[1, 4, '0'], [2, 3, '3'], [3, 1, '0']]);
    assert.deepEqual(delivered(components, rows, { 'preset-7': '' }),
        [[1, 4, ''], [2, 3, '3'], [3, 1, '']]);
});

test('el reparto proporcional no arrastra ruido decimal', () => {
    const components = [component(1, 0.3), component(2, 10)];
    const preset = { movement: '7', name: 'Kit', quantity: 3 };
    const rows = buildDeliveryRows(components, viewOf(components, { 1: preset, 2: preset }));
    assert.deepEqual(delivered(components, rows, { 'preset-7': '1' }),
        [[1, 0.3, '0.1'], [2, 10, '3.333333']]);
});
