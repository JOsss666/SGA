import { useEffect, useState } from 'react';
import { renderTemplate } from '../../../printing/index.js';
import './printTemplatePreview.css';

const documentStart = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<style>
    @page { margin: 0; }
    body { box-sizing: border-box; margin: 0 auto; padding: 0 2mm; width: 72mm; max-width: 100%; font-family: sans-serif; background: white; color: #111; }
    img { max-width: 100%; }
</style></head><body>`;

export function PrintTemplatePreview({ template, data, ready, error, notice, hasBarcode, onRetry }) {
    const [showBarcode, setShowBarcode] = useState(false);
    const [result, setResult] = useState(null);
    const [height, setHeight] = useState(420);
    const barcode = Boolean(hasBarcode && showBarcode);

    useEffect(() => {
        if (!ready) return;
        let active = true;
        renderTemplate({ template, data: { ...data, showBarcode: barcode } })
            .then(html => {
                if (active) setResult({ template, data, barcode, html });
            })
            .catch(renderError => {
                if (active) setResult({ template, data, barcode, error: renderError.message });
            });
        return () => { active = false; };
    }, [template, data, barcode, ready]);

    const current = ready && result?.template === template && result.data === data && result.barcode === barcode
        ? result : null;

    const resizeFrame = event => {
        const body = event.currentTarget.contentDocument?.body;
        if (body) setHeight(Math.max(1, Math.ceil(body.getBoundingClientRect().height) + 2));
    };

    return (
        <section className="printTemplatePreview" aria-label="Vista previa de impresión">
            {ready && notice && (
                <div role="status">
                    <p>{notice}</p>
                    {onRetry && <button type="button" onClick={onRetry}>Reintentar</button>}
                </div>
            )}
            {hasBarcode && ready && (
                <label className="printTemplatePreviewOption">
                    <input type="checkbox" checked={showBarcode} onChange={event => setShowBarcode(event.target.checked)} />
                    Mostrar copia con código de barras
                </label>
            )}
            {error || current?.error ? (
                <>
                    <p role="alert">{error || current.error}</p>
                    {onRetry && <button type="button" onClick={onRetry}>Reintentar</button>}
                </>
            ) : !current ? (
                <p role="status">Preparando vista previa…</p>
            ) : (
                <div className="printTemplatePreviewPaper">
                    <iframe
                        title="Documento de impresión"
                        sandbox="allow-same-origin"
                        srcDoc={documentStart + current.html + '</body></html>'}
                        style={{ height }}
                        onLoad={resizeFrame}
                    />
                </div>
            )}
        </section>
    );
}
