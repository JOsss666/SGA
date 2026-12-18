import './AttachedCard.css'

export function AttachedCard({info,deleteAct,hideOptions}){
    return(
        <div className="AttachedCard">
            {!hideOptions && (
                <div className="optionsAttached">
                    <div className="inconH" onClick={()=>{
                        if(deleteAct != undefined){
                            deleteAct(info.name)
                        }
                    }}>
                        <i className="fa-solid fa-trash-can"/>
                    </div>
                </div>
            )}
            {info.loading && (
                <div className="loadingAttached">
                    <i className="fa-solid fa-spinner"/>
                </div>
            )}
            <strong>{info.name}</strong>
        </div>
    )
}

const KIND_LABEL = {
    image: 'Imagen',
    document: 'Documento',
    report: 'Informe',
    record: 'Registro'
};

/**
 * Tarjeta de un adjunto del chat. Las imágenes muestran la miniatura real;
 * documentos e informes, el ícono del tipo, el nombre y una etiqueta corta.
 * Con onRemove/onRetry ausentes queda en modo lectura (burbuja enviada).
 */
export function AttachmentCard({ attachment, onRemove, onRetry, compact = false }) {
    const { label, name, kind, preview, icon, status = 'ready', error, badge } = attachment;
    const title = label || name;
    const isImage = kind === 'image' && preview;
    const isLoading = status === 'loading';
    const isError = status === 'error';

    return (
        <div
            className={[
                'AttachmentCard',
                isImage ? 'attachmentImage' : 'attachmentFile',
                isError ? 'attachmentError' : '',
                compact ? 'attachmentCompact' : ''
            ].join(' ')}
            role="group"
            aria-label={`${KIND_LABEL[kind] || 'Adjunto'}: ${title}${isLoading ? ', cargando' : ''}${isError ? ', con error' : ''}`}
            aria-busy={isLoading || undefined}
            title={isError && error ? `${title}\n${error}` : title}
        >
            {isImage ? (
                <img src={preview} alt={title} draggable={false}/>
            ) : (
                <div className="attachmentBody">
                    <span className="attachmentName">{title}</span>
                    <span className="attachmentMeta">
                        <i className={`fa-solid ${icon || 'fa-paperclip'}`} aria-hidden="true"/>
                        <span>{badge || KIND_LABEL[kind] || 'Archivo'}</span>
                    </span>
                </div>
            )}

            {isLoading && (
                <div className="attachmentOverlay">
                    <i className="fa-solid fa-spinner attachmentSpinner" aria-hidden="true"/>
                </div>
            )}

            {isError && (
                <div className="attachmentOverlay attachmentOverlayError">
                    <i className="fa-solid fa-circle-exclamation" aria-hidden="true"/>
                    {onRetry && (
                        <button
                            type="button"
                            className="attachmentRetry"
                            onClick={() => onRetry(attachment)}
                            aria-label={`Reintentar ${title}`}
                        >
                            <i className="fa-solid fa-rotate-right" aria-hidden="true"/>
                            Reintentar
                        </button>
                    )}
                </div>
            )}

            {onRemove && (
                <button
                    type="button"
                    className="attachmentRemove"
                    onClick={() => onRemove(attachment.id)}
                    aria-label={`Quitar ${title}`}
                    title="Quitar"
                >
                    <i className="fa-solid fa-xmark" aria-hidden="true"/>
                </button>
            )}
        </div>
    );
}
