import SystemAIError from '../../core/errors/SystemAIError.js';
import { AMOUNT_SEARCH_CATEGORIES, isSearchAmount } from '../../../services/searchQuery.js';

export const buildSearchOptions = (args = {}, context = {}) => {
    if (!Number.isSafeInteger(Number(context.companyId)) || Number(context.companyId) <= 0
        || !Number.isSafeInteger(Number(context.userId)) || Number(context.userId) <= 0) {
        throw new SystemAIError('La búsqueda requiere un usuario autenticado.', { statusCode: 403, code: 'AI_TOOL_USER_REQUIRED' });
    }
    const query = String(args.query ?? '').trim();
    const match = args.match || 'text';
    const category = args.category && args.category !== 'all' ? args.category : undefined;
    if (!['text', 'amount'].includes(match) || (category && ![
        'thirdParties', 'documents', 'electronicDocuments', 'transactions', 'accounts', 'processes'
    ].includes(category)) || (args.page !== undefined && (!Number.isSafeInteger(args.page) || args.page < 1 || args.page > 20))) {
        throw new SystemAIError('Los filtros de búsqueda no son válidos.', { statusCode: 400, code: 'INVALID_SEARCH_FILTER' });
    }
    if (!query || query.length > 160 || (match === 'amount' && !isSearchAmount(query))) {
        throw new SystemAIError('Indica un texto válido o un importe sin separadores de miles.', { statusCode: 400, code: 'INVALID_SEARCH_QUERY' });
    }
    if (match === 'amount' && category && !AMOUNT_SEARCH_CATEGORIES.includes(category)) {
        throw new SystemAIError('Esta categoría no admite búsqueda por importe.', { statusCode: 400, code: 'INVALID_SEARCH_CATEGORY' });
    }
    return {
        query,
        options: {
            company_id: Number(context.companyId),
            user_id: Number(context.userId),
            category,
            match,
            page: args.page || 1
        }
    };
};

export const createSearchSgaExecutor = search => async ({ arguments: args, context }) => {
    const { query, options } = buildSearchOptions(args, context);
    const groups = await search(query, options);
    const failed = groups.filter(group => group.status !== 'OK');
    const results = groups.filter(group => group.status === 'OK').map(group => ({
        category: group.title,
        records: group.results
    }));
    return {
        query,
        match: options.match,
        page: options.page,
        results,
        may_have_more: results.some(group => group.records.length === 5),
        returned_count: results.reduce((count, group) => count + group.records.length, 0),
        failed_categories: failed.map(group => group.title),
        message: groups.length === 0 ? 'No hay categorías disponibles para esta búsqueda con los permisos actuales.' : undefined
    };
};

const executeSearchSga = createSearchSgaExecutor(async (query, options) => {
    const { default: searchInApp } = await import('../../../services/searchService.js');
    return searchInApp(query, options);
});

export default executeSearchSga;
