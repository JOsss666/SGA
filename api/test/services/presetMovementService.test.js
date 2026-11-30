import test from 'node:test';
import assert from 'node:assert/strict';
import { copyPresetMovements, getDocumentPresets, groupByPreset, toPresetFiscalLines } from '../../services/presetMovementService.js';

const row = (id, preset, extra = {}) => ({
    id, preset_movement_id: preset, preset_id: preset ? '1' : null, preset_name: preset ? 'Caja' : null,
    preset_quantity: preset ? '2' : null, preset_parameters: preset ? {} : null, tax_id: '247', tax_rate: '19', total: '100', ...extra
});

test('agrupa por línea de preset y deja aparte los ítems sueltos', () => {
    const result = groupByPreset([row(1, '8'), row(2, null, { total: '30' }), row(3, '7'), row(4, '8', { total: '50' })]);
    assert.deepEqual(result.presets.map(p => [p.preset_movement_id, p.total, p.unit_value, p.items.map(i => i.id)]),
        [['7', 100, 50, [3]], ['8', 150, 75, [1, 4]]]);
    assert.deepEqual(result.items.map(i => i.id), [2]);
    assert.equal(result.total, 280);
});

test('separa los totales del preset por impuesto', () => {
    const [preset] = groupByPreset([row(1, '7'), row(2, '7', { tax_id: null, tax_rate: null, total: '40' })]).presets;
    assert.deepEqual(preset.taxes, [
        { tax_id: '247', tax_rate: '19', total: 100 }, { tax_id: null, tax_rate: null, total: 40 }
    ]);
});

test('responde solo ítems o vacío cuando no hay presets', () => {
    assert.deepEqual(groupByPreset([row(1, null)]).presets, []);
    assert.deepEqual(groupByPreset([]), { presets: [], items: [], total: 0 });
});

test('consulta por compañía y documento, y valida los ids antes de consultar', async () => {
    const calls = [];
    const client = { async query(sql, values) { calls.push([sql, values]); return { rows: [row(1, '7')] }; } };
    const result = await getDocumentPresets(client, { company_id: 7, doc_id: 100 });
    assert.equal(result.doc_id, '100');
    assert.deepEqual(calls[0][1], ['7', '100']);
    assert.match(calls[0][0], /sm\.company_id = \$1 AND sm\.doc_id = \$2/);
    await assert.rejects(getDocumentPresets(client, { company_id: 7 }), { statusCode: 400 });
    assert.equal(calls.length, 1);
});

const sourceRows = () => [
    { preset_movement_id: '5', preset_id: '1', preset_name: 'Caja', quantity: '4', parameters: {}, description: 'A',
      service_movement_id: '10', component_units: '1', calc_basis: 'area', factor: '50', service_id: '100', units: '200' },
    { preset_movement_id: '5', preset_id: '1', preset_name: 'Caja', quantity: '4', parameters: {}, description: 'A',
      service_movement_id: '11', component_units: '2', calc_basis: 'unit', factor: '1', service_id: '101', units: '8' }
];
function copyFixture() {
    const writes = [];
    const client = { async query(sql, values) {
        if (sql.includes('"Inventory".preset_movements(')) { writes.push(['header', values]); return { rows: [{ id: 9 }] }; }
        if (sql.includes('INSERT INTO "Inventory".preset_movement_lines')) { writes.push(['lines', values]); return { rowCount: values[3].length }; }
        return { rows: sourceRows() };
    } };
    return { client, writes };
}
const copy = (client, items) => copyPresetMovements(client, { company_id: 7, doc_id: 900, source_doc_ids: ['50'], items });
const items = (first, second) => [
    { source_movement_id: '10', movement_id: 700, service_id: '100', units: first },
    { source_movement_id: '11', movement_id: 701, service_id: '101', units: second }
];

test('copia el preset completo, ajusta la cantidad a la proporción y guarda su origen', async () => {
    for (const [first, second, quantity] of [[200, 8, 4], [100, 4, 2]]) {
        const { client, writes } = copyFixture();
        assert.equal(await copy(client, items(first, second)), 1);
        assert.deepEqual([writes[0][1][4], writes[0][1][7]], [quantity, '5']);
        assert.deepEqual(writes[1][1].slice(3, 5), [[700, 701], ['1', '2']]);
    }
});

test('deja ítems sueltos si el preset llega incompleto o en proporciones distintas', async () => {
    for (const input of [items(200, 8).slice(0, 1), items(200, 4)]) {
        const { client, writes } = copyFixture();
        assert.equal(await copy(client, input), 0);
        assert.deepEqual(writes, []);
    }
});

test('rechaza orígenes repetidos o de otro producto y no consulta sin orígenes', async () => {
    const [first] = items(200, 8);
    await assert.rejects(copy(copyFixture().client, [first, first]), { statusCode: 422 });
    await assert.rejects(copy(copyFixture().client, items(200, 8).map(i => ({ ...i, service_id: '999' }))), { statusCode: 422 });
    assert.equal(await copy({ query: () => assert.fail('no debe consultar') }, [{ movement_id: 1 }]), 0);
});

test('las líneas fiscales agrupan por preset sin cambiar el total', async () => {
    const client = { async query() { return { rows: [10, 11, 12].map(id => ({
        service_movement_id: id, preset_movement_id: id === 12 ? 2 : 1, preset_id: 3, preset_name: 'Caja',
        quantity: id === 12 ? '3' : '2', parameters: { measures: [{ label: 'Ancho', value: 5, unit: 'cm' }] }
    })) }; } };
    const lines = await toPresetFiscalLines(client, 7, [
        { id: 10, total: '100', tax_rate: '19' }, { id: 11, total: '50', tax_rate: '19' },
        { id: 12, total: '100', tax_rate: '19' }, { id: 13, total: '9', units: 1, unit_value: 9 }
    ]);
    assert.deepEqual(lines.map(l => [l.service_name, l.units, l.unit_value, l.total]), [
        ['Caja', 2, 75, 150], ['Caja (x3)', 1, 100, 100], [undefined, 1, 9, '9']
    ]);
});
