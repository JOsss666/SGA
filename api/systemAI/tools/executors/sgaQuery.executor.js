import SystemAIError from '../../core/errors/SystemAIError.js';
import { QUERY_CATALOG } from '../queries/queryCatalog.js';
import executeControllerRead from './executeControllerRead.js';

const DEFAULT_ROWS = 30;
const MAX_ROWS = 100;
const MAX_TEXT = 500;
const MAX_PAYLOAD = 60000;
// Ningún campo con pinta de secreto llega al modelo, venga de la consulta que venga.
const SECRET_KEY = /pass(word|wd)?$|password|token|secret|credential|salt|hash|(access|api|company|user|private)_?key/i;

const fail = (message, code, statusCode = 400, details) => new SystemAIError(message, { statusCode, code, details });

const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

const PARAM_TYPES = {
    id: value => Number.isSafeInteger(value) && value > 0,
    count: value => Number.isSafeInteger(value) && value > 0 && value <= MAX_ROWS,
    boolean: value => typeof value === 'boolean',
    date: value => { try { return isDate(value); } catch { return false; } },
    text: value => typeof value === 'string' && value.trim().length > 0 && value.length <= 100,
    code: value => typeof value === 'string' && /^\d{1,20}$/.test(value)
};

export const buildParams = (entry, params = {}) => {
    if (!params || typeof params !== 'object' || Array.isArray(params)) {
        throw fail('params debe ser un objeto.', 'INVALID_TOOL_ARGUMENTS');
    }
    const unknown = Object.keys(params).filter(key => !Object.hasOwn(entry.params, key));
    if (unknown.length) {
        throw fail(`Parámetros no permitidos: ${unknown.join(', ')}. Admite: ${Object.keys(entry.params).join(', ') || 'ninguno'}.`, 'INVALID_TOOL_ARGUMENTS');
    }
    const safe = {};
    for (const [name, spec] of Object.entries(entry.params)) {
        const value = params[name];
        const required = typeof spec === 'string' && spec.endsWith('!');
        if (value === undefined || value === null) {
            if (required) throw fail(`Falta el parámetro obligatorio ${name}.`, 'INVALID_TOOL_ARGUMENTS');
            continue;
        }
        const valid = Array.isArray(spec) ? spec.includes(value) : PARAM_TYPES[spec.replace('!', '')](value);
        if (!valid) throw fail(`El parámetro ${name} no es válido.`, 'INVALID_TOOL_ARGUMENTS');
        safe[name] = value;
    }
    if (safe.start_date && safe.end_date && safe.start_date > safe.end_date) {
        throw fail('La fecha inicial no puede ser posterior a la final.', 'INVALID_TOOL_ARGUMENTS');
    }
    return safe;
};

const parseConfig = config => {
    if (typeof config !== 'string') return config;
    try { return JSON.parse(config); } catch { return null; }
};

export const loadRole = async context => {
    const userId = Number(context?.userId);
    if (!Number.isSafeInteger(userId) || userId <= 0) return null;
    const { default: sessionRepository } = await import('../../../repositories/sessionRepository.js');
    const membership = await sessionRepository.findMembership(userId, Number(context.companyId));
    return membership ? { access: parseConfig(membership.role_config)?.access ?? {} } : null;
};

const ids = list => (Array.isArray(list) ? list : []).map(Number).filter(id => Number.isSafeInteger(id) && id > 0);

/** null si el rol no puede consultar; si puede, los filtros que el rol impone. */
export const roleScope = (entry, role) => {
    if (!role) return null;
    const { module, section, restriction } = entry.access ?? {};
    const sections = role.access.sections ?? {};
    if (module && role.access.modules?.[module]?.use !== true) return null;
    if (section && sections[section]?.overAll !== true) return null;
    const scope = {};
    if (restriction && sections[restriction]?.overAll !== true) {
        const allowed = ids(sections[restriction]?.enabled);
        if (!allowed.length) return null;
        scope[restriction] = allowed;
    }
    if (entry.allowedProducts && sections.products?.overAll === false) {
        const allowed = ids(sections.products.enabled);
        if (!allowed.length) return null;
        scope.products = allowed;
    }
    return scope;
};

const invokeHandler = async (entry, payload) => {
    const module = await import(`../../../controllers/${entry.controller}`);
    const handler = module.default?.[entry.method] ?? module[entry.method];
    return executeControllerRead(handler, payload, {
        query: entry.via === 'query' ? payload : {},
        body: entry.via === 'body' ? payload : undefined,
        auth: { companyId: payload.company_id, userId: payload.user_id }
    });
};

export const extractData = result => {
    if (Array.isArray(result) && typeof result[0] === 'boolean') {
        // useDataBase responde [false, []] cuando no hay filas y [false, error] cuando falla.
        if (!result[0] && !(Array.isArray(result[1]) && result[1].length === 0)) {
            throw fail('No se pudo completar la consulta.', 'AI_TOOL_DATA_QUERY_FAILED', 502);
        }
        return result[1] ?? [];
    }
    if (Array.isArray(result)) return result;
    if (!result || typeof result !== 'object') return [];
    if (`${result.status}`.toLowerCase() === 'error') {
        throw fail(result.message || 'No se pudo completar la consulta.', 'AI_TOOL_DATA_QUERY_FAILED', 502);
    }
    const nested = result.data ?? result.results ?? result.advances ?? result.summary ?? result.templates;
    if (Array.isArray(nested) && typeof nested[0] === 'boolean') return extractData(nested);
    return nested ?? result;
};

