export const formatMeasures = parameters => (parameters?.measures ?? [])
    .map(measure => `${measure.label}: ${measure.value}${measure.unit ? ` ${measure.unit}` : ''}`)
    .join(' · ');

/**
 * Líneas de vista previa de un documento visto por presets: una por preset (una por
 * tarifa si sus ítems tienen impuestos distintos) y luego los ítems sin preset.
 *  - view: respuesta de getDocumentPresets
 *  - blockItems: ítems del formulario, con sus valores ya normalizados
 */
export function buildPresetPreviewLines(view, blockItems = []) {
    const presetLines = view.presets.flatMap(preset => preset.taxes.map(tax => {
        const taxItem = preset.items.find(item => String(item.tax_id ?? '') === String(tax.tax_id ?? ''));
        const note = preset.description && preset.description !== preset.name ? preset.description : '';
        return {
            id: `preset-${preset.preset_movement_id}-${tax.tax_id ?? 'sin-impuesto'}`,
            description: [preset.name, note, formatMeasures(preset.parameters)].filter(Boolean).join(' · '),
            units: preset.quantity,
            unit_value: tax.total / preset.quantity,
            tax_id: tax.tax_id,
            tax_rate: tax.tax_rate,
            tax_name: taxItem?.tax_name
        };
    }));
    const looseIds = new Set(view.items.map(item => String(item.id)));
    return [...presetLines, ...blockItems.filter(item => looseIds.has(String(item.id)))];
}
