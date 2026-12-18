/**
 * Diccionario de documentos que el agente clasificador sabe diligenciar.
 *
 * Cada entrada describe el JSON del formulario correspondiente (mismos nombres
 * de campo que usa el frontend, p. ej. FormNewInvoice) separado en tres grupos:
 *  - system_fields:   los fija el sistema desde la sesión; el agente NO los inventa.
 *  - fill_fields:     los diligencia el agente a partir del documento leído.
 *  - computed_fields: los calcula el servidor (totales y asientos contables).
 *
 * Agregar un tipo nuevo = agregar una entrada aquí y un `finalize` en
 * documentDraftService.js. Mientras no tenga `finalize`, el tipo solo se
 * clasifica (status "needs_review" sin data).
 */

export const DOCUMENT_STATUS = Object.freeze({
    READY: 'ready to aply',
    NEEDS_REVIEW: 'needs_review',
    UNSUPPORTED: 'unsupported'
});

const documentTemplates = Object.freeze({
    SellInvoice: Object.freeze({
        documentType: 'SellInvoice',
        label: 'Factura de venta',
        formDoc: 'FormNewInvoice (POST /facturation/newSellInvoice)',
        recognizes: 'Factura emitida por la empresa a un cliente: lista ítems vendidos, impuestos y forma de pago.',
        implemented: true,
        system_fields: Object.freeze({
            company_id: 'Compañía autenticada (get_company_document_defaults.company_id).',
            created_by: 'Usuario autenticado.',
            user_id: 'Usuario autenticado.',
            request_id: 'Clave de idempotencia generada por el servidor.',
            doc_type: 'Fijo: "Sell Invoice".',
            status: 'Fijo: "active".',
            attached: 'Fijo: "-".',
            instances: 'Fijo: [].',
            payedBills: 'Fijo: [].'
        }),
        fill_fields: Object.freeze({
            counterparty: 'SIEMPRE: {name, identification_number, email} de la contraparte tal como aparecen en el documento (cliente). Es solo para cruzarla; no es un campo del formulario.',
            thirdParty_id: 'ID del CLIENTE solo si find_third_party devolvió match_type "exact"; en cualquier otro caso déjalo null (el sistema le pedirá al usuario elegir entre los terceros parecidos).',
            store_id: 'ID de tienda. Usa la única tienda de la compañía o la que indique el documento.',
            costCenter_id: 'ID del centro de costo.',
            bussines_id: 'Opcional. ID del negocio.',
            concept_id: 'ID de un concepto de venta activo (concepts con for_balance=false).',
            description: 'Texto corto con la referencia del documento (número, fecha, observaciones).',
            items: 'Arreglo de {product_id, units, unit_value}. unit_value INCLUYE impuestos. product_id sale de search_products.',
            payments: 'Arreglo de {payment_method_id, value, voucher?}. La suma debe ser igual al total de los ítems. Sin pago indicado y con cliente a crédito, usa un medio con for_wallet=true.',
            cash_box_id: 'Solo si algún pago NO es de crédito: caja con turno abierto.',
            shift_id: 'Solo si algún pago NO es de crédito: turno abierto de esa caja.'
        }),
        computed_fields: Object.freeze(['subTotal', 'total', 'transactionDetails']),
        template: Object.freeze({
            counterparty: { name: '', identification_number: null, email: null },
            thirdParty_id: null,
            store_id: null,
            costCenter_id: null,
            bussines_id: null,
            concept_id: null,
            description: '',
            items: [{ product_id: null, units: 1, unit_value: 0 }],
            payments: [{ payment_method_id: null, value: 0, voucher: null }],
            cash_box_id: null,
            shift_id: null
        })
    }),

    CashReceipt: Object.freeze({
        documentType: 'CashReceipt',
        label: 'Recibo de caja',
        formDoc: 'Formulario de recibo de caja (abono a cartera de cliente)',
        recognizes: 'Comprobante de ingreso en el que un cliente abona o paga una o más facturas pendientes.',
        implemented: true,
        system_fields: Object.freeze({
            company_id: 'Compañía autenticada.',
            created_by: 'Usuario autenticado.',
            user_id: 'Usuario autenticado.',
            request_id: 'Clave de idempotencia generada por el servidor.',
            doc_type: 'Fijo: "Cash Recipt".',
            status: 'Fijo: "active".',
            attached: 'Fijo: "-".',
            instances: 'Fijo: [].'
        }),
        fill_fields: Object.freeze({
            counterparty: 'SIEMPRE: {name, identification_number, email} del cliente que paga, tal como aparecen en el documento.',
            thirdParty_id: 'ID del CLIENTE solo si find_third_party devolvió "exact"; si no, null.',
            store_id: 'ID de tienda.',
            costCenter_id: 'ID del centro de costo.',
            bussines_id: 'Opcional. ID del negocio.',
            concept_id: 'ID de un concepto de recaudo activo (for_balance=false y for_cash_exit=false).',
            description: 'Texto corto con la referencia del recibo.',
            payedBills: 'Arreglo de {receivable_id, paid_value}. receivable_id sale de search_receivables (cartera pendiente de ese cliente). paid_value no puede superar el saldo.',
            payments: 'Arreglo de {payment_method_id, value, voucher?}. NO admite medios de crédito. La suma debe igualar el total abonado.',
            cash_box_id: 'Caja con turno abierto (obligatoria).',
            shift_id: 'Turno abierto de esa caja (obligatorio).'
        }),
        computed_fields: Object.freeze(['subTotal', 'total', 'transactionDetails']),
        template: Object.freeze({
            counterparty: { name: '', identification_number: null, email: null },
            thirdParty_id: null,
            store_id: null,
            costCenter_id: null,
            bussines_id: null,
            concept_id: null,
            description: '',
            payedBills: [{ receivable_id: null, paid_value: 0 }],
            payments: [{ payment_method_id: null, value: 0, voucher: null }],
            cash_box_id: null,
            shift_id: null
        })
    }),

    // Tipos que el agente reconoce pero aún no sabe diligenciar: se clasifican
    // y se devuelven como "unsupported" hasta que tengan plantilla y builder.
    PurchaseInvoice: Object.freeze({
        documentType: 'PurchaseInvoice',
        label: 'Factura de compra',
        formDoc: 'FormNewPurchase (POST /facturation/newPurchase)',
        recognizes: 'Factura emitida por un proveedor a la empresa (la empresa aparece en "Bill to" / "Facturar a"), también de proveedores extranjeros o en otra moneda, p. ej. servicios de nube y suscripciones.',
        implemented: true,
        system_fields: Object.freeze({
            company_id: 'Compañía autenticada.',
            created_by: 'Usuario autenticado.',
            user_id: 'Usuario autenticado.',
            request_id: 'Clave de idempotencia generada por el servidor.',
            doc_type: 'Fijo: "Purchase Invoice".',
            status: 'Fijo: "active".',
            attached: 'Fijo: "-".',
            instance_id: 'Fijo: null.',
            step_id: 'Fijo: null.'
        }),
        fill_fields: Object.freeze({
            counterparty: 'SIEMPRE: {name, identification_number, email} del PROVEEDOR (el emisor) tal como aparecen en el documento, con alias "dba" incluidos.',
            thirdParty_id: 'ID del proveedor solo si find_third_party devolvió match_type "exact"; en cualquier otro caso déjalo null (el sistema le pedirá al usuario elegir entre los terceros parecidos).',
            store_id: 'ID de tienda.',
            costCenter_id: 'ID del centro de costo.',
            bussines_id: 'Opcional. ID del negocio.',
            concept_id: 'ID de un concepto de compra activo (concepts con for_balance=false).',
            description: 'Texto corto: número de factura del proveedor, fecha, periodo y moneda original.',
            items: 'Arreglo de {product_id, units, unit_value, description}. unit_value INCLUYE impuestos. product_id sale de search_products (producto o servicio de compra más parecido a cada línea). description = texto original de la línea.',
            paymentMethod: 'Arreglo de {payment_method_id, value, voucher?}. Una factura por pagar usa un medio de crédito (for_wallet=true, normalmente "COMPRA"); si ya se pagó, un medio de caja. La suma debe igualar el total.',
            cashBox_id: 'Solo si algún pago NO es de crédito: caja con turno abierto.',
            shift_id: 'Solo si algún pago NO es de crédito: turno abierto de esa caja.'
        }),
        computed_fields: Object.freeze(['subTotal', 'total', 'items[].total', 'transactionDetails']),
        template: Object.freeze({
            counterparty: { name: '', identification_number: null, email: null },
            thirdParty_id: null,
            store_id: null,
            costCenter_id: null,
            bussines_id: null,
            concept_id: null,
            description: '',
            items: [{ product_id: null, units: 1, unit_value: 0, description: '' }],
            paymentMethod: [{ payment_method_id: null, value: 0, voucher: null }],
            cashBox_id: null,
            shift_id: null
        })
    }),

    Quote: Object.freeze({
        documentType: 'Quote',
        label: 'Cotización',
        recognizes: 'Oferta de precios sin efecto contable.',
        implemented: false
    }),
    PaymentReceipt: Object.freeze({
        documentType: 'PaymentReceipt',
        label: 'Comprobante de egreso',
        recognizes: 'Pago de la empresa a un proveedor u otro gasto.',
        implemented: false
    })
});

export const DOCUMENT_TYPES = Object.freeze([...Object.keys(documentTemplates), 'Unknown']);

export const getDocumentTemplate = (documentType) => documentTemplates[documentType] ?? null;

export const listDocumentTypes = () => Object.values(documentTemplates).map(
    ({ documentType, label, recognizes, implemented }) => ({ documentType, label, recognizes, implemented })
);

export default documentTemplates;
