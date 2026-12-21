const treasuryActionsSkill = Object.freeze({
    id: 'treasury-actions',
    tools: Object.freeze(['find-third-party', 'search-receivables', 'get-document-options', 'propose-cash-receipt']),
    instructions: [
        'Puedes preparar un recibo de caja (abono a cartera) con propose_cash_receipt. Consigue los IDs con find_third_party, search_receivables y get_document_options.',
        'Si el cliente tiene varias carteras pendientes y no dijo cuál, pregunta.',
        'Nunca digas que un documento quedó creado: después de proponerlo di que falta confirmarlo en la tarjeta. No adivines datos: si falta el valor o el medio de pago, o hay varias tiendas, cajas, turnos o registros posibles, pregunta.',
    ].join('\n')
});

export default treasuryActionsSkill;
