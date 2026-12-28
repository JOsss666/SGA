// Movimientos de productos y servicios para la IA: solo lectura, filtrados y ya totalizados.
import { appendBusinessDateRange, companyTimeZoneSql } from '../../../services/businessTimeZoneService.js';
import { ITEM_DOCUMENT_TYPES } from '../definitions/getItemMovements.tool.js';
import { loadRole, roleScope } from './sgaQuery.executor.js';

const ACCESS = Object.freeze({ access: { module: 'inventory' }, allowedProducts: true });
const MAX_ROWS = 100;
const ALLOWED_ARGS = ['start_date', 'end_date', 'product', 'document_types', 'include_detail'];

const fail = (message, code, statusCode = 400) => Object.assign(new Error(message), { code, statusCode });
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export const buildItemMovementFilters = ({ args, companyId, allowedProducts }) => {
    const unknown = Object.keys(args).filter(key => !ALLOWED_ARGS.includes(key));
    if (unknown.length) throw fail(`Parámetros no permitidos: ${unknown.join(', ')}. Admite: ${ALLOWED_ARGS.join(', ')}.`, 'INVALID_TOOL_ARGUMENTS');
    for (const name of ['start_date', 'end_date']) {
        if (args[name] != null && !isDate(args[name])) throw fail(`${name} debe ser una fecha YYYY-MM-DD.`, 'INVALID_TOOL_ARGUMENTS');
    }
    if (args.start_date && args.end_date && args.start_date > args.end_date) {
        throw fail('La fecha inicial no puede ser posterior a la final.', 'INVALID_TOOL_ARGUMENTS');
    }
    const types = args.document_types ?? [];
    if (!Array.isArray(types) || types.some(type => !ITEM_DOCUMENT_TYPES.includes(type))) {
        throw fail(`document_types admite: ${ITEM_DOCUMENT_TYPES.join(', ')}.`, 'INVALID_TOOL_ARGUMENTS');
    }

    const values = [companyId];
    const whereClauses = [
        'sm.company_id = $1',
        // Los anulados y borradores no son ventas ni pedidos.
        "COALESCE(d.status::text, '') NOT IN ('cancelled', 'draft')"
    ];
    appendBusinessDateRange({
        whereClauses,
        values,
        // services_movement guarda UTC sin zona.
        column: "(sm.created_at AT TIME ZONE 'UTC')",
        start: args.start_date,
        end: args.end_date
    });
    if (types.length) {
        values.push(types);
        whereClauses.push(`d.document_type::text = ANY($${values.length}::text[])`);
    }
    const product = typeof args.product === 'string' ? args.product.trim().slice(0, 100) : '';
    if (product) {
        values.push(`%${product.replace(/[\\%_]/g, '\\$&')}%`);
        const term = `$${values.length}`;
        whereClauses.push(`(ps.name ILIKE ${term} OR ps.code ILIKE ${term} OR pm.preset_name ILIKE ${term})`);
    }
    if (allowedProducts) {
        values.push(allowedProducts);
        whereClauses.push(`sm.service_id = ANY($${values.length}::bigint[])`);
    }
    return { where: whereClauses.join(' AND '), values };
};

const source = where => `
    SELECT sm.id, sm.units, sm.total, sm.created_at,
           COALESCE(d.document_type::text, 'Sin documento') AS document_type,
           d."ownSerial", d."thirdParty_id" AS third_party_id,
           ps.name AS product_name, ps.code AS product_code, ps.units AS unit,
           pm.id AS preset_movement_id, pm.preset_name, pm.quantity AS preset_quantity
    FROM "Inventory".services_movement sm
    LEFT JOIN "Ecosystem".documents d ON d.id = sm.doc_id AND d.company_id = sm.company_id
    LEFT JOIN "Inventory"."products&services" ps ON ps.id = sm.service_id
    LEFT JOIN "Inventory".preset_movement_lines pml ON pml.service_movement_id = sm.id
    LEFT JOIN "Inventory".preset_movements pm ON pm.id = pml.preset_movement_id AND pm.company_id = sm.company_id
    WHERE ${where}`;

