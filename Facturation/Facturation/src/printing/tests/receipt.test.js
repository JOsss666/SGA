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

test('Recibo con QR de proceso antes del documento y CODE128 opcional', async () => {
    const data = structuredClone(job.data);
    data.receipt.instance_id = 22;
    data.receipt.processCode = 'COBRO';
    data.receipt.instanceOwnSerial = 17;
    data.showBarcode = true;
    const html = await renderTemplate({ ...job, data });
    assert.equal(html.match(/data:image\/png/g).length, 2);
    assert.match(html, /<svg[^>]+><rect/);
    assert.match(html, /COBRO #17/);
    assert.ok(html.indexOf('COBRO #17') < html.indexOf('Recibo de caja #5'));
    assert.ok(html.indexOf('Recibo de caja #5') < html.indexOf('<svg'));
    assert.match(html, /<div class="caption">Escanea este QR/);
});

test('Reimpresión conserva la fecha comercial y el logo de la empresa', async () => {
    const data = structuredClone(job.data);
    data.company.time_zone = 'America/Bogota';
    data.company.logo = 'https://example.com/logo.png';
    data.receipt.created_at = '2026-12-22T04:30:00Z';
    const html = await renderTemplate({ ...job, data });
    assert.match(html, /<span>21-Dic-2026<\/span><span>11:30pm<\/span>/);
    assert.match(html, /src="https:\/\/example.com\/logo.png"/);
});

test('El recibo usa la jerarquía visual de la orden y el concepto del documento', async () => {
    const data = structuredClone(job.data);
    data.company.company_mail = 'correo@example.com';
    data.company.phone = '123456';
    data.receipt.concept_name = 'Ingreso de caja';
    const html = await renderTemplate({ ...job, data });
    assert.match(html, /body:has\(> \.receipt\)\{[^}]*width:72mm;[^}]*margin:0;padding:0 2mm/);
    assert.match(html, /\.receipt\{[^}]*max-width:68mm;[^}]*font:400 /);
    assert.match(html, /\.receipt \.title\{text-align:left/);
    assert.match(html, /\.receipt \.title b\{font-size:18px;font-weight:800/);
    assert.match(html, /<div class="title"><b>RECIBO DE CAJA #5<\/b><\/div>/);
    assert.match(html, /Concepto: Ingreso de caja[\s\S]*Tercero: Cliente/);
    assert.match(html, /<th><b>Método de pago<\/b><\/th><th><b>Valor<\/b><\/th>/);
    assert.match(html, /white-space:nowrap;overflow:hidden;text-overflow:ellipsis/);
    assert.match(html, /<div class="notes"><b>Observaciones:<\/b> &lt;script&gt;/);
    assert.match(html, /correo@example.com/);
    assert.match(html, /Tel: 123456/);
    assert.match(html, /<b>SGA 360<\/b>/);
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
