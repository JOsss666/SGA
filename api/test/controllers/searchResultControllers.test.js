import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// Ejecutar con node --experimental-test-module-mocks --test.
test('el detalle usa el controlador específico con compañía e ID acotados', async () => {
    const methods = Object.fromEntries([
        'getThirdParties', 'getDocuments', 'getProcessInstances',
        'getAccounts', 'getTransactions', 'getTransactionDetails', 'getElectronicDocuments'
    ].map(name => [name, () => name]));
    mock.module('../../controllers/index.controller.js', {
        exports: { default: methods }
    });
    mock.module('../../controllers/processController.js', {
        exports: { default: methods }
    });
    mock.module('../../controllers/electronicFacturationController.js', {
        exports: { default: { getDocuments: methods.getElectronicDocuments } }
    });
    try {
        const { readSearchResult } = await import('../../systemAI/tools/executors/getSearchResult.executor.js');
        const calls = [];
        const invoke = async (controller, payload) => {
            calls.push({ method: controller(), payload });
            return [true, [{ id: 42 }]];
        };
        const expected = {
            thirdParties: 'getThirdParties', documents: 'getDocuments',
            electronicDocuments: 'getElectronicDocuments', processes: 'getProcessInstances',
            accounts: 'getAccounts', transactions: 'getTransactions'
        };
        for (const [category, method] of Object.entries(expected)) {
            const result = await readSearchResult(category, { id: 42, document_type: 'Sell Invoice' }, { companyId: 7 }, invoke);
            assert.equal(result.record.id, 42);
            const call = calls.findLast(item => item.method === method);
            assert.equal(call.payload.company_id, 7);
            assert.equal(call.payload.id, 42);
            if (category === 'documents') assert.equal(call.payload.type, 'Sell Invoice');
            if (category === 'thirdParties') assert.equal(call.payload.comercialInfo, true);
            if (category === 'transactions') {
                assert.deepEqual(calls.at(-1), {
                    method: 'getTransactionDetails',
                    payload: { company_id: 7, transaction_id: 42, limit: 101 }
                });
                assert.equal(result.details.length, 1);
            }
        }
    } finally {
        mock.restoreAll();
    }
});
