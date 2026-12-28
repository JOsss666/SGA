import { SEARCH_CATEGORIES } from '../../services/searchResultSession.js';

const getSearchResultTool = Object.freeze({
    id: 'get-search-result',
    operation: 'read',
    surfaces: Object.freeze(['chat']),
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'get_search_result',
            description: 'Obtiene el detalle mediante el controlador específico de un registro localizado antes con search_sga. Usa la categoría y el ID devueltos por esa búsqueda.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    category: { type: 'string', enum: SEARCH_CATEGORIES },
                    id: { type: 'integer', minimum: 1 }
                },
                required: ['category', 'id']
            }
        }
    })
});

export default getSearchResultTool;
