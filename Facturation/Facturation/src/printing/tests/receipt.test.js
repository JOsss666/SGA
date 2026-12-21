import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate, printTemplate, printCreatedDocument } from '../index.js';

const job = {
    template: 'cashReceipt',
    data: {
        company: { company_key: 'demo', legal_name: 'Empresa & Co' },
        receipt: {
            doc_id: 21, ownSerial: 5, thirdParty_name: 'Cliente',
            description: '<script>alert(1)</script>', total: 12500,
            paymentMethod: [{ name: 'Efectivo', value: 12500 }]
        }
    }
};

test('Recibo sin orden, con datos escapados y QR', async () => {
    const html = await renderTemplate(job);
    assert.match(html, /Empresa &amp; Co/);
    assert.match(html, /&lt;script&gt;/);
    assert.match(html, /Efectivo/);
    assert.match(html, /12\.500/);
    assert.equal(html.match(/data:image\/png/g).length, 1);
    assert.doesNotMatch(html, /undefined|<script>|<svg/);
});

test('Orden con segundo QR y CODE128', async () => {
    const data = structuredClone(job.data);
    data.receipt.instance_id = 22;
    data.showBarcode = true;
    const html = await renderTemplate({ ...job, data });
    assert.equal(html.match(/data:image\/png/g).length, 2);
    assert.match(html, /<svg[^>]+><rect/);
    assert.match(html, /Orden de trabajo #22/);
});

test('Reimpresión conserva la fecha comercial y el logo de la empresa', async () => {
    const data = structuredClone(job.data);
    data.company.time_zone = 'America/Bogota';
    data.company.logo = 'https://example.com/logo.png';
    data.receipt.created_at = '2026-12-22T04:30:00Z';
    const html = await renderTemplate({ ...job, data });
    assert.match(html, /Fecha del documento/);
    const expectedDate = new Intl.DateTimeFormat('es-CO', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota'
    }).format(new Date(data.receipt.created_at));
    assert.ok(html.includes(expectedDate));
    assert.match(html, /src="https:\/\/example.com\/logo.png"/);
});

test('Rechaza plantillas desconocidas y datos incompletos', async () => {
    await assert.rejects(renderTemplate({ ...job, template: '../archivo' }), /desconocida/);
    await assert.rejects(renderTemplate({ ...job, data: {} }), /Faltan/);
    const data = structuredClone(job.data);
    data.receipt.total = 'abc';
    await assert.rejects(renderTemplate({ ...job, data }), /Importe/);
});

test('Facturación entrega HTML a Electron y no duplica trabajos', async t => {
    const sent = [];
    const ipc = {
        invoke: async (channel, html) => {
            assert.equal(channel, 'print-html');
            assert.match(html, /Empresa &amp; Co/);
            return { accepted: true };
        },
        send: (...args) => sent.push(args)
    };
    globalThis.window = { require: () => ({ ipcRenderer: ipc }) };
    t.after(() => { delete globalThis.window; });
    const print = () => printTemplate(job.template, job.data);
    assert.equal((await print()).accepted, true);
    ipc.invoke = async () => { throw new Error('Rechazado'); };
    await assert.rejects(print(), /Rechazado/);
    assert.equal(sent.length, 0);
    ipc.invoke = async () => { throw new Error("No handler registered for 'print-html'"); };
    await print();
    assert.equal(sent.length, 1);
    assert.equal(sent[0][0], 'print-receipt');
    assert.match(sent[0][1], /Empresa &amp; Co/);
});

test('Un fallo de impresión no interrumpe el flujo de un documento creado', async () => {
    const notices = [];
    let attempts = 0;
    const printed = await printCreatedDocument(async () => {
        attempts++;
        throw new Error('No hay impresora POS disponible');
    }, notice => notices.push(notice));
    assert.equal(printed, false);
    assert.equal(attempts, 1);
    assert.equal(notices.length, 1);
    assert.match(notices[0].description, /El documento se creó/);
    assert.equal(await printCreatedDocument(async () => {}, () => assert.fail()), true);
});
