// Cada endpoint recibe texto SQL como valor: nunca debe aparecer dentro de la sentencia.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

const calls = [];
const app = await import('../../app.js');
mock.module('../../app.js', {
    namedExports: {
        ...app,
        useDataBase: async (sentence, values = []) => {
            calls.push({ sentence, values: [...values] });
            return [true, [{}]];
        }
    }
});

const { default: index } = await import('../../controllers/index.controller.js');
const { default: processes } = await import('../../controllers/processController.js');
const { default: inventory } = await import('../../controllers/inventoryController.js');

const EVIL = "1; SELECT pg_sleep(9) --";

const run = (handler, body) => new Promise((resolve, reject) => {
    calls.length = 0;
    const req = new EventEmitter();
    req.body = body;
    req.query = {};
    req.params = {};
    req.headers = {};
    const done = () => resolve([...calls]);
    const res = {
        writeHead() { return this; },
        status() { return this; },
        setHeader() {},
        json: done,
        send: done,
        end: done
    };
    Promise.resolve(handler(req, res, reject)).catch(reject);
    process.nextTick(() => {
        req.emit('data', JSON.stringify(body));
        req.emit('end');
    });
});

const assertSafe = queries => {
    assert.ok(queries.length > 0, 'no se ejecutó ninguna consulta');
    for (const { sentence, values } of queries) {
        assert.ok(!sentence.includes('pg_sleep'), sentence);
        const used = new Set([...sentence.matchAll(/\$(\d+)/g)].map(match => Number(match[1])));
        assert.equal(used.size, values.length, `marcadores y parámetros no coinciden:\n${sentence}`);
    }
};

const cases = [
    ['getConcepts.status', index.getConcepts, { company_id: 1, status: EVIL }],
    ['getThirdParties.limit', index.getThirdParties, { company_id: 1, limit: EVIL }],
    ['getThirdParties.limit válido', index.getThirdParties, { company_id: 1, limit: 5 }],
    ['getOp.limint', processes.getOp, { company_id: 1, limint: EVIL }],
    ['getInstanceHistorial.limint', processes.getInstanceHistorial, { company_id: 1, limint: EVIL }],
    ['searchDocument una fuente', processes.searchDocument, { company_id: EVIL, searchVal: EVIL, store_id: EVIL, initialDate: EVIL, finalDate: EVIL, types: ['OC'] }],
    ['searchDocument varias', processes.searchDocument, { company_id: 1, searchVal: EVIL, types: ['OP', 'OC', 'DC', 'FV', 'CI'] }],
    ['getMovements', inventory.getMovements, { company_id: EVIL, product_id: EVIL, limit: EVIL }],
    ['getDepartures', inventory.getDepartures, { company_id: EVIL, store_id: EVIL, cellar_id: EVIL, product_id: EVIL }],
    ['getRotation', inventory.getRotation, { company_id: EVIL, store_id: EVIL, product_id: EVIL, initialDate: EVIL, finalDate: EVIL }]
];

for (const [name, handler, body] of cases) {
    test(`${name} no escribe valores del cliente en el SQL`, async () => {
        assertSafe(await run(handler, body));
    });
}

test('getDocAnalyticDocNumber ignora columnas que no están permitidas', async () => {
    const queries = await run(index.getDocAnalyticDocNumber, {
        company_id: 1, doc_type: 'OC', period: 'MONTH',
        filterField: EVIL, filterValue: 'x', orderBy: EVIL
    });
    for (const { sentence } of queries) assert.ok(!sentence.includes('pg_sleep'), sentence);
});

test('getDocAnalyticDocNumberTable rechaza un doc_type con SQL', async () => {
    const queries = await run(index.getDocAnalyticDocNumberTable, { doc_type: EVIL });
    assert.equal(queries.length, 0);
});
