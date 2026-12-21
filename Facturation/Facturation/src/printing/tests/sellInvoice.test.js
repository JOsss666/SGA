import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../index.js';
import { sellInvoiceData } from '../sellInvoice.js';

const company = { company_key: 'demo', legal_name: 'Empresa & Co', time_zone: 'America/Bogota' };
const info = {
    docInfo: {
        doc_id: 31, ownSerial: 12, total: 119000,
        instance_id: { id: 45, ownSerial: 8 },
        created_at: '2026-12-22T04:30:00Z', description: '<b>Nota</b>'
    },
    thirdPartyInfo: { names: 'Cliente <demo>' },
    attachedItems: [{ service_name: 'Servicio & soporte', units: 2, unit_value: 59500 }],
    baseValue: 100000,
    taxes: [{ name: 'IVA', rate: 19, total: 19000 }],
    paymentMethods: [{ name: 'Efectivo', value: 119000 }],
    electronInfo: { id: 7, url: 'https://example.com/invoice/7', code: 'CUFE&7' }
};

test('Factura: adapta creación y reimpresión con proceso, impuestos y factura electrónica', async () => {
    const data = sellInvoiceData(info, company, true);
    assert.equal(data.invoice.instance_id, 45);
    assert.equal(data.invoice.instanceOwnSerial, 8);
    const html = await renderTemplate({ template: 'sellInvoice', data });
    assert.match(html, /Factura de venta #12/);
    assert.match(html, /Cliente &lt;demo&gt;/);
    assert.match(html, /Servicio &amp; soporte/);
    assert.match(html, /&lt;b&gt;Nota&lt;\/b&gt;/);
    assert.match(html, /IVA \(19%\)/);
    assert.match(html, /119\.000/);
    assert.match(html, /Orden de trabajo #8/);
    assert.match(html, /CUFE: CUFE&amp;7/);
    assert.match(html, /no reemplaza la factura electrónica/);
    assert.equal((html.match(/data:image\/png/g) || []).length, 3);
    assert.match(html, /<svg/);
});

test('Factura sin proceso ni emisión electrónica permite imprimir la copia sin código', async () => {
    const data = sellInvoiceData({
        docInfo: { doc_id: 32, total: 20, thirdParty_name: 'Cliente' },
        attachedItems: [{ name: 'Ítem', units: 2, unit_value: 10 }]
    }, company, true);
    const html = await renderTemplate({ template: 'sellInvoice', data });
    assert.equal((html.match(/data:image\/png/g) || []).length, 1);
    assert.doesNotMatch(html, /<svg|CUFE:|Orden de trabajo|undefined/);
    assert.match(html, /Cliente/);
});

test('Factura incompleta o importe inválido se rechaza', async () => {
    await assert.rejects(renderTemplate({ template: 'sellInvoice', data: {} }), /incompleta/);
    const data = sellInvoiceData({ ...info, docInfo: { ...info.docInfo, total: 'abc' } }, company);
    await assert.rejects(renderTemplate({ template: 'sellInvoice', data }), /Importe/);
});
