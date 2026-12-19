import executeControllerRead from './executeControllerRead.js';
import normalizeControllerRows from './normalizeControllerRows.js';
import normalizeDocumentStatus from './normalizeDocumentStatus.js';
import { buildBoundedReadFilters, documentSerialFilter, readPositiveSerial } from './boundedReadFilters.js';

export const buildDocumentsPayload = (args = {}, context = {}) => {
    const operation = args.operation || 'list';
    const requestedId = operation === 'by_id' ? readPositiveSerial(args.id, 'id') : undefined;

    return {
        company_id: context.companyId,
        // Nunca se confía en un ID sugerido por el modelo para operaciones
        // generales. Solo by_id habilita intencionalmente este filtro.
        ...buildBoundedReadFilters(args),
        allowedTypes:args.types,
        id: operation === 'by_id' ? requestedId : undefined,
        ownSerial: documentSerialFilter(args),
        status: normalizeDocumentStatus(args.status),
        filterStatus: true,
    };
};

const executeGetDocuments = async ({ arguments: args = {}, context }) => {
    const { default: controller } = await import('../../../controllers/index.controller.js');
    const result = await executeControllerRead(
        controller.getDocuments,
        buildDocumentsPayload(args, context)
    );
    return {infoType: 'raw data', ...normalizeControllerRows(result, args.limit) };
};

export default executeGetDocuments;
