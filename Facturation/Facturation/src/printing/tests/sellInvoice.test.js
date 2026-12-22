import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTemplate } from '../index.js';
import { sellInvoiceData, invoiceTotals, invoiceConfig } from '../sellInvoice.js';

const company = {
    company_key: 'demo', legal_name: 'Empresa & Co', time_zone: 'America/Bogota',
    company_mail: 'ventas@example.com', phone: '123456',
    config: { img: 'https://example.com/logo.png' }
};
const info = {
    docInfo: {
        doc_id: 31, ownSerial: 12, total: 119000, concept_name: 'Venta',
        instance_id: { id: 45, ownSerial: 8 }, processCode: 'VENTA',
        created_at: '2026-12-22T04:30:00Z', description: 'Solo interna',
        specialConfig: { invoice_customer_description: '<b>Nota del cliente</b>' }
    },
    thirdPartyInfo: { thirdParty_name: 'Cliente <demo>' },
    attachedItems: [{ service_name: 'Servicio & soporte', units: 2, unit_value: 59500, tax_name: 'IVA', tax_rate: 19 }],
    taxes: [{ name: 'IVA', rate: 19, total: 19000 }],
    paymentMethods: [{ name: 'Efectivo', value: 119000 }],
    electronInfo: { id: 7, number: 'FV123', url: 'https://example.com/invoice/7', code: 'CUFE&7' }
};

test('Factura electrónica conserva jerarquía, datos y orden de códigos', async () => {
    const data = sellInvoiceData(info, company, true);
    assert.equal(data.invoice.instance_id, 45);
    assert.equal(data.invoice.instanceOwnSerial, 8);
    const html = await renderTemplate({ template: 'sellInvoice', data });
    assert.match(html, /body:has\(> \.si-ticket\)\{[^}]*width:72mm;[^}]*margin:0;padding:0 2mm/);
    assert.match(html, /src="https:\/\/example.com\/logo.png"/);
    assert.match(html, /ventas@example.com/);
    assert.match(html, /<span>21-Dic-2026<\/span><span>11:30pm<\/span>/);
    assert.match(html, /\.si-ticket \.title\{text-align:left/);
    assert.match(html, /<div class="title"><b>FACTURA DE VENTA #12<\/b><\/div>/);
    assert.match(html, /Concepto: Venta[\s\S]*Tercero: Cliente &lt;demo&gt;/);
    assert.match(html, /<th><b>Cant<\/b><\/th><th><b>Desc<\/b><\/th><th><b>Valor<\/b><\/th>/);
    assert.match(html, /white-space:nowrap;overflow:hidden;text-overflow:ellipsis/);
    assert.match(html, /Servicio &amp; soporte<\/td><td>119\.000,00<\/td>/);
    assert.match(html, /SubTotal<\/span><b>100\.000,00<\/b>/);
    assert.match(html, /Base IVA 19%<\/span><b>100\.000,00<\/b>/);
    assert.match(html, /IVA 19%<\/span><b>19\.000,00<\/b>/);
    assert.match(html, /<b>Observaciones:<\/b> &lt;b&gt;Nota del cliente/);
    assert.doesNotMatch(html, /Solo interna|Efectivo|<strong>/);
    assert.match(html, /<b>CUFE:<\/b> CUFE&amp;7/);
    assert.match(html, /<b>FV123<\/b>/);
    assert.match(html, /<b>VENTA #8<\/b>/);
    assert.ok(html.indexOf('CUFE:') < html.indexOf('VENTA #8'));
    assert.equal((html.match(/data:image\/png/g) || []).length, 2);
    assert.match(html, /no reemplaza la factura electrónica de venta/);
    assert.match(html, /<svg/);
    assert.match(html, /<footer>[\s\S]*<b>SGA 360<\/b>/);
});

test('Factura muestra dos decimales con unidades a la izquierda e importes a la derecha', async () => {
    const data = sellInvoiceData({
        docInfo: { doc_id: 33, total: 312298578 },
        attachedItems: [{ name: 'Material POP', units: 1, unit_value: 312298578 }],
        taxes: [{ name: 'IVA', rate: 19, total: 49862798.168067 }]
    }, company);
    const html = await renderTemplate({ template: 'sellInvoice', data });
    assert.match(html, /<td>1<\/td><td>Material POP<\/td><td>312\.298\.578,00<\/td>/);
    assert.match(html, /SubTotal<\/span><b>262\.435\.779,83<\/b>/);
    assert.match(html, /IVA 19%<\/span><b>49\.862\.798,17<\/b>/);
    assert.match(html, /th:first-child,\.si-ticket td:first-child\{text-align:left/);
    assert.match(html, /td:last-child,\.si-ticket th:last-child\{text-align:right/);
    assert.match(html, /white-space:nowrap;overflow-wrap:normal;text-align:right/);

    data.invoice.items[0].units = 1.234;
    const fractional = await renderTemplate({ template: 'sellInvoice', data });
    assert.match(fractional, /<td>1,23<\/td>/);
});

test('Factura sin emisión conserva el acceso a la representación y omite notas internas', async () => {
    const data = sellInvoiceData({
        docInfo: { doc_id: 32, total: 20, thirdParty_name: 'Cliente', description: 'Interna' },
        attachedItems: [{ name: 'Ítem', units: 2, unit_value: 10 }]
    }, company, true);
    const html = await renderTemplate({ template: 'sellInvoice', data });
    assert.equal((html.match(/data:image\/png/g) || []).length, 1);
    assert.doesNotMatch(html, /<svg|CUFE:|Observaciones:|Interna|undefined/);
    assert.match(html, /representación digital/);
    assert.match(html, /Cliente/);
});

test('Reutiliza el QR electrónico y conserva el pie sin código de barras', async () => {
    const data = sellInvoiceData({
        ...info, electronInfo: { id: 7, qr_image: 'data:image/png;base64,QUJDREVGR0hJSktM' }
    }, company, false);
    const html = await renderTemplate({ template: 'sellInvoice', data });
    assert.match(html, /alt="QR de factura electrónica" src="data:image\/png;base64,QUJDREVGR0hJSktM"/);
    assert.doesNotMatch(html, /<svg/);
    assert.match(html, /SGA 360/);
});

test('Agrupa bases de distintos impuestos y lee la configuración guardada', () => {
    const items = [
        { units: 1, unit_value: 119, tax_id: 1, tax_name: 'IVA', tax_rate: 19 },
        { units: 2, unit_value: 105, tax_id: 2, tax_name: 'IVA', tax_rate: 5 }
    ];
    const totals = invoiceTotals(items, 329);
    assert.equal(totals.subtotal, 300);
    assert.deepEqual(totals.taxes.map(t => [t.base, t.total]), [[100, 19], [200, 10]]);
    const withoutIds = invoiceTotals(items.map(item => ({ ...item, tax_id: null })), 329);
    assert.deepEqual(withoutIds.taxes.map(t => [t.rate, t.base]), [[19, 100], [5, 200]]);
    assert.deepEqual(invoiceConfig({ specialConfig: '{"invoice_customer_description":"Cliente"}' }),
        { invoice_customer_description: 'Cliente' });
    assert.deepEqual(invoiceConfig({ specialConfig: 'inválido' }), {});
});

test('Factura incompleta o importe inválido se rechaza', async () => {
    await assert.rejects(renderTemplate({ template: 'sellInvoice', data: {} }), /incompleta/);
    const data = sellInvoiceData({ ...info, docInfo: { ...info.docInfo, total: 'abc' } }, company);
    await assert.rejects(renderTemplate({ template: 'sellInvoice', data }), /Importe/);
});
