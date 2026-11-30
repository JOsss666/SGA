// Todo lo relativo a presets en un documento: validación, descomposición en
// componentes, precios y registro de la agrupación (preset_movements).
// Las funciones reciben el cliente de la transacción en curso; no abren conexiones.
import { decimal, fail, id, money } from './inputValidators.js';
import { serviceMovementsQuery } from './serviceMovementsQuery.js';

const AREA_UNITS = ['mm2', 'cm2', 'm2', 'km2', 'in2', 'ft2', 'yd2', 'm2_sheet'];
const normalizeUnit = unit => String(unit ?? '').trim().toLowerCase();
const isAreaUnit = unit => AREA_UNITS.includes(normalizeUnit(unit));

/** Valida las líneas de preset recibidas: [{ id|preset_id, units, areaWidth?, areaHeight?, description? }]. */
export function normalizePresets(presets) {
    if (!Array.isArray(presets) || !presets.length || presets.length > 1000) fail('items debe contener entre 1 y 1000 presets.');
    return presets.map((preset, index) => {
        const hasWidth = preset?.areaWidth !== undefined && preset.areaWidth !== null && preset.areaWidth !== '';
        const hasHeight = preset?.areaHeight !== undefined && preset.areaHeight !== null && preset.areaHeight !== '';
        if (hasWidth !== hasHeight) fail(`items[${index}] debe incluir ancho y alto juntos.`);
        return {
            id: id(preset?.preset_id ?? preset?.id, `items[${index}].id`),
            units: decimal(preset?.units, `items[${index}].units`, true),
            areaWidth: hasWidth ? decimal(preset.areaWidth, `items[${index}].areaWidth`, true) : null,
            areaHeight: hasHeight ? decimal(preset.areaHeight, `items[${index}].areaHeight`, true) : null,
            description: preset?.description ?? ''
        };
    });
}

// Datos digitados por el cliente, con forma genérica. La unidad lineal se deduce
// de los componentes por área; si no coinciden entre sí queda en null.
function buildParameters(preset, areaComponents) {
    if (!preset.areaWidth || !preset.areaHeight) return {};
    const units = [...new Set(areaComponents.map(component =>
        normalizeUnit(component.unit_measure).replace(/2(_sheet)?$/, '')))];
    const unit = units.length === 1 ? units[0] : null;
    return {
        schemaVersion: 1,
        measures: [
            { key: 'width', label: 'Ancho', value: preset.areaWidth, unit },
            { key: 'height', label: 'Alto', value: preset.areaHeight, unit }
        ]
    };
}

/**
 * Descompone presets ya normalizados en sus productos-componente.
 * components: ítems planos, en orden. lines: una por línea de preset, cuyos
 * componentes apuntan a su posición (item_index) dentro de components.
 */
export async function expandPresets(client, { company_id, presets }) {
    const result = await client.query(`
        SELECT preset.id AS preset_id, preset.name AS preset_name,
            relation.product_id, relation.units,
            product.units AS unit_measure,
            product.id AS available_product_id
        FROM "Inventory".presets preset
        LEFT JOIN "Inventory"."presetsProductRelations" relation ON relation.preset_id = preset.id
        LEFT JOIN "Inventory"."products&services" product
            ON product.id = relation.product_id AND product.company_id = preset.company_id
            AND product.status = 'active'
        WHERE preset.company_id = $1 AND preset.id = ANY($2::bigint[]) AND preset.is_active = true;
    `, [company_id, [...new Set(presets.map(preset => preset.id))]]);

    const components = [];
    const lines = presets.map(preset => {
        const rows = result.rows.filter(row => String(row.preset_id) === preset.id);
        if (!rows.length || rows.some(row => !row.available_product_id)) {
            fail(`El preset ${preset.id} no está disponible, está vacío o contiene productos no disponibles para la compañía.`, 422);
        }
        const areaComponents = rows.filter(row => isAreaUnit(row.unit_measure));
        if (areaComponents.length && (!preset.areaWidth || !preset.areaHeight)) {
            fail(`El preset ${preset.id} contiene productos por área y requiere ancho y alto.`, 422);
        }
        return {
            preset_id: preset.id,
            preset_name: rows[0].preset_name ?? `Preset ${preset.id}`,
            quantity: preset.units,
            parameters: buildParameters(preset, areaComponents),
            description: preset.description,
            components: rows.map(row => {
                const byArea = isAreaUnit(row.unit_measure);
                const factor = byArea ? preset.areaWidth * preset.areaHeight : 1;
                const item_index = components.push({
                    preset_id: preset.id, product_id: String(row.product_id), service_id: String(row.product_id),
                    units: decimal(Number(row.units) * preset.units * factor, 'Cantidad resultante', true),
                    description: preset.description
                }) - 1;
                return { item_index, component_units: row.units, calc_basis: byArea ? 'area' : 'unit', factor };
            })
        };
    });
    return { components, lines };
}

