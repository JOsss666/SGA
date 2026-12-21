// Estadísticas para la IA: solo lectura, calculadas en la base sobre todos los registros.
import { appendBusinessDateRange, companyTimeZoneSql } from '../../../services/businessTimeZoneService.js';
import { STATISTICS_DATASETS, STATISTICS_GROUPS } from '../definitions/getRecordStatistics.tool.js';
import { QUERY_CATALOG } from '../queries/queryCatalog.js';
import { loadRole, roleScope } from './sgaQuery.executor.js';

const MAX_GROUPS = 400;
const ALLOWED_ARGS = ['dataset', 'group_by', 'type', 'status', 'start_date', 'end_date'];
// El modelo suele enviar "all" para decir "sin filtro"; filtrarlo como valor daba cero registros.
const NO_FILTER = ['', 'all', 'todos', 'todas', 'any', '*'];

// `access` es la consulta del catálogo cuyos permisos se heredan.
const DATASETS = Object.freeze({
    processes: {
        access: 'process_instances',
        from: `"Process".process_instance r
            JOIN "Process".processes p ON p.id = r.process_id AND p.company_id = r.company_id`,
        // Columna legacy sin zona que almacena UTC.
        createdAt: "(r.created_at AT TIME ZONE 'UTC')",
        type: 'p.code',
        amount: null
    },
    documents: { access: 'documents', from: '"Ecosystem".documents r', createdAt: 'r.created_at', type: 'r.document_type::text', amount: 'r.total' },
    transactions: { access: 'transactions', from: '"Ecosystem".transactions r', createdAt: 'r.created_at', type: 'r.doc_type::text', amount: 'r.total' }
});
const PERIODS = Object.freeze({ day: 'YYYY-MM-DD', week: 'YYYY-MM-DD', month: 'YYYY-MM', year: 'YYYY' });

const fail = (message, code, statusCode = 400) => Object.assign(new Error(message), { code, statusCode });
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
const invalid = message => fail(message, 'INVALID_TOOL_ARGUMENTS');

export const buildStatisticsQueries = ({ args, companyId }) => {
    const unknown = Object.keys(args).filter(key => !ALLOWED_ARGS.includes(key));
    if (unknown.length) throw invalid(`Parámetros no permitidos: ${unknown.join(', ')}. Admite: ${ALLOWED_ARGS.join(', ')}.`);
    if (!STATISTICS_DATASETS.includes(args.dataset)) throw invalid(`dataset admite: ${STATISTICS_DATASETS.join(', ')}.`);
    if (!STATISTICS_GROUPS.includes(args.group_by)) throw invalid(`group_by admite: ${STATISTICS_GROUPS.join(', ')}.`);
    for (const name of ['start_date', 'end_date']) {
        if (args[name] != null && !isDate(args[name])) throw invalid(`${name} debe ser una fecha YYYY-MM-DD.`);
    }
    if (args.start_date && args.end_date && args.start_date > args.end_date) {
        throw invalid('La fecha inicial no puede ser posterior a la final.');
    }

    const source = DATASETS[args.dataset];
    const values = [companyId];
    const whereClauses = ['r.company_id = $1'];
    appendBusinessDateRange({ whereClauses, values, column: source.createdAt, start: args.start_date, end: args.end_date });
    for (const [name, column] of [['type', source.type], ['status', 'r.status::text']]) {
        if (args[name] == null || NO_FILTER.includes(String(args[name]).trim().toLowerCase())) continue;
        values.push(String(args[name]).slice(0, 60));
        whereClauses.push(`lower(${column}) = lower($${values.length})`);
    }

    const local = `(${source.createdAt} AT TIME ZONE (${companyTimeZoneSql('$1')}))`;
    const period = PERIODS[args.group_by];
    const label = period
        ? `to_char(date_trunc('${args.group_by}', ${local}), '${period}')`
        : {
            status: 'r.status::text',
            type: source.type,
            third_party: "COALESCE(NULLIF(tp.corporative_name, ''), tp.names, 'Sin tercero')"
        }[args.group_by];
    const join = args.group_by === 'third_party'
        ? 'LEFT JOIN "Ecosystem".thirdparties tp ON tp.id = r."thirdParty_id" AND tp.company_id = r.company_id'
        : '';
    const where = whereClauses.join(' AND ');
    const amount = source.amount ? `, SUM(${source.amount})::float8 AS amount` : '';

    return {
        values,
        groups: `
            SELECT ${label} AS label, COUNT(*)::int AS count${amount},
                   COUNT(*) OVER()::int AS "__groups"
            FROM ${source.from} ${join}
            WHERE ${where}
            GROUP BY 1
            ORDER BY ${period ? '1 ASC' : '2 DESC, 1 ASC'}
            LIMIT ${MAX_GROUPS}`,
        totals: `
            SELECT COUNT(*)::int AS records${amount},
                   MIN(${local})::date::text AS first_date, MAX(${local})::date::text AS last_date,
                   COUNT(*) FILTER (WHERE r.status::text = 'cancelled')::int AS cancelled
            FROM ${source.from}
            WHERE ${where}`
    };
};

const rowsOf = result => {
    if (result[0]) return result[1];
    // useDataBase responde [false, []] cuando no hay filas y [false, error] cuando falla.
    if (Array.isArray(result[1]) && result[1].length === 0) return [];
    throw fail('No fue posible calcular las estadísticas.', 'STATISTICS_FAILED', 502);
};

export const createRecordStatisticsExecutor = ({ getRole = loadRole, query } = {}) => async ({ arguments: args = {}, context }) => {
    const sql = buildStatisticsQueries({ args, companyId: Number(context.companyId) });
    const entry = QUERY_CATALOG.find(item => item.id === DATASETS[args.dataset].access);
    if (!roleScope(entry, await getRole(context))) {
        throw fail('El rol del usuario no permite esta consulta.', 'STATISTICS_FORBIDDEN', 403);
    }

    const run = query ?? (await import('../../../app.js')).useDataBase;
    const [groups, [totals]] = await Promise.all([
        run(sql.groups, sql.values, 1).then(rowsOf),
        run(sql.totals, sql.values, 1).then(rowsOf)
    ]);
    const groupCount = groups[0]?.__groups ?? 0;
    // Nunca se entrega una serie incompleta: se pide una agrupación más amplia.
    if (groupCount > MAX_GROUPS) {
        throw invalid(`Son ${groupCount} grupos; agrupa por un periodo mayor (week o month) o acota las fechas.`);
    }

    return {
        infoType: 'record_statistics',
        returned_count: groups.length,
        total_count: groupCount,
        totals,
        complete: true,
        notes: 'Calculado sobre todos los registros que cumplen el filtro, incluidos los anulados (totals.cancelled). Los periodos sin registros no aparecen. La semana se identifica por su lunes.',
        groups: groups.map(({ __groups, ...row }) => row)
    };
};

export default createRecordStatisticsExecutor();
