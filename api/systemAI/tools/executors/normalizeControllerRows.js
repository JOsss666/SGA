import SystemAIError from '../../core/errors/SystemAIError.js';

const normalizeControllerRows = (result, limit = 25) => {
    let rows = result;
    if (Array.isArray(result) && typeof result[0] === 'boolean') {
        if (!result[0] && !Array.isArray(result[1])) {
            throw new SystemAIError('No se pudo completar la consulta de datos.', {
                statusCode: 502, code: 'AI_TOOL_DATA_QUERY_FAILED'
            });
        }
        rows = result[1];
    }
    if (!Array.isArray(rows)) rows = [];

    const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
    const count = Number(rows[0]?.__total_count);
    const total = Number.isSafeInteger(count) && count >= rows.length ? count : rows.length;
    const records = rows.slice(0, safeLimit).map(row => {
        if (!row || typeof row !== 'object' || !Object.hasOwn(row, '__total_count')) return row;
        const { __total_count, ...record } = row;
        return record;
    });
    return { total_count: total, returned_count: records.length, records };
};

export default normalizeControllerRows;
