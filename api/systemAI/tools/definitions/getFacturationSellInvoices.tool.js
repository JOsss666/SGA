    const getFacturationSellInvoicesTool = Object.freeze({
    id: 'get-facturation-sellInvoices',
    operation: 'read',
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'get_facturation_sell_invoices',
            description: 'Obtiene facturas de venta reales de la compañía activa en SGA360.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    operation: {
                        type: 'string',
                        enum: ['list', 'latest', 'summary', 'details', 'by_id', 'by_serial'],
                        description: `
                            list devuelve facturas,
                            latest devuelve la última factura,
                            summary devuelve cantidades y totales agregados,
                            details premite leer los detalles al completo de una o mas facturas,
                            by_id busca por ID interno y by_serial por el consecutivo visible.
                        `
                    },
                    id: {
                        type: 'integer',
                        minimum: 1,
                        description: 'ID interno de la factura. Úsalo exclusivamente con operation="by_id" y solo cuando el usuario indique un ID concreto.'
                    },
                    ownSerial: { type: 'integer', minimum: 1, description: 'Consecutivo visible de la factura para by_serial.' },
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
                    limit: {
                        type: 'integer',
                        minimum: 1,
                        maximum: 100
                    }
                },
                required: ['operation']
            }
        }
    })
});

export default getFacturationSellInvoicesTool;
