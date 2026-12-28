import executeControllerRead from './executeControllerRead.js';
import normalizeControllerRows from './normalizeControllerRows.js';
import normalizeDocumentStatus from './normalizeDocumentStatus.js';
import { buildBoundedReadFilters, documentSerialFilter, readPositiveSerial } from './boundedReadFilters.js';

export const buildSalesInvoiceControllerPayload = (args = {}, context = {}) => {
    const operation = args.operation || 'list';
    const requestedId = operation === 'by_id' ? readPositiveSerial(args.id, 'id') : undefined;

    return {
        company_id: context.companyId,
        type: 'Sell Invoice',
        // Nunca se confía en un ID sugerido por el modelo para operaciones
        // generales. Solo by_id habilita intencionalmente este filtro.
        id: operation === 'by_id' ? requestedId : undefined,
        ownSerial: documentSerialFilter(args),
        status: normalizeDocumentStatus(args.status),
        ...buildBoundedReadFilters(args)
    };
};

const executeGetFacturationSellInvoices = async ({ arguments: args = {}, context }) => {
    const { default: processController } = await import('../../../controllers/processController.js');
    const result = await executeControllerRead(
        processController.getDocuments,
        buildSalesInvoiceControllerPayload(args, context)
    );
    return { document_type: 'Sell Invoice', ...normalizeControllerRows(result, args.operation === 'latest' ? 1 : args.limit) };
};

export default executeGetFacturationSellInvoices;