/**
 * Asigna precio a cada componente. Con priceListId sale de la lista del cliente
 * (por unidad de producto, sin escalones, descuentos ni vigencia: la fila de menor
 * tier_min_quantity y, en empate, la más reciente). Sin lista usa componentValues
 * ({ [product_id]: unit_value }) como modo legado.
 */
export async function priceComponents(client, { company_id, thirdParty_id, priceListId, componentValues, components }) {
    const listPrices = new Map();
    if (priceListId) {
        // El id viene del navegador: solo vale si está asignada a este cliente en la compañía.
        const assigned = await client.query(`
            SELECT 1 FROM "Inventory"."thirdparties_pricesList"
            WHERE company_id = $1 AND "thirdParty_id" = $2 AND "priceList_id" = $3
            LIMIT 1;
        `, [company_id, thirdParty_id, priceListId]);
        if (!assigned.rows.length) fail(`La lista de precios ${priceListId} no está asignada a este cliente.`, 422);
        const productIds = [...new Set(components.map(component => component.product_id))];
        const priced = await client.query(`
            SELECT DISTINCT ON ("product&service_id") "product&service_id" AS product_id, unit_price
            FROM "Inventory"."priceList_items"
            WHERE company_id = $1 AND "priceList_id" = $2 AND "product&service_id" = ANY($3::bigint[])
            ORDER BY "product&service_id", tier_min_quantity ASC, id DESC;
        `, [company_id, priceListId, productIds]);
        priced.rows.forEach(row => listPrices.set(String(row.product_id), row.unit_price));
        const unpriced = productIds.filter(productId => !listPrices.has(productId));
        if (unpriced.length) {
            fail(`Productos sin precio en la lista ${priceListId}: ${unpriced.join(', ')}.`, 422);
        }
    }
    return components.map(component => {
        const value = priceListId
            ? listPrices.get(component.product_id)
            : Object.hasOwn(componentValues, component.product_id) ? componentValues[component.product_id] : undefined;
        const unit_value = money(decimal(value, priceListId
            ? `unit_price[${component.product_id}]` : `componentValues[${component.product_id}]`));
        return { ...component, unit_value, total: money(component.units * unit_value) };
    });
}

/** Punto de entrada: recibe presets normalizados y devuelve ítems con precio + su agrupación. */
export async function buildPresetItems(client, { company_id, thirdParty_id, priceListId, componentValues, presets }) {
    const { components, lines } = await expandPresets(client, { company_id, presets });
    const items = await priceComponents(client, { company_id, thirdParty_id, priceListId, componentValues, components });
    return { items, lines };
}

/**
 * Guarda la agrupación de un documento. movementIds[i] es el services_movement
 * creado para items[i]. Debe ejecutarse en la misma transacción que los ítems.
 */
export async function registerPresetMovements(client, { company_id, doc_id, lines, movementIds }) {
    const expected = lines.reduce((count, line) => count + line.components.length, 0);
    if (movementIds.length !== expected || movementIds.some(movementId => movementId == null)) {
        throw new Error('Los ítems registrados no coinciden con los componentes de los presets.');
    }
    for (const line of lines) {
        const header = (await client.query(`
            INSERT INTO "Inventory".preset_movements(
                company_id, doc_id, preset_id, preset_name, quantity, parameters, description,
                source_preset_movement_id)
            VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)
            RETURNING id;
        `, [company_id, doc_id, line.preset_id, line.preset_name, line.quantity,
            JSON.stringify(line.parameters), line.description,
            line.source_preset_movement_id ?? null])).rows[0];
        if (!header?.id) throw new Error('No se pudo registrar el preset del documento.');
        // El JOIN garantiza que solo se agrupen ítems de esta compañía y documento.
        const inserted = await client.query(`
            INSERT INTO "Inventory".preset_movement_lines(
                preset_movement_id, service_movement_id, component_units, calc_basis, factor)
            SELECT $1::bigint, movement.id, line.component_units, line.calc_basis, line.factor
            FROM unnest($4::bigint[], $5::numeric[], $6::text[], $7::numeric[])
                AS line(service_movement_id, component_units, calc_basis, factor)
            JOIN "Inventory".services_movement movement
              ON movement.id = line.service_movement_id
             AND movement.company_id = $2 AND movement.doc_id = $3;
        `, [header.id, company_id, doc_id,
            line.components.map(component => movementIds[component.item_index]),
            line.components.map(component => component.component_units),
            line.components.map(component => component.calc_basis),
            line.components.map(component => component.factor)]);
        if (inserted.rowCount !== line.components.length) {
            throw new Error('No se pudieron relacionar todos los ítems con su preset.');
        }
    }
}

