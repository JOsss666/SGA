import { DOCUMENT_ACCEPTED_EXTENSIONS, DOCUMENT_MAX_BYTES } from '../../../../services/aiPromptService';

// Debe coincidir con DOCUMENT_MIME_BY_EXTENSION del backend (systemAIController).
export const IMAGE_EXTENSIONS = Object.freeze(['png', 'jpg', 'jpeg']);
export const IMAGE_ACCEPT = 'image/png,image/jpeg';
export const ANY_ACCEPT = DOCUMENT_ACCEPTED_EXTENSIONS.map(extension => `.${extension}`).join(',');

const MIME_EXTENSION = { 'image/png': 'png', 'image/jpeg': 'jpg' };

const FILE_ICONS = {
    pdf: 'fa-file-pdf',
    csv: 'fa-file-csv',
    md: 'fa-file-lines',
    png: 'fa-file-image',
    jpg: 'fa-file-image',
    jpeg: 'fa-file-image'
};

export const getExtension = name => (name?.includes('.') ? name.split('.').pop().toLowerCase() : '');

export const getFileIcon = extension => FILE_ICONS[extension] || 'fa-file';

export const formatFileSize = bytes => {
    if (!Number.isFinite(bytes)) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const getFileAttachmentId = file => `file:${file.name}:${file.size}:${file.lastModified}`;

/**
 * Valida un archivo antes de subirlo. Devuelve el motivo del rechazo o null.
 */
export const validateAttachmentFile = file => {
    const extension = getExtension(file.name);
    if (!DOCUMENT_ACCEPTED_EXTENSIONS.includes(extension)) {
        return `«${file.name}» no es compatible. Usa ${DOCUMENT_ACCEPTED_EXTENSIONS.join(', ').toUpperCase()}.`;
    }
    if (file.size > DOCUMENT_MAX_BYTES) {
        return `«${file.name}» pesa ${formatFileSize(file.size)}; el máximo es ${formatFileSize(DOCUMENT_MAX_BYTES)}.`;
    }
    if (file.size === 0) return `«${file.name}» está vacío.`;
    return null;
};

/**
 * Las capturas pegadas llegan como "image.png" (o sin extensión). Se les da un
 * nombre único y legible para que no colisionen entre sí.
 */
export const normalizePastedFile = (file, index = 0) => {
    const extension = getExtension(file.name) || MIME_EXTENSION[file.type];
    const isGeneric = !file.name || /^image\.\w+$/i.test(file.name) || !getExtension(file.name);
    if (!isGeneric || !extension) return file;
    const now = new Date();
    const stamp = [now.getHours(), now.getMinutes(), now.getSeconds()]
        .map(part => String(part).padStart(2, '0'))
        .join('');
    const suffix = index > 0 ? `-${index + 1}` : '';
    return new File([file], `captura-${stamp}${suffix}.${extension}`, {
        type: file.type,
        lastModified: Date.now() + index
    });
};

export const hasDraggedFiles = event => Array.from(event.dataTransfer?.types || []).includes('Files');
