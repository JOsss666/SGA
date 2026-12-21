import { QUERY_DOMAINS } from '../queries/queryCatalog.js';

const listSgaQueriesTool = Object.freeze({
    id: 'list-sga-queries',
    operation: 'read',
    // Exige un usuario para aplicar su rol; las integraciones MCP no tienen uno.
    surfaces: Object.freeze(['chat']),
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'list_sga_queries',
            description: 'Lista las consultas de datos de SGA que el usuario puede ejecutar con run_sga_query, con los parámetros de cada una.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: { domain: { type: 'string', enum: [...QUERY_DOMAINS] } },
                required: []
            }
        }
    })
});

export default listSgaQueriesTool;
