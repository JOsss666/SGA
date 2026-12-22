import test from 'node:test';
import assert from 'node:assert/strict';
import { cashReceiptData, clientOrderData, companyPrintLogo } from '../documentData.js';
import { sellInvoiceData } from '../sellInvoice.js';
import { renderTemplate } from '../index.js';

const company = { company_key: 'demo', legal_name: 'Empresa de prueba', time_zone: 'America/Bogota' };
const document = {
    doc_id: 12, ownSerial: 3, instance_id: 45, thirdParty_name: 'Cliente',
    created_at: '2026-12-22T04:30:00Z', total: 20000
};

test('Vista previa y copia con código usan los mismos datos del documento', async () => {
    const cases = [
        ['cashReceipt', cashReceiptData({ ...document, paymentMethod: [{ name: 'Efectivo', value: 20000 }] }, company, false)],
        ['clientOrderV2', clientOrderData({ ...document, services: [{ name: 'Servicio', units: 2, value: 10000 }] }, company, false)],
        ['sellInvoice', sellInvoiceData({
            docInfo: document, attachedItems: [{ name: 'Servicio', units: 2, unit_value: 10000 }],
            paymentMethods: [{ name: 'Efectivo', value: 20000 }]
        }, company, false)]
    ];
    for (const [template, data] of cases) {
        const preview = await renderTemplate({ template, data });
        const barcodeCopy = await renderTemplate({ template, data: { ...data, showBarcode: true } });
        assert.match(preview, /Cliente/);
        assert.match(preview, /20\.000/);
        assert.doesNotMatch(preview, /<svg/);
        assert.match(barcodeCopy, /<svg/);
    }
});

test('Las cabeceras muestran la imagen de appConfig en las tres plantillas', async () => {
    const configuredCompany = {
        ...company,
        img: 'https://example.com/company.png',
        config: { img: 'https://example.com/config.png' }
    };
    const order = { ...document, services: [{ name: 'Servicio', units: 2, value: 10000 }] };
    const cases = [
        ['cashReceipt', cashReceiptData({ ...document, paymentMethod: [] }, configuredCompany, false)],
        ['clientOrderV1', clientOrderData(order, configuredCompany, false)],
        ['clientOrderV2', clientOrderData(order, configuredCompany, false)],
        ['sellInvoice', sellInvoiceData({ docInfo: document, attachedItems: [] }, configuredCompany, false)]
    ];
    for (const [template, data] of cases) {
        const html = await renderTemplate({ template, data });
        const header = html.match(/<header>([\s\S]*?)<\/header>/)?.[1];
        assert.match(header, /<img[^>]+src="https:\/\/example\.com\/config\.png"/);
        assert.doesNotMatch(header, /company\.png/);
    }
});

test('Usa la imagen de la empresa como respaldo y descarta fuentes no seguras', () => {
    assert.equal(companyPrintLogo({ config: {}, img: 'https://example.com/company.png' }),
        'https://example.com/company.png');
    assert.equal(companyPrintLogo({ config: { img: 'javascript:alert(1)' }, logo: 'data:image/png;base64,YQ==' }),
        'data:image/png;base64,YQ==');
    assert.equal(companyPrintLogo({ img: 'javascript:alert(1)' }), '');
});
