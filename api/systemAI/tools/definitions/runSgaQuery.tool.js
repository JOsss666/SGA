import { QUERY_CATALOG } from '../queries/queryCatalog.js';

const runSgaQueryTool = Object.freeze({
    id: 'run-sga-query',
    operation: 'read',
    // Exige un usuario para aplicar su rol; las integraciones MCP no tienen uno.
    surfaces: Object.freeze(['chat']),
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'run_sga_query',
            description: 'Ejecuta una consulta de solo lectura de SGA en la compañía activa. Si no conoces sus parámetros, llama antes a list_sga_queries.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    query: { type: 'string', enum: QUERY_CATALOG.map(entry => entry.id) },
                    params: {
                        type: 'object',
                        additionalProperties: true,
                        description: 'Parámetros declarados por la consulta. Fechas en formato YYYY-MM-DD.'
                    },
                    limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Máximo de registros a devolver (30 por defecto).' }
                },
                required: ['query']
            }
        }
    })
});

export default runSgaQueryTool;