const sumTotals = items => money(items.reduce((sum, item) => sum + (Number(item.total) || 0), 0));

// Totales del preset separados por impuesto: una factura puede necesitar una línea por tarifa.
function taxBreakdown(items) {
    const groups = new Map();
    for (const item of items) {
        const key = String(item.tax_id ?? '');
        if (!groups.has(key)) groups.set(key, { tax_id: item.tax_id ?? null, tax_rate: item.tax_rate ?? null, items: [] });
        groups.get(key).items.push(item);
    }
    return [...groups.values()].map(({ items: grouped, ...tax }) => ({ ...tax, total: sumTotals(grouped) }));
}

/**
 * Transforma ítems (filas de serviceMovementsQuery) en presets + ítems sueltos.
 * Cada preset conserva sus ítems originales; total y unit_value se calculan con ellos.
 */
export function groupByPreset(movements) {
    const groups = new Map();
    const items = [];
    for (const movement of movements) {
        if (movement.preset_movement_id == null) {
            items.push(movement);
            continue;
        }
        const key = String(movement.preset_movement_id);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(movement);
    }
    const presets = [...groups.entries()]
        .sort(([first], [second]) => (BigInt(first) < BigInt(second) ? -1 : 1))
        .map(([presetMovementId, grouped]) => {
            const [header] = grouped;
            const quantity = Number(header.preset_quantity);
            const total = sumTotals(grouped);
            return {
                preset_movement_id: presetMovementId,
                preset_id: header.preset_id,
                source_preset_movement_id: header.source_preset_movement_id,
                name: header.preset_name,
                description: header.preset_description,
                quantity,
                parameters: header.preset_parameters,
                unit_value: money(total / quantity),
                total,
                taxes: taxBreakdown(grouped),
                items: grouped
            };
        });
    return { presets, items, total: sumTotals(movements) };
}

/** Recibe el doc_id de cualquier documento y devuelve { doc_id, presets, items, total }. */
export async function getDocumentPresets(client, { company_id, doc_id }) {
    const companyId = id(company_id, 'company_id');
    const documentId = id(doc_id, 'doc_id');
    const result = await client.query(
        serviceMovementsQuery('WHERE sm.company_id = $1 AND sm.doc_id = $2'),
        [companyId, documentId]
    );
    return { doc_id: documentId, ...groupByPreset(result.rows) };
}

/**
 * Lleva los presets de los documentos de origen a un documento nuevo.
 * items: [{ source_movement_id, movement_id, service_id, units }] del documento nuevo.
 * Un preset se copia solo si llegan todos sus ítems en la misma proporción; la
 * cantidad se ajusta a esa proporción. En otro caso sus ítems quedan sueltos.
 */
