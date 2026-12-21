import createCashReceiptTool from './createCashReceipt.tool.js';

const { properties, required } = createCashReceiptTool.definition.function.parameters;
const { request_id: _requestId, ...proposalProperties } = properties;

// No escribe: valida el recibo y le muestra al usuario una solicitud de aprobación.
const proposeCashReceiptTool = Object.freeze({
    id: 'propose-cash-receipt',
    operation: 'read',
    surfaces: Object.freeze(['chat']),
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'propose_cash_receipt',
            description: 'Prepara un recibo de caja (abono a cartera de un cliente) para que el usuario lo confirme. NO lo crea. Usa antes find_third_party o search_sga para el cliente, search_receivables para las carteras y get_document_options para tienda, centro de costo, concepto, medio de pago, caja y turno. La suma de los pagos debe igualar la suma de los abonos.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: proposalProperties,
                required: required.filter(name => name !== 'request_id')
            }
        }
    })
});

export default proposeCashReceiptTool;
