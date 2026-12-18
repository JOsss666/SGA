import { useEffect, useState } from "react";
import { postInfo } from "../../../utils/functions";

/**
 * Presets de los documentos cargados en un formulario.
 * Solo consulta cuando enabled es true y para los documentos que aún no tiene.
 * views: { [doc_id]: respuesta de getDocumentPresets | { error } }
 */
export function usePresetViews({ companyId, documentIds, enabled }) {
    const [views, setViews] = useState({});
    const wanted = enabled ? documentIds.map(String) : [];
    const pendingKey = wanted.filter(documentId => !views[documentId]).join(',');

    useEffect(() => {
        if (!pendingKey) return undefined;
        let active = true;
        const load = async documentId => {
            try {
                const res = await postInfo('/inventory/getDocumentPresets', {
                    company_id: companyId,
                    doc_id: documentId
                });
                if (res?.status !== 'OK') throw new Error(res?.message);
                return [documentId, res.data];
            } catch (error) {
                console.error('Error al consultar los presets del documento:', error);
                return [documentId, { error: error?.message || 'No se pudieron consultar los presets de este documento.' }];
            }
        };
        Promise.all(pendingKey.split(',').map(load)).then(entries => {
            if (active) setViews(previous => ({ ...previous, ...Object.fromEntries(entries) }));
        });
        return () => { active = false; };
    }, [companyId, pendingKey]);

    const ready = documentIds.every(documentId => {
        const view = views[String(documentId)];
        return view && !view.error;
    });

    // Permite reintentar las consultas que fallaron.
    const retryFailed = () => setViews(previous => Object.fromEntries(
        Object.entries(previous).filter(([, view]) => !view.error)
    ));
    const reset = () => setViews({});

    return { views, ready, retryFailed, reset };
}