export async function copyPresetMovements(client, { company_id, doc_id, source_doc_ids, items }) {
    const bySource = new Map();
    for (const item of items) {
        if (item.source_movement_id == null) continue;
        const key = String(item.source_movement_id);
        if (bySource.has(key)) fail('Un mismo ítem de origen no puede incluirse dos veces.', 422);
        bySource.set(key, item);
    }
    if (!bySource.size) return 0;

    // Se leen todas las líneas de cada preset afectado, para saber si llegó completo.
    const result = await client.query(`
        SELECT preset.id AS preset_movement_id, preset.preset_id, preset.preset_name, preset.quantity,
            preset.parameters, preset.description,
            line.service_movement_id, line.component_units, line.calc_basis, line.factor,
            movement.service_id, movement.units
        FROM "Inventory".preset_movements preset
        JOIN "Inventory".preset_movement_lines line ON line.preset_movement_id = preset.id
        JOIN "Inventory".services_movement movement
          ON movement.id = line.service_movement_id
         AND movement.company_id = preset.company_id AND movement.doc_id = preset.doc_id
        WHERE preset.company_id = $1 AND preset.doc_id = ANY($3::bigint[])
          AND preset.id IN (
              SELECT preset_movement_id FROM "Inventory".preset_movement_lines
              WHERE service_movement_id = ANY($2::bigint[]))
        ORDER BY preset.id, line.service_movement_id;
    `, [company_id, [...bySource.keys()], source_doc_ids]);

    const groups = new Map();
    for (const row of result.rows) {
        const key = String(row.preset_movement_id);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    }

    const lines = [];
    const movementIds = [];
    for (const [sourcePresetId, rows] of groups) {
        const matched = rows.map(row => ({ row, item: bySource.get(String(row.service_movement_id)) }));
        if (matched.some(({ item }) => !item)) continue;
        if (matched.some(({ row, item }) => String(row.service_id) !== String(item.service_id))) {
            fail('Un ítem no corresponde al producto de su ítem de origen.', 422);
        }
        const ratio = Number(matched[0].item.units) / Number(rows[0].units);
        const sameRatio = ratio > 0 && matched.every(({ row, item }) =>
            Math.abs(Number(item.units) - Number(row.units) * ratio) < 1e-6);
        if (!sameRatio) continue;
        const [header] = rows;
        lines.push({
            source_preset_movement_id: sourcePresetId,
            preset_id: header.preset_id,
            preset_name: header.preset_name,
            quantity: Number(header.quantity) * ratio,
            parameters: header.parameters,
            description: header.description,
            components: matched.map(({ row, item }) => ({
                item_index: movementIds.push(item.movement_id) - 1,
                component_units: row.component_units,
                calc_basis: row.calc_basis,
                factor: row.factor
            }))
        });
    }
    if (lines.length) await registerPresetMovements(client, { company_id, doc_id, lines, movementIds });
    return lines.length;
}

/**
 * Convierte filas de ítems (id, units, unit_value, total, tax_rate) en líneas fiscales
 * por preset y tarifa; los ítems sin preset se conservan. Si el total no se reparte
 * exacto entre la cantidad, la línea va como una unidad por el total.
 */
export async function toPresetFiscalLines(client, company_id, rows) {
    const result = await client.query(`
        SELECT line.service_movement_id, preset.id AS preset_movement_id, preset.preset_id,
            preset.preset_name, preset.quantity, preset.parameters
        FROM "Inventory".preset_movement_lines line
        JOIN "Inventory".preset_movements preset
          ON preset.id = line.preset_movement_id AND preset.company_id = $1
        WHERE line.service_movement_id = ANY($2::bigint[]);
    `, [company_id, rows.map(row => row.id)]);
    const presets = new Map(result.rows.map(row => [String(row.service_movement_id), row]));

    const groups = new Map();
    const lines = [];
    for (const row of rows) {
        const preset = presets.get(String(row.id));
        if (!preset) { lines.push(row); continue; }
        const key = `${preset.preset_movement_id}|${Number(row.tax_rate ?? 0)}`;
        if (!groups.has(key)) {
            groups.set(key, { preset, tax_rate: row.tax_rate, cents: 0, index: lines.push(null) - 1, id: row.id });
        }
        groups.get(key).cents += Math.round(Number(row.total ?? Number(row.units) * Number(row.unit_value)) * 100);
    }
    for (const { preset, tax_rate, cents, index, id: movementId } of groups.values()) {
        const quantity = Number(preset.quantity);
        const unitCents = cents / quantity;
        const exact = Number.isInteger(unitCents);
        const measures = (preset.parameters?.measures ?? [])
            .map(measure => `${measure.label}: ${measure.value}${measure.unit ? ` ${measure.unit}` : ''}`).join(' · ');
        lines[index] = {
            id: movementId,
            service_id: `PRESET-${preset.preset_id ?? preset.preset_movement_id}`,
            service_code: `PRESET-${preset.preset_id ?? preset.preset_movement_id}`,
            service_name: exact ? preset.preset_name : `${preset.preset_name} (x${quantity})`,
            description: measures,
            units: exact ? quantity : 1,
            unit_value: (exact ? unitCents : cents) / 100,
            total: cents / 100,
            tax_rate
        };
    }
    return lines;
}
