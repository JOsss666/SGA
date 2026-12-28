import SystemAIError from '../../core/errors/SystemAIError.js';
import { SEARCH_CATEGORIES } from '../../services/searchResultSession.js';
import executeControllerRead from './executeControllerRead.js';
import normalizeControllerRows from './normalizeControllerRows.js';

const forbidden = () => new SystemAIError('El registro debe provenir de una búsqueda autorizada en esta ejecución.', {
    statusCode: 403, code: 'SEARCH_RESULT_NOT_AUTHORIZED'
});

const canReadCategory = async (category, context) => {
    const { getSearchPermissions } = await import('../../../services/searchService.js');
    const permissions = await getSearchPermissions(context.userId, context.companyId);
    return permissions[category] === true;
};

// Reutiliza los controladores existentes y siempre pasa la compañía autenticada.
export const readSearchResult = async (category, record, context, invoke = executeControllerRead) => {
    const payload = { company_id: Number(context.companyId), id: record.id };
    let controller;
    switch (category) {
        case 'thirdParties': {
            const { default: ecosystem } = await import('../../../controllers/index.controller.js');
            controller = ecosystem.getThirdParties;
            payload.comercialInfo = true;
            break;
        }
        case 'documents': {
            const { default: processes } = await import('../../../controllers/processController.js');
            controller = processes.getDocuments;
            if (record.document_type) payload.type = record.document_type;
            payload.includeTotal = true;
            payload.includeBusinessDates = true;
            payload.limint = 1;
            break;
        }
        case 'electronicDocuments': {
            const { default: electronic } = await import('../../../controllers/electronicFacturationController.js');
            controller = electronic.getDocuments;
            break;
        }
        case 'processes': {
            const { default: processes } = await import('../../../controllers/processController.js');
            controller = processes.getProcessInstances;
            payload.includeTotal = true;
            payload.includeBusinessDates = true;
            payload.limint = 1;
            break;
        }
        case 'accounts': {
            const { default: ecosystem } = await import('../../../controllers/index.controller.js');
            controller = ecosystem.getAccounts;
            break;
        }
        case 'transactions': {
            const { default: ecosystem } = await import('../../../controllers/index.controller.js');
            const header = normalizeControllerRows(await invoke(ecosystem.getTransactions, payload), 1).records[0];
            if (!header) return { record: null };
            const lines = normalizeControllerRows(await invoke(ecosystem.getTransactionDetails, {
                company_id: payload.company_id, transaction_id: record.id, limit: 101
            }), 101).records;
            return { record: header, details: lines.slice(0, 100), has_more_details: lines.length > 100 };
        }
        default:
            throw forbidden();
    }
    const rows = normalizeControllerRows(await invoke(controller, payload), 1).records;
    return { record: rows[0] || null };
};

export const createGetSearchResultExecutor = ({ canRead = canReadCategory, read = readSearchResult } = {}) =>
    async ({ arguments: args = {}, context }) => {
        if (!SEARCH_CATEGORIES.includes(args.category)) throw forbidden();
        const record = context.searchResultSession?.find(context, args.category, args.id);
        if (!record || !await canRead(args.category, context)) throw forbidden();
        const result = await read(args.category, record, context);
        return { category: args.category, ...result };
    };

export default createGetSearchResultExecutor();