export const itemMovementQueries = where => ({
    byProduct: `
        WITH lines AS (${source(where)})
        SELECT document_type, product_name, product_code, unit,
               SUM(units)::float8 AS units, SUM(total)::float8 AS total, COUNT(*)::int AS lines,
               COUNT(*) OVER()::int AS "__total"
        FROM lines
        GROUP BY document_type, product_name, product_code, unit
        ORDER BY document_type, SUM(total) DESC NULLS LAST, product_name
        LIMIT ${MAX_ROWS}`,
    // Un preset tiene varias líneas (componentes): se cuenta una sola vez por aplicación.
    byPreset: `
        WITH lines AS (${source(where)}),
        applied AS (
            SELECT document_type, preset_movement_id, preset_name, preset_quantity, SUM(total) AS total
            FROM lines
            WHERE preset_movement_id IS NOT NULL
            GROUP BY document_type, preset_movement_id, preset_name, preset_quantity
        )
        SELECT document_type, preset_name, SUM(preset_quantity)::float8 AS quantity,
               SUM(total)::float8 AS total, COUNT(*)::int AS times_used
        FROM applied
        GROUP BY document_type, preset_name
        ORDER BY document_type, SUM(total) DESC NULLS LAST
        LIMIT ${MAX_ROWS}`,
    detail: `
        WITH lines AS (${source(where)})
        SELECT lines.document_type, lines."ownSerial",
               ((lines.created_at AT TIME ZONE 'UTC') AT TIME ZONE (${companyTimeZoneSql('$1')}))::date::text AS business_date,
               COALESCE(NULLIF(tp.corporative_name, ''), tp.names) AS third_party,
               lines.product_name, lines.unit, lines.units::float8 AS units, lines.total::float8 AS total,
               lines.preset_name, COUNT(*) OVER()::int AS "__total"
        FROM lines
        LEFT JOIN "Ecosystem".thirdparties tp ON tp.id = lines.third_party_id AND tp.company_id = $1
        ORDER BY lines.created_at DESC, lines.id DESC
        LIMIT ${MAX_ROWS}`
});

const rowsOf = result => {
    if (result[0]) return result[1];
    // useDataBase responde [false, []] cuando no hay filas y [false, error] cuando falla.
    if (Array.isArray(result[1]) && result[1].length === 0) return [];
    throw fail('No fue posible consultar los movimientos.', 'ITEM_MOVEMENTS_FAILED', 502);
};
const withoutCounter = rows => rows.map(({ __total, ...row }) => row);

export const createItemMovementsExecutor = ({ getRole = loadRole, query } = {}) => async ({ arguments: args = {}, context }) => {
    const scope = roleScope(ACCESS, await getRole(context));
    if (!scope) throw fail('El rol del usuario no permite consultar movimientos de inventario.', 'ITEM_MOVEMENTS_FORBIDDEN', 403);

    const { where, values } = buildItemMovementFilters({ args, companyId: Number(context.companyId), allowedProducts: scope.products });
    const run = query ?? (await import('../../../app.js')).useDataBase;
    const sql = itemMovementQueries(where);

    const [products, presets, detail] = await Promise.all([
        run(sql.byProduct, values, 1).then(rowsOf),
        run(sql.byPreset, values, 1).then(rowsOf),
        args.include_detail ? run(sql.detail, values, 1).then(rowsOf) : Promise.resolve(null)
    ]);

    return {
        infoType: 'item_movements',
        returned_count: products.length,
        total_count: products[0]?.__total ?? 0,
        notes: 'Se excluyen documentos anulados y borradores. No sumes tipos de documento distintos ni los componentes de un preset: para cantidades de preset usa by_preset.quantity.',
        by_product: withoutCounter(products),
        by_preset: presets,
        ...(detail ? { detail: withoutCounter(detail), detail_total: detail[0]?.__total ?? 0 } : {})
    };
};

export default createItemMovementsExecutor();
