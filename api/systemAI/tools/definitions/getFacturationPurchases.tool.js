const getFacturationPurchasesTool = Object.freeze({
    id: 'get-facturation-purchases',
    operation: 'read',
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'get_facturation_purchases',
            description: 'Obtiene documentos o facturas de compra reales de la compañía activa en SGA360.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    operation: { type: 'string', enum: ['list', 'by_serial', 'by_id'], description: 'Usa by_serial para el consecutivo visible.' },
                    ownSerial: {
                        type: 'integer',
                        minimum: 1,
                        description: 'Consecutivo visible del documento de compra para by_serial.'
                    },
                    id: { type: 'integer', minimum: 1, description: 'ID interno, solo para by_id.' },
                    status: {
                        type: 'string',
                        enum: ['all', 'active', 'disabled', 'blocked', 'reported'],
                        description: 'Estado del documento. Usa "all" para no filtrar por estado.'
                    },
                    initial_date: {
                        type: 'string',
                        format: 'date'
                    },
                    final_date: {
                        type: 'string',
                        format: 'date'
                    },
                    limit: { type: 'integer', minimum: 1, maximum: 100, default: 25 }
                }
            }
        }
    })
});

export default getFacturationPurchasesTool;
