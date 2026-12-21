import createSellInvoiceTool from './createSellInvoice.tool.js';

const { properties, required } = createSellInvoiceTool.definition.function.parameters;
const { request_id: _requestId, ...proposalProperties } = properties;

// No escribe: valida la factura y le muestra al usuario una solicitud de aprobación.
const proposeSellInvoiceTool = Object.freeze({
    id: 'propose-sell-invoice',
    operation: 'read',
    surfaces: Object.freeze(['chat']),
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'propose_sell_invoice',
            description: 'Prepara una factura de venta POS (sin emisión electrónica) para que el usuario la confirme. NO la crea. Usa antes find_third_party para el cliente, search_products para cada product_id y get_document_options para tienda, centro de costo, concepto, medios de pago, caja y turno. unit_value INCLUYE impuestos y debe darlo el usuario. La suma de los pagos debe ser igual al total.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: proposalProperties,
                required: required.filter(name => name !== 'request_id')
            }
        }
    })
});

export default proposeSellInvoiceTool;
