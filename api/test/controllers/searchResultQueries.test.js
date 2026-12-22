import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

// Ejecutar con node --experimental-test-module-mocks --test.
test('la consulta de una transacción localizada limita por compañía e ID', async () => {
    const queries = [];
    const noWrites = () => { throw new Error('No se permiten escrituras'); };
    mock.module('../../app.js', {
        exports: {
            useDataBase: async (sql, values) => {
                queries.push({ sql, values });
                return [true, [{ id: 42 }]];
            },
            withTransaction: noWrites, queryDataBase: noWrites,
            encrypt: value => value, isRelevanPrompt: () => false,
            actualDate: new Date('2026-12-19T00:00:00Z')
        }
    });
    try {
        const { default: controller } = await import('../../controllers/index.controller.js');
        const invoke = (method, body) => new Promise(resolve => {
            const req = new EventEmitter();
            let status;
            method(req, {
                writeHead: value => { status = value; },
                end: value => resolve({ status, body: JSON.parse(value) })
            });
            req.emit('data', JSON.stringify(body));
            req.emit('end');
        });
        await invoke(controller.getTransactions, { company_id: 7, id: 42 });
        assert.match(queries[0].sql, /transactions\.company_id = \$1/);
        assert.match(queries[0].sql, /transactions\.id = \$2/);
        assert.deepEqual(queries[0].values, [7, 42]);
        await invoke(controller.getTransactionDetails, { company_id: 7, transaction_id: 42, limit: 101 });
        assert.match(queries[1].sql, /transaction_detail\.company_id = \$1/);
        assert.match(queries[1].sql, /transaction_detail\.transaction_id = \$2/);
        assert.match(queries[1].sql, /LIMIT \$3/);
        assert.deepEqual(queries[1].values, [7, 42, 101]);
        assert.equal((await invoke(controller.getTransactions, { company_id: 7, id: 'bad' })).status, 400);
        assert.equal(queries.length, 2);
        await invoke(controller.getTransactions, { company_id: 7, doc_id: 90 });
        assert.match(queries[2].sql, /transactions\.doc_id = \$2/);
        assert.match(queries[2].sql, /concepts\.name AS concept_name/);
        assert.match(queries[2].sql, /transactions\.company_id = "Ecosystem"\.concepts\.company_id/);
        assert.deepEqual(queries[2].values, [7, 90]);
        await invoke(controller.getTransactions, { company_id: 7, id: 42, doc_id: 90 });
        assert.match(queries[3].sql, /transactions\.doc_id = \$3/);
        assert.deepEqual(queries[3].values, [7, 42, 90]);
        assert.equal((await invoke(controller.getTransactions, { company_id: 7, doc_id: 'bad' })).status, 400);
        assert.equal(queries.length, 4);
    } finally {
        mock.restoreAll();
    }
});
