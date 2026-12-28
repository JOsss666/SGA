// El concepto proviene del catálogo de la compañía y de la transacción asociada.
function conceptRows(response) {
    // useDataBase devuelve [false, []] cuando la consulta no encuentra filas.
    if (response?.[0] === false && Array.isArray(response[1]) && response[1].length === 0) return [];
    if (!response?.[0] || !Array.isArray(response[1])) throw new Error('No se pudo cargar el concepto del documento.');
    return response[1];
}

export async function resolveDocumentConcept(info, companyId, request) {
    if (info.concept_name) return info.concept_name;
    if (info.concept_id != null) {
        const response = await request('/getConcepts', { company_id: companyId, id: info.concept_id });
        return conceptRows(response)[0]?.name ?? null;
    }
    const docId = info.doc_id ?? info.id;
    if (docId == null) return null;
    const response = await request('/getTransactions', { company_id: companyId, doc_id: docId });
    const names = conceptRows(response)
        .filter(transaction => String(transaction.doc_id) === String(docId))
        .map(transaction => transaction.concept_name).filter(Boolean);
    return [...new Set(names)].join(' / ') || null;
}

export { resolveDocumentConcept as resolveClientOrderConcept };
