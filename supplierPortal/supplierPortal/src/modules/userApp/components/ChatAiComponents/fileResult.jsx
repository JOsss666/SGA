import './fileResult.css';

const fileStates = {
    ready: 'Disponible',
    loading: 'Preparando archivo…',
    error: 'No se pudo preparar el archivo'
};

export function FileResult({ name, description, status = 'ready', onOpen, onDownload }) {
    const state = Object.hasOwn(fileStates, status) ? status : 'ready';
    if (!name) return null;

    return (
        <section className="fileResult" aria-label="Archivo generado">
            <div className="fileResultHeader">
                <span className="fileResultIcon" aria-hidden="true"><i className="fa-regular fa-file-lines"/></span>
                <div className="fileResultText">
                    <strong>{name}</strong>
                    {description && <span>{description}</span>}
                    <small className={state === 'error' ? 'fileResultError' : ''} role="status">{fileStates[state]}</small>
                </div>
            </div>
            {state === 'ready' && (onOpen || onDownload) && (
                <div className="fileResultActions">
                    {onOpen && <button type="button" onClick={onOpen}><i className="fa-regular fa-eye" aria-hidden="true"/> Ver</button>}
                    {onDownload && <button type="button" onClick={onDownload}><i className="fa-solid fa-download" aria-hidden="true"/> Descargar</button>}
                </div>
            )}
        </section>
    );
}
