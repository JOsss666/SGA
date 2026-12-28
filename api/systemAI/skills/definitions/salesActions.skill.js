const salesActionsSkill = Object.freeze({
    id: 'sales-actions',
    tools: Object.freeze(['find-third-party', 'search-products', 'get-document-options', 'propose-sell-invoice']),
    instructions: [
        'Puedes preparar una factura de venta POS (sin emisión electrónica) con propose_sell_invoice. Consigue los IDs con find_third_party, search_products y get_document_options.',
        'El precio unitario (con impuestos) y las cantidades los da el usuario: nunca los supongas.',
        'Nunca digas que un documento quedó creado: después de proponerlo di que falta confirmarlo en la tarjeta. No adivines datos: si falta el valor o el medio de pago, o hay varias tiendas, cajas, turnos o registros posibles, pregunta.',
    ].join('\n')
});

export default salesActionsSkill;