const sanitize = value => {
    if (typeof value === 'string') return value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value;
    if (Array.isArray(value)) return value.slice(0, MAX_ROWS).map(sanitize);
    if (!value || typeof value !== 'object' || value instanceof Date) return value;
    return Object.fromEntries(Object.entries(value)
        .filter(([key]) => !SECRET_KEY.test(key) && key !== '__total_count')
        .map(([key, item]) => [key, sanitize(item)]));
};

export const shapeResult = (entry, data, limit = DEFAULT_ROWS) => {
    const pick = row => (entry.fields && row && typeof row === 'object'
        ? Object.fromEntries(entry.fields.filter(field => field in row).map(field => [field, row[field]]))
        : row);
    if (!Array.isArray(data)) return { query: entry.id, record: sanitize(pick(data)) };
    const counted = Number(data[0]?.__total_count);
    const total = Number.isSafeInteger(counted) && counted >= data.length ? counted : data.length;
    let records = data.slice(0, Math.min(limit, MAX_ROWS)).map(row => sanitize(pick(row)));
    while (records.length > 1 && JSON.stringify(records).length > MAX_PAYLOAD) {
        records = records.slice(0, Math.ceil(records.length / 2));
    }
    const sample = records.length < total
        ? { warning: `MUESTRA PARCIAL: ${records.length} de ${total} registros. No cuentes, sumes ni grafiques con ella; usa get_record_statistics o get_item_movements.` }
        : {};
    return { query: entry.id, total_count: total, returned_count: records.length, ...sample, records };
};

// Consultas cuyo controlador no filtra por compañía: antes se comprueba que el
// registro pedido sea de la compañía (y que el rol pueda ver su caja).
const OWNERSHIP = {
    concept: async (params, scope, run) => (await run('concepts', { id: params.concept_id }, scope)).length > 0,
    cashBox: async (params, scope, run) => (await run('cash_boxes', { id: params.cashBox_id }, scope)).length > 0,
    shift: async (params, scope, run) => {
        const [shift] = await run('register_shifts', { id: params.shift_id }, {});
        return Boolean(shift) && (!scope.cashBoxes || scope.cashBoxes.includes(Number(shift.cashBox_id)));
    },
    bill: async (params, scope, run, context) => {
        const { useDataBase } = await import('../../../app.js');
        const [found] = await useDataBase(`SELECT 1 FROM "ElectronicFacturation".documents
            WHERE number = $1 AND company_id = $2 LIMIT 1`, [params.number, Number(context.companyId)], 1);
        return found === true;
    }
};

export const createSgaQueryExecutors = ({ invoke = invokeHandler, getRole = loadRole, catalog = QUERY_CATALOG } = {}) => {
    const byId = new Map(catalog.map(entry => [entry.id, entry]));

    const call = (entry, params, scope, context) => {
        const payload = {
            ...(entry.map ? entry.map(params) : params),
            ...entry.fixed,
            ...(scope.concepts ? { allowedConcepts: scope.concepts } : {}),
            ...(scope.cashBoxes ? { allowedCashBoxes: scope.cashBoxes } : {}),
            ...(scope.products ? { allowedItems: scope.products } : {}),
            ...(entry.withUser ? { user_id: Number(context.userId) } : {}),
            company_id: Number(context.companyId)
        };
        return invoke(entry, payload);
    };

    const list = async ({ arguments: args = {}, context }) => {
        const role = await getRole(context);
        const queries = catalog
            .filter(entry => (!args.domain || entry.domain === args.domain) && roleScope(entry, role))
            .map(entry => ({
                query: entry.id,
                domain: entry.domain,
                description: entry.description,
                params: Object.fromEntries(Object.entries(entry.params)
                    .map(([name, spec]) => [name, Array.isArray(spec) ? spec.join('|') : spec]))
            }));
        return { infoType: 'sga_query_catalog', queries };
    };

    const run = async ({ arguments: args = {}, context }) => {
        const entry = byId.get(args.query);
        if (!entry) throw fail('La consulta no existe. Usa list_sga_queries para ver las disponibles.', 'SGA_QUERY_NOT_FOUND');
        const params = buildParams(entry, args.params);
        const role = await getRole(context);
        const scope = roleScope(entry, role);
        if (!scope) throw fail('El rol del usuario no permite esta consulta.', 'SGA_QUERY_FORBIDDEN', 403);

        if (entry.owner) {
            const rows = async (id, ownerParams, ownerScope) => extractData(await call(byId.get(id), ownerParams, ownerScope, context));
            if (!(await OWNERSHIP[entry.owner](params, scope, rows, context))) {
                throw fail('No se encontró el registro en la compañía activa.', 'SGA_QUERY_RECORD_NOT_FOUND', 404);
            }
        }
        // allowedCashBoxes solo filtra la lista de cajas; en el resto ya se comprobó arriba.
        const data = extractData(await call(entry, params, scope, context));
        return shapeResult(entry, data, args.limit);
    };

    return { list, run };
};

const executors = createSgaQueryExecutors();
export const executeListSgaQueries = executors.list;
export const executeRunSgaQuery = executors.run;
