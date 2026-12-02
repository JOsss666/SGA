// Filas de la orden de entrega: los ítems de un preset registrado en la orden de
// cliente se ven como una sola fila; lo que se guarda sigue siendo por ítem.
import { formatMeasures } from "../../../../Facturation/Facturation/src/modules/userApp/components/presetPreviewLines.js";

export const getProductQuantity = (product) => {
    const quantity = Number(
        product?.units ??
            product?.quantity ??
            product?.orderedUnits ??
            product?.requestedUnits
    );

    return Number.isFinite(quantity) && quantity >= 0 ? quantity : 0;
};

const getComponentKey = (component, index) => String(component.id ?? index);

/**
 * components: ítems de la orden tal como los entrega el informe.
 * view: respuesta de getDocumentPresets; sin ella (o con error) no se agrupa.
 * Un preset se agrupa solo si todos sus ítems están en la orden; los demás ítems
 * quedan igual. Cada fila ocupa el lugar de su primer ítem.
 * Devuelve [{ key, product, componentKeys }].
 */
export function buildDeliveryRows(components = [], view) {
    const keys = components.map(getComponentKey);
    const available = new Set(keys);
    const rowByComponent = new Map();

    for (const preset of view?.presets ?? []) {
        const componentKeys = preset.items.map((item) => String(item.id));
        const complete =
            Number(preset.quantity) > 0 &&
            componentKeys.length > 0 &&
            componentKeys.every((key) => available.has(key) && !rowByComponent.has(key));

        if (!complete) continue;

        const note =
            preset.description && preset.description !== preset.name ? preset.description : "";
        const row = {
            key: `preset-${preset.preset_movement_id}`,
            product: {
                name: [preset.name, note, formatMeasures(preset.parameters)]
                    .filter(Boolean)
                    .join(" · "),
                units: Number(preset.quantity),
            },
            componentKeys,
        };

        componentKeys.forEach((key) => rowByComponent.set(key, row));
    }

    const added = new Set();

    return components.flatMap((component, index) => {
        const key = keys[index];
        const row = rowByComponent.get(key) ?? { key, product: component, componentKeys: [key] };

        if (added.has(row)) return [];
        added.add(row);

        return [row];
    });
}

// En una fila de preset la cantidad entregada está en presets: cada ítem recibe la
// misma proporción de lo que pidió.
const scaleQuantity = (ordered, rowOrdered, delivered) => {
    if (delivered === "") return "";
    if (Number(delivered) === rowOrdered) return String(ordered);

    return String(Number(((ordered * Number(delivered)) / rowOrdered).toFixed(6)));
};

/**
 * Cantidades por ítem, en el orden original de la orden.
 * deliveredByRow: { [row.key]: valor digitado }; sin valor se entrega todo.
 */
export function getComponentDeliveries(components = [], rows = [], deliveredByRow = {}) {
    const rowByComponent = new Map(
        rows.flatMap((row) => row.componentKeys.map((key) => [key, row]))
    );

    return components.map((component, index) => {
        const row = rowByComponent.get(getComponentKey(component, index));
        const orderedQuantity = getProductQuantity(component);
        const delivered = deliveredByRow[row.key];
        let deliveredQuantity = String(orderedQuantity);

        if (delivered !== undefined) {
            deliveredQuantity =
                row.product === component
                    ? delivered
                    : scaleQuantity(orderedQuantity, row.product.units, delivered);
        }

        return { component, orderedQuantity, deliveredQuantity };
    });
}
