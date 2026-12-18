const getCompanyDocumentDefaultsTool = Object.freeze({
    id: 'get-company-document-defaults',
    operation: 'read',
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'get_company_document_defaults',
            description: 'Datos fijos de la compañía autenticada para diligenciar documentos: company_id, user_id y los IDs válidos de tiendas, centros de costo, negocios, conceptos, medios de pago, cajas y turnos abiertos.',
            parameters: { type: 'object', additionalProperties: false, properties: {} }
        }
    })
});

export default getCompanyDocumentDefaultsTool;
