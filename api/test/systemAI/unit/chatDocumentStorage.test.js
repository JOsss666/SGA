import test from 'node:test';
import assert from 'node:assert/strict';
import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { createChatDocumentStorage, validateChatDocument } from '../../../systemAI/services/chatDocumentStorage.js';

const env = {
    R2_ACCOUNT_ID: 'account',
    R2_ACCESS_KEY_ID: 'key',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_CHAT_BUCKET: 'private-chat',
    R2_BUCKET: 'public-files'
};
const auth = { companyId: 7, userId: 12 };
const pdf = Buffer.from('%PDF-1.7 example document');

test('usa carga directa solo con un bucket dedicado', async () => {
    const inline = createChatDocumentStorage({ env: { ...env, R2_CHAT_BUCKET: env.R2_BUCKET } });
    assert.deepEqual(await inline.prepare({ name: 'a.pdf', size: pdf.length }, auth), { mode: 'inline' });
    const storage = createChatDocumentStorage({ env });
    const prepared = await storage.prepare({ name: 'a.pdf', size: pdf.length }, auth);
    const url = new URL(prepared.uploadUrl);
    assert.equal(prepared.mode, 'r2');
    assert.equal(url.searchParams.get('X-Amz-Expires'), '300');
    assert.equal(url.searchParams.get('X-Amz-SignedHeaders'), 'content-length;content-type;host');
});

test('verifica identidad, tamaño, firma y vencimiento antes de firmar lectura', async () => {
    let time = 1000;
    let content = pdf;
    let length = pdf.length;
    const commands = [];
    const client = {
        async send(command) {
            commands.push(command);
            if (command instanceof HeadObjectCommand) return { ContentLength: length, ContentType: 'application/pdf' };
            assert.ok(command instanceof GetObjectCommand);
            return { Body: { transformToByteArray: async () => content.subarray(0, 16) } };
        }
    };
    const storage = createChatDocumentStorage({
        env, client, now: () => time,
        signUrl: async (_client, command) => command instanceof GetObjectCommand ? 'https://signed.example/read' : 'https://signed.example/write'
    });
    const { ticket } = await storage.prepare({ name: 'a.pdf', size: pdf.length }, auth);
    await assert.rejects(storage.resolve(ticket, { ...auth, companyId: 8 }), { code: 'INVALID_DOCUMENT_UPLOAD' });
    await assert.rejects(storage.resolve(ticket, { ...auth, userId: 13 }), { code: 'INVALID_DOCUMENT_UPLOAD' });
    await assert.rejects(storage.resolve('bad.' + ticket.split('.')[1], auth), { code: 'INVALID_DOCUMENT_UPLOAD' });
    assert.equal(commands.length, 0);
    const file = await storage.resolve(ticket, auth);
    assert.equal(file.remoteUrl, 'https://signed.example/read');
    assert.equal(file.size, pdf.length);
    length++;
    await assert.rejects(storage.resolve(ticket, auth), { code: 'INVALID_DOCUMENT_UPLOAD' });
    length = pdf.length;
    content = Buffer.from('not a pdf');
    await assert.rejects(storage.resolve(ticket, auth), { code: 'INVALID_DOCUMENT_CONTENT' });
    time += 30 * 60 * 1000;
    await assert.rejects(storage.resolve(ticket, auth), { code: 'INVALID_DOCUMENT_UPLOAD' });
});

test('rechaza nombres y tamaños inválidos', () => {
    assert.throws(() => validateChatDocument('../a.pdf', 10));
    assert.throws(() => validateChatDocument('a.exe', 10), { code: 'UNSUPPORTED_DOCUMENT_TYPE' });
    assert.throws(() => validateChatDocument('a.constructor', 10), { code: 'UNSUPPORTED_DOCUMENT_TYPE' });
    assert.throws(() => validateChatDocument('a.pdf', 10 * 1024 * 1024 + 1), { code: 'DOCUMENT_TOO_LARGE' });
    assert.throws(() => validateChatDocument('a.pdf', 0), { code: 'DOCUMENT_TOO_LARGE' });
});
