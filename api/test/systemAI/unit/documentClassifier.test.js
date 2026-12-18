import test from 'node:test';
import assert from 'node:assert/strict';
import { getDocumentTemplate, listDocumentTypes, DOCUMENT_STATUS } from '../../../systemAI/tools/documentDictionary/documentTemplates.js';
import { finalizeDocumentDraft } from '../../../systemAI/services/documentDraftService.js';
import executeGetDocumentTemplate from '../../../systemAI/tools/executors/getDocumentTemplate.executor.js';
import documentClassifierAgent from '../../../systemAI/agents/definitions/documentClassifier.agent.js';

test('el diccionario devuelve la plantilla del formulario con campos del sistema y a diligenciar', async () => {
    const result = await executeGetDocumentTemplate({ arguments: { documentType: 'SellInvoice' } });
    assert.equal(result.found, true);
    assert.ok(result.fill_fields.thirdParty_id);
    assert.ok(result.system_fields.company_id);
    assert.deepEqual(result.computed_fields, ['subTotal', 'total', 'transactionDetails']);
    assert.ok(Array.isArray(result.template.items));
});

test('los tipos sin plantilla se reconocen pero no se diligencian', async () => {
    assert.equal(getDocumentTemplate('Quote').implemented, false);
    assert.equal(getDocumentTemplate('PurchaseInvoice').implemented, true);
    assert.ok(listDocumentTypes().some(type => type.documentType === 'CashReceipt' && type.implemented));
    const result = await finalizeDocumentDraft({ documentType: 'Quote', status: DOCUMENT_STATUS.READY, data: {}, context: {} });
    assert.equal(result.status, DOCUMENT_STATUS.UNSUPPORTED);
    assert.equal(result.data, null);
});

test('un borrador vacío nunca queda listo para aplicar', async () => {
    const result = await finalizeDocumentDraft({ documentType: 'SellInvoice', status: DOCUMENT_STATUS.READY, data: null, context: {} });
    assert.equal(result.status, DOCUMENT_STATUS.NEEDS_REVIEW);
    assert.equal(result.errors.length, 1);
});

test('el clasificador solo es de lectura y usa las tools del diccionario', () => {
    assert.equal(documentClassifierAgent.limits.readOnly, true);
    assert.ok(documentClassifierAgent.tools.includes('get-document-template'));
    assert.ok(documentClassifierAgent.limits.maxSteps > 1);
});

test('la plantilla de compra usa los campos de FormNewPurchase y deja lo contable al servidor', async () => {
    const result = await executeGetDocumentTemplate({ arguments: { documentType: 'PurchaseInvoice' } });
    assert.equal(result.found, true);
    assert.ok(Array.isArray(result.template.paymentMethod));
    assert.ok(result.fill_fields.counterparty.includes('PROVEEDOR'));
    assert.ok(result.template.counterparty);
    assert.ok(result.computed_fields.includes('transactionDetails'));
});
