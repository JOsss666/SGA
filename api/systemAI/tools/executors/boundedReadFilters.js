import SystemAIError from '../../core/errors/SystemAIError.js';
import { isBusinessDate, positiveSerial } from '../../../services/searchQuery.js';

export const invalidReadArguments = message => {
    throw new SystemAIError(message, { statusCode: 400, code: 'INVALID_TOOL_ARGUMENTS' });
};

export const buildBoundedReadFilters = (args = {}) => {
    const limit = args.limit ?? 25;
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        invalidReadArguments('El límite debe estar entre 1 y 100.');
    }
    const start = args.initial_date;
    const end = args.final_date;
    if ((start != null && !isBusinessDate(start)) || (end != null && !isBusinessDate(end))
        || (start && end && start > end)) {
        invalidReadArguments('El período debe contener fechas válidas en orden YYYY-MM-DD.');
    }
    return {
        start_date: start,
        end_date: end,
        limint: args.operation === 'latest' ? 1 : limit,
        includeTotal: true,
        includeBusinessDates: true
    };
};

export const readPositiveSerial = (value, field = 'ownSerial') => {
    const serial = positiveSerial(value);
    if (!serial) invalidReadArguments(`${field} debe ser un consecutivo positivo válido.`);
    return serial;
};

export const documentSerialFilter = (args = {}) => {
    if (args.operation !== 'by_serial') return undefined;
    return readPositiveSerial(args.ownSerial);
};
