import { useAlert } from '../../../../context/context';
import { PreviewFile } from '../../containers/Preview/PreviewFile';
import { DocumentPreview } from '../../containers/Alerts/DocumentPreview';
import { ProcessStatusAlert } from '../../containers/Alerts/ProcessStatusAlert';
import './AttachmentCard.css';

const KIND_LABEL = {
    image: 'Imagen',
    document: 'Documento',
    report: 'Informe',
    record: 'Registro'
};

// DocumentPreview espera doc_id y doc_type; cada categoría de la búsqueda los trae distinto.
const documentData = (record, docId) => ({ ...record, doc_id: docId, doc_type: record.document_type });

/** Vista que abre la tarjeta, o null si el adjunto no tiene una. */
function getPreview({ file, kind, type, content }) {
    if (file) return <PreviewFile localFile={file}/>;
    if (kind !== 'record' || !content) return null;
    if (type === 'processes') return <ProcessStatusAlert instance_id={content.id}/>;
    if (type === 'documents') return <DocumentPreview data={documentData(content, content.id)}/>;
    if (type === 'electronicDocuments') return <DocumentPreview data={documentData(content, content.doc_id)}/>;
    return null;
}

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
    const { popInAlert } = useAlert();
    const view = !isLoading && !isError ? getPreview(attachment) : null;
    const openPreview = () => popInAlert(view, { id: `attachmentPreview-${attachment.id}` });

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

            {view && (
                <button type="button" className="attachmentOpen" onClick={openPreview} aria-label={`Ver ${title}`}/>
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
