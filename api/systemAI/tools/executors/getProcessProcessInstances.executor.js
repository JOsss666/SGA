import executeControllerRead from './executeControllerRead.js';
import normalizeControllerRows from './normalizeControllerRows.js';
import { buildBoundedReadFilters, invalidReadArguments, readPositiveSerial } from './boundedReadFilters.js';
import { parseVisibleReference } from '../../../services/searchQuery.js';

const statuses = ['active', 'disabled', 'blocked', 'reported', 'pending', 'cancelled'];

export const buildProcessControllerPayload = (args = {}, context = {}) => {
    const operation = args.operation ?? (args.reference != null || args.ownSerial != null ? 'lookup' : undefined);
    if (!['lookup', 'list'].includes(operation)) {
        invalidReadArguments('Indica si quieres buscar una referencia o listar procesos.');
    }
    const reference = args.reference == null ? null : parseVisibleReference(args.reference);
    if (args.reference != null && !reference) invalidReadArguments('La referencia visible del proceso no es válida.');
    const serial = args.ownSerial == null ? reference?.ownSerial : readPositiveSerial(args.ownSerial);
    if (reference && serial !== reference.ownSerial) invalidReadArguments('Las referencias del proceso no coinciden.');
    const code = args.process_code?.trim().toUpperCase() || reference?.processCode;
    if (code && !/^[A-Z][A-Z0-9_]{0,31}$/.test(code)) invalidReadArguments('El código de proceso no es válido.');
    if (reference?.processCode && code !== reference.processCode) invalidReadArguments('Los códigos de proceso no coinciden.');
    if (operation === 'lookup' && !serial) invalidReadArguments('Indica el consecutivo visible del proceso para buscarlo.');
    if (operation === 'list' && serial) invalidReadArguments('Usa lookup para buscar un consecutivo concreto.');
    const status = args.status ?? 'all';
    if (status !== 'all' && !statuses.includes(status)) invalidReadArguments('El estado del proceso no es válido.');

    return {
        company_id: context.companyId,
        ownSerial: serial,
        process_code: code,
        process_id: args.process_id == null ? undefined : readPositiveSerial(args.process_id, 'process_id'),
        status: status === 'all' ? ['all'] : [status],
        ...buildBoundedReadFilters(args)
    };
};

const executeGetProcessProcessInstances = async ({ arguments: args = {}, context }) => {
    const payload = buildProcessControllerPayload(args, context);
    const { default: processController } = await import('../../../controllers/processController.js');
    const result = await executeControllerRead(processController.getProcessInstances, payload);
    return normalizeControllerRows(result, payload.limint);
};

export default executeGetProcessProcessInstances;
