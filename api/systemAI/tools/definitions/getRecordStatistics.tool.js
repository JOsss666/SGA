export const STATISTICS_DATASETS = Object.freeze(['processes', 'documents', 'transactions']);
export const STATISTICS_GROUPS = Object.freeze(['day', 'week', 'month', 'year', 'status', 'type', 'third_party']);

const getRecordStatisticsTool = Object.freeze({
    id: 'get-record-statistics',
    operation: 'read',
    // Exige un usuario para aplicar su rol; las integraciones MCP no tienen uno.
    surfaces: Object.freeze(['chat']),
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'get_record_statistics',
            description: 'Cuenta y suma en la base de datos TODOS los procesos (órdenes), documentos o transacciones, sin límite de registros, agrupados por periodo, estado, tipo o tercero. Úsala para cualquier gráfica, total, conteo o tendencia.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    dataset: { type: 'string', enum: [...STATISTICS_DATASETS] },
                    group_by: { type: 'string', enum: [...STATISTICS_GROUPS] },
                    type: { type: 'string', description: 'Código de proceso (OP, OT...) o tipo de documento (Sell Invoice, Client Order...). Omítelo para incluir todos.' },
                    status: { type: 'string', description: 'Estado exacto, por ejemplo active, closed o cancelled. Omítelo para incluir todos.' },
                    start_date: { type: 'string', description: 'Fecha inicial YYYY-MM-DD. Omítela para todo el historial.' },
                    end_date: { type: 'string', description: 'Fecha final YYYY-MM-DD, incluida.' }
                },
                required: ['dataset', 'group_by']
            }
        }
    })
});

export default getRecordStatisticsTool;
