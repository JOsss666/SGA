export const formatMeasures = parameters => (parameters?.measures ?? [])
    .map(measure => `${measure.label}: ${measure.value}${measure.unit ? ` ${measure.unit}` : ''}`)
    .join(' · ');

const toCents = value => Math.round(Number(value) * 100);

// Valor de un ítem: unidades por valor unitario; si no hay valor unitario, su total.
const itemAmount = item => Number(item.unit_value) > 0
    ? (Number(item.units) || 0) * Number(item.unit_value)
    : Number(item.total) || 0;

/**
 * Cantidad y precio de una línea fiscal sin descuadres: si el total no se reparte
 * exacto (en centavos) entre la cantidad, se envía una sola unidad por el total.
 */
export function exactAmounts({ units, total }) {
    const quantity = Number(units);
    const price = toCents(total / quantity) / 100;
    return Math.abs(price * quantity - toCents(total) / 100) < 0.000001
        ? { quantity, price, suffix: '' }
        : { quantity: 1, price: toCents(total) / 100, suffix: ` (x${quantity})` };
}

/**
 * Líneas de un documento visto por presets: una por preset (una por tarifa si sus
 * ítems tienen impuestos distintos) y luego los ítems sin preset.
 *  - view: respuesta de getDocumentPresets
 *  - blockItems: ítems del documento o formulario, con sus valores vigentes
 */
export function buildPresetPreviewLines(view, blockItems = []) {
    const byId = new Map(blockItems.map(item => [String(item.id), item]));
    const presetLines = view.presets.flatMap(preset => preset.taxes.map(tax => {
        const items = preset.items
            .filter(item => String(item.tax_id ?? '') === String(tax.tax_id ?? ''))
            .map(item => byId.get(String(item.id)) ?? item);
        const total = items.reduce((sum, item) => sum + itemAmount(item), 0);
        const note = preset.description && preset.description !== preset.name ? preset.description : '';
        const name = [preset.name, note, formatMeasures(preset.parameters)].filter(Boolean).join(' · ');
        return {
            id: `preset-${preset.preset_movement_id}-${tax.tax_id ?? 'sin-impuesto'}`,
            code: `PRESET-${preset.preset_id ?? preset.preset_movement_id}`,
            service_name: name,
            units: preset.quantity,
            unit_value: total / preset.quantity,
            total,
            tax_id: tax.tax_id,
            tax_rate: tax.tax_rate,
            tax_name: items[0]?.tax_name
        };
    }));
    const looseIds = new Set(view.items.map(item => String(item.id)));
    return [...presetLines, ...blockItems.filter(item => looseIds.has(String(item.id)))];
}
