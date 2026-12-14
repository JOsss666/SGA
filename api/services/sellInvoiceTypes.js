// Tipos de documento que se comportan como factura de venta. La diferencia entre
// ambos es la caja: solo 'Sell Invoice' (POS) registra movimiento de turno.
export const INSTITUTIONAL_SELL_INVOICE = 'Institutional Sell Invoice';
export const SELL_INVOICE_TYPES = Object.freeze(['Sell Invoice', INSTITUTIONAL_SELL_INVOICE]);

export const isSellInvoice = (docType) => SELL_INVOICE_TYPES.includes(docType);

// Solo para reglas de negocio (p. ej. requisitos de un proceso). Las consultas
// de documentos filtran exactamente por los tipos que reciben.
export const expandSellInvoiceTypes = (types) => (
    Array.isArray(types) && types.includes('Sell Invoice')
        ? [...new Set([...types, ...SELL_INVOICE_TYPES])]
        : types
);

// Cada tipo lleva su propio consecutivo, así que la referencia ante el proveedor
// electrónico necesita un prefijo distinto para no chocar.
export const sellInvoiceReferenceCode = (docType, ownSerial) => (
    `${docType === INSTITUTIONAL_SELL_INVOICE ? 'FVEI' : 'FVE'}_${ownSerial}`
);
