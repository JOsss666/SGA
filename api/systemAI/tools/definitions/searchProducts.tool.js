const searchProductsTool = Object.freeze({
    id: 'search-products',
    operation: 'read',
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'search_products',
            description: 'Busca productos o servicios activos de la compañía por nombre o código para obtener su product_id. Devuelve como máximo 10 coincidencias.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    query: { type: 'string', minLength: 2, maxLength: 120, description: 'Nombre, parte del nombre o código del producto tal como aparece en el documento.' }
                },
                required: ['query']
            }
        }
    })
});

export default searchProductsTool;
