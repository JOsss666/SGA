const searchSgaTool = Object.freeze({
    id: 'search-sga',
    operation: 'read',
    surfaces: Object.freeze(['chat']),
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'search_sga',
            description: 'Localiza registros accesibles por nombre, identificación, correo, referencia, descripción o importe. Para obtener sus detalles usa get_search_result con la categoría y el ID devueltos. Para una orden concreta como OT#7898 usa get_process_process_instances con lookup.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    query: { type: 'string', minLength: 1, maxLength: 160, description: 'Dato que se quiere localizar. Para importes usa dígitos y punto decimal sin separadores de miles.' },
                    category: {
                        type: 'string',
                        enum: ['all', 'thirdParties', 'documents', 'electronicDocuments', 'transactions', 'accounts', 'processes'],
                        description: 'Categoría solicitada. Omítela o usa all para buscar en todas las categorías permitidas.'
                    },
                    match: { type: 'string', enum: ['text', 'amount'], description: 'amount busca un importe exacto en documentos, transacciones y procesos. text busca texto o números de referencia.' },
                    page: { type: 'integer', minimum: 1, maximum: 20, description: 'Página de resultados, de 5 registros por categoría.' }
                },
                required: ['query']
            }
        }
    })
});

export default searchSgaTool;
