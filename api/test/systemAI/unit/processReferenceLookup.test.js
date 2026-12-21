import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVisibleReference } from '../../../services/searchQuery.js';
import { buildProcessControllerPayload } from '../../../systemAI/tools/executors/getProcessProcessInstances.executor.js';
import { buildDocumentsPayload } from '../../../systemAI/tools/executors/getDocuments.tool.js';
import { buildSalesInvoiceControllerPayload } from '../../../systemAI/tools/executors/getFacturationSellInvoices.executor.js';
import { buildPurchaseControllerPayload } from '../../../systemAI/tools/executors/getFacturationPurchases.executor.js';
import normalizeControllerRows from '../../../systemAI/tools/executors/normalizeControllerRows.js';

const context = { companyId: 7 };

test('reconoce consecutivos visibles con y sin código', () => {
    for (const reference of ['OT#7898', 'ot7898', 'OT-7898', 'OT 7898', ' OT # 7898 ']) {
        assert.deepEqual(parseVisibleReference(reference), { ownSerial: 7898, processCode: 'OT' });
        const payload = buildProcessControllerPayload({ operation: 'lookup', reference }, context);
        assert.equal(payload.company_id, 7);
        assert.equal(payload.ownSerial, 7898);
        assert.equal(payload.process_code, 'OT');
        assert.equal(payload.id, undefined);
        assert.equal(payload.limint, 25);
        assert.equal(payload.includeTotal, true);
    }
    for (const reference of ['#7898', '7898']) {
        const payload = buildProcessControllerPayload({ operation: 'lookup', reference }, context);
        assert.equal(payload.ownSerial, 7898);
        assert.equal(payload.process_code, undefined);
    }
});

test('rechaza búsquedas incompletas o contradictorias sin convertirlas en listados', () => {
    for (const args of [
        { operation: 'lookup' },
        { operation: 'lookup', reference: 'OT#0' },
        { operation: 'lookup', reference: 'OT#7898', ownSerial: 123 },
        { operation: 'lookup', reference: 'OT#7898', process_code: 'OP' },
        { operation: 'list', ownSerial: 7898 },
        { operation: 'lookup', ownSerial: 7898, limit: 101 },
        { operation: 'list', initial_date: '2026-02-30' },
        { operation: 'list', initial_date: '2026-12-18', final_date: '2026-12-17' }
    ]) {
        assert.throws(() => buildProcessControllerPayload(args, context), error => error.code === 'INVALID_TOOL_ARGUMENTS');
    }
});

test('listados y documentos se acotan desde el controlador', () => {
    const list = buildProcessControllerPayload({ operation: 'list', limit: 12 }, context);
    assert.equal(list.limint, 12);
    assert.equal(list.ownSerial, undefined);
    for (const build of [buildDocumentsPayload, buildSalesInvoiceControllerPayload, buildPurchaseControllerPayload]) {
        const payload = build({
            operation: 'by_serial', ownSerial: 7898, id: 999,
            initial_date: '2026-12-01', final_date: '2026-12-18', limit: 10
        }, context);
        assert.equal(payload.company_id, 7);
        assert.equal(payload.ownSerial, 7898);
        assert.equal(payload.id, undefined);
        assert.equal(payload.start_date, '2026-12-01');
        assert.equal(payload.end_date, '2026-12-18');
        assert.equal(payload.limint, 10);
        assert.equal(payload.includeTotal, true);
        assert.throws(() => build({ operation: 'by_serial' }, context), error => error.code === 'INVALID_TOOL_ARGUMENTS');
    }
    assert.equal(buildSalesInvoiceControllerPayload({ operation: 'latest' }, context).limint, 1);
});

test('conserva el total informado por SQL y distingue errores de resultados vacíos', () => {
    assert.deepEqual(normalizeControllerRows([false, []]), { total_count: 0, returned_count: 0, records: [] });
    assert.deepEqual(normalizeControllerRows([true, [{ id: 1, __total_count: '42' }]], 1), {
        total_count: 42, returned_count: 1, records: [{ id: 1 }]
    });
    assert.throws(() => normalizeControllerRows([false, {}]), error => error.code === 'AI_TOOL_DATA_QUERY_FAILED');
});
