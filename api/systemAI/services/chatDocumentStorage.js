import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import SystemAIError from '../core/errors/SystemAIError.js';

export const CHAT_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const CHAT_DOCUMENT_MIME = Object.freeze({
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    csv: 'text/csv',
    md: 'text/markdown'
});

const invalidUpload = () => new SystemAIError('La carga del documento no es válida o ha vencido.', {
    statusCode: 400, code: 'INVALID_DOCUMENT_UPLOAD'
});

export const hasExpectedSignature = (extension, buffer) => {
    if (!Buffer.isBuffer(buffer) || !buffer.length) return false;
    if (extension === 'pdf') return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    if (extension === 'png') return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    if (extension === 'jpg' || extension === 'jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8;
    return !buffer.includes(0);
};

export function validateChatDocument(name, size) {
    if (typeof name !== 'string' || name.length > 255 || /[\x00-\x1f/\\]/.test(name)) throw invalidUpload();
    const extension = name.split('.').pop()?.toLowerCase();
    const mimeType = Object.hasOwn(CHAT_DOCUMENT_MIME, extension) ? CHAT_DOCUMENT_MIME[extension] : null;
    if (!name.includes('.') || !mimeType) {
        throw new SystemAIError('El tipo de documento no está permitido.', {
            statusCode: 415, code: 'UNSUPPORTED_DOCUMENT_TYPE'
        });
    }
    if (!Number.isSafeInteger(size) || size <= 0 || size > CHAT_DOCUMENT_MAX_BYTES) {
        throw new SystemAIError('El tamaño del documento no está permitido.', {
            statusCode: 413, code: 'DOCUMENT_TOO_LARGE'
        });
    }
    return { name, size, extension, mimeType };
}

// El ticket liga el objeto a la sesión y a la compañía. El cliente nunca
// proporciona una URL de lectura ni una clave de R2 que el servidor deba confiar.
export function createChatDocumentStorage({ env = process.env, now = Date.now, client, signUrl = getSignedUrl } = {}) {
    const account = env.R2_ACCOUNT_ID?.trim();
    const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
    const secret = env.R2_SECRET_ACCESS_KEY?.trim();
    const bucket = env.R2_CHAT_BUCKET?.trim();
    const publicBucket = env.R2_BUCKET?.trim();
    const configured = Boolean(account && accessKeyId && secret && bucket && bucket !== publicBucket);
    let storageClient = client;
    const getClient = () => {
        if (!configured) throw invalidUpload();
        storageClient ||= new S3Client({
            region: 'auto',
            endpoint: `https://${account}.r2.cloudflarestorage.com`,
            credentials: { accessKeyId, secretAccessKey: secret },
            requestChecksumCalculation: 'WHEN_REQUIRED',
            responseChecksumValidation: 'WHEN_REQUIRED'
        });
        return storageClient;
    };
    const mac = value => createHmac('sha256', secret).update('sga-chat-upload-v1:').update(value).digest();
    const issueTicket = payload => {
        const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
        return `${encoded}.${mac(encoded).toString('base64url')}`;
    };
    const verifyTicket = (ticket, auth) => {
        if (!configured || typeof ticket !== 'string' || ticket.length > 2048
            || auth?.companyId == null || auth?.userId == null) throw invalidUpload();
        const parts = ticket.split('.');
        if (parts.length !== 2) throw invalidUpload();
        const expected = mac(parts[0]);
        const received = Buffer.from(parts[1], 'base64url');
        if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw invalidUpload();
        let payload;
        try { payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); }
        catch { throw invalidUpload(); }
        if (payload.companyId !== String(auth.companyId) || payload.userId !== String(auth.userId)
            || !Number.isSafeInteger(payload.expires) || payload.expires <= now()
            || typeof payload.key !== 'string' || !/^chat\/[0-9a-f-]{36}$/.test(payload.key)) throw invalidUpload();
        const document = validateChatDocument(payload.name, payload.size);
        return { ...document, key: payload.key };
    };

    return {
        configured,
        async prepare({ name, size }, auth) {
            const document = validateChatDocument(name, size);
            if (!configured) return { mode: 'inline' };
            if (auth?.companyId == null || auth?.userId == null) throw invalidUpload();
            const key = `chat/${randomUUID()}`;
            const ticket = issueTicket({
                name, size, key, companyId: String(auth.companyId), userId: String(auth.userId),
                expires: now() + 30 * 60 * 1000
            });
            const uploadUrl = await signUrl(getClient(), new PutObjectCommand({
                Bucket: bucket, Key: key, ContentType: document.mimeType, ContentLength: size
            }), { expiresIn: 300, signableHeaders: new Set(['content-type', 'content-length']) });
            return { mode: 'r2', uploadUrl, ticket, mimeType: document.mimeType };
        },
        async resolve(ticket, auth) {
            const document = verifyTicket(ticket, auth);
            const s3 = getClient();
            let head;
            let bytes;
            try {
                head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: document.key }));
                if (head.ContentLength !== document.size
                    || head.ContentType?.split(';')[0]?.trim().toLowerCase() !== document.mimeType) throw invalidUpload();
                const isText = document.extension === 'csv' || document.extension === 'md';
                const result = await s3.send(new GetObjectCommand({
                    Bucket: bucket, Key: document.key,
                    Range: `bytes=0-${isText ? document.size - 1 : Math.min(15, document.size - 1)}`
                }));
                bytes = Buffer.from(await result.Body.transformToByteArray());
            } catch (error) {
                if (error instanceof SystemAIError) throw error;
                throw new SystemAIError('No se pudo verificar el archivo subido.', {
                    statusCode: 502, code: 'DOCUMENT_STORAGE_FAILED'
                });
            }
            if (!hasExpectedSignature(document.extension, bytes)) {
                throw new SystemAIError('El contenido del archivo no coincide con su extensión.', {
                    statusCode: 415, code: 'INVALID_DOCUMENT_CONTENT'
                });
            }
            const isText = document.extension === 'csv' || document.extension === 'md';
            const remoteUrl = isText ? null : await signUrl(s3, new GetObjectCommand({
                Bucket: bucket, Key: document.key
            }), { expiresIn: 1800 });
            return {
                originalname: document.name, size: document.size, buffer: bytes, remoteUrl
            };
        }
    };
}

export default createChatDocumentStorage();
