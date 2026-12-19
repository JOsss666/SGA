import executeControllerRead from './executeControllerRead.js';
import normalizeControllerRows from './normalizeControllerRows.js';
import normalizeDocumentStatus from './normalizeDocumentStatus.js';
import { buildBoundedReadFilters, documentSerialFilter, readPositiveSerial } from './boundedReadFilters.js';

export const buildPurchaseControllerPayload = (args = {}, context = {}) => ({
    company_id: context.companyId,
    type: 'Purchase Document',
    id: args.operation === 'by_id' ? readPositiveSerial(args.id, 'id') : undefined,
    ownSerial: documentSerialFilter(args),
    status: normalizeDocumentStatus(args.status),
    ...buildBoundedReadFilters(args)
});

const executeGetFacturationPurchases = async ({ arguments: args = {}, context }) => {
    const { default: processController } = await import('../../../controllers/processController.js');
    const result = await executeControllerRead(processController.getDocuments, buildPurchaseControllerPayload(args, context));
    return { document_type: 'Purchase Document', ...normalizeControllerRows(result, args.limit) };
};

export default executeGetFacturationPurchases;
