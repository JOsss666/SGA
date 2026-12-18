const searchReceivablesTool = Object.freeze({
    id: 'search-receivables',
    operation: 'read',
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'search_receivables',
            description: 'Lista la cartera pendiente (cuentas por cobrar con saldo) de un cliente para obtener los receivable_id que abona un recibo de caja.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    third_party_id: { type: 'integer', minimum: 1, description: 'ID del cliente.' }
                },
                required: ['third_party_id']
            }
        }
    })
});

export default searchReceivablesTool;
