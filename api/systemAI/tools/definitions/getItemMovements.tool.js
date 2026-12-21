export const ITEM_DOCUMENT_TYPES = Object.freeze([
    'Client Order', 'Facturation Order', 'Sell Invoice', 'Purchase Order', 'Purchase Invoice'
]);

const getItemMovementsTool = Object.freeze({
    id: 'get-item-movements',
    operation: 'read',
    // Exige un usuario para aplicar su rol; las integraciones MCP no tienen uno.
    surfaces: Object.freeze(['chat']),
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'get_item_movements',
            description: 'Unidades y valores de productos y servicios pedidos, vendidos o comprados, tomados de las líneas de los documentos (pedidos de cliente, órdenes, facturas). Devuelve totales por producto y por preset, separados por tipo de documento. Úsala para "qué se vendió o pidió", "cuántas unidades" o "informe por producto o preset".',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    start_date: { type: 'string', description: 'Fecha inicial YYYY-MM-DD.' },
                    end_date: { type: 'string', description: 'Fecha final YYYY-MM-DD, incluida.' },
                    product: { type: 'string', description: 'Parte del nombre o código del producto, servicio o preset.' },
                    document_types: {
                        type: 'array',
                        items: { type: 'string', enum: [...ITEM_DOCUMENT_TYPES] },
                        description: 'Omítelo siempre, salvo que el usuario pida expresamente solo facturas, pedidos u órdenes. "Vendido" o "ventas" incluye los pedidos de cliente: no filtres por factura.'
                    },
                    include_detail: { type: 'boolean', description: 'Devuelve también cada línea con el consecutivo de su documento.' }
                }
            }
        }
    })
});

export default getItemMovementsTool;
