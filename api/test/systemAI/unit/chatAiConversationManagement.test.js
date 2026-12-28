import test, { mock, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// La prueba usa un cliente simulado y nunca abre conexiones a la base de datos.
let queries = [];
let responses = [];
const client = {
    async query(sql, values) {
        queries.push({ sql, values });
        const response = responses.shift();
        assert.ok(response, 'Consulta inesperada');
        return response;
    }
};
mock.module('../../../app.js', {
    namedExports: { withTransaction: async operation => operation(client) }
});
const { default: conversations } = await import('../../../systemAI/services/ChatAiService.js');
const { createTaskPlanStore } = await import('../../../systemAI/services/taskPlanStore.js');
const auth = { companyId: 7, userId: 12 };
const owned = { rowCount: 1, rows: [{ id: 25, status: 'active' }] };
const columns = { rows: [{ has_pinned: true, has_deleted: true }] };
const legacy = { rows: [{ has_pinned: null, has_deleted: null }] };
beforeEach(() => { queries = []; responses = []; });

test('lista por propietario y estado con fijadas primero', async () => {
    responses = [columns, { rows: [{ id: 25 }] }];
    assert.deepEqual(await conversations.list(auth, 'archived'), [{ id: 25 }]);
    assert.match(queries[1].sql, /c.company_id = \$1 AND c.user_id = \$2 AND c.status = \$3 AND c.deleted_at IS NULL/);
    assert.match(queries[1].sql, /ORDER BY c.pinned_at DESC NULLS LAST/);
    assert.deepEqual(queries[1].values, [7, 12, 'archived']);
});

test('carga el historial anterior a la migración', async () => {
    responses = [legacy, { rows: [{ id: 25, pinned_at: null }] }];
    assert.deepEqual(await conversations.list(auth), [{ id: 25, pinned_at: null }]);
    assert.match(queries[1].sql, /NULL::timestamptz AS pinned_at/);
    assert.doesNotMatch(queries[1].sql, /c\.(pinned_at|deleted_at)/);
    assert.deepEqual(queries[1].values, [7, 12, 'active']);
    queries = [];
    responses = [owned, { rows: [{ id: 1, content: 'Hola' }] }];
    assert.deepEqual(await conversations.messages(auth, 25), [{ id: 1, content: 'Hola' }]);
    assert.match(queries[0].sql, /to_jsonb\(c\)->>'deleted_at' IS NULL/);
});

test('fija y desfija dentro del alcance del propietario', async () => {
    for (const pinned of [true, false]) {
        responses = [owned, columns, { rows: [{ id: 25, pinned_at: pinned ? '2026-12-19' : null }] }];
        await conversations.update(auth, 25, { pinned });
        const [lock, , update] = queries.splice(0);
        assert.match(lock.sql, /to_jsonb\(c\)->>'deleted_at' IS NULL FOR UPDATE/);
        assert.deepEqual(lock.values, [25, 7, 12]);
        assert.match(update.sql, /company_id = \$6 AND user_id = \$7 AND deleted_at IS NULL/);
        assert.deepEqual(update.values, [25, null, null, pinned, false, 7, 12]);
    }
});

test('archiva, restaura y cambia el nombre', async () => {
    for (const changes of [{ status: 'archived' }, { status: 'active' }, { title: '  Mi chat  ' }]) {
        responses = [owned, { rows: [{ id: 25 }] }];
        await conversations.update(auth, 25, changes);
        const update = queries[1];
        assert.equal(update.values[1], changes.title ? 'Mi chat' : null);
        assert.equal(update.values[2], changes.status ?? null);
        queries = [];
    }
});

test('elimina de forma lógica y exige propiedad', async () => {
    responses = [owned, columns, { rows: [{ id: 25, deleted_at: '2026-12-19' }] }];
    await conversations.update(auth, 25, { deleted: true });
    assert.match(queries[2].sql, /deleted_at = CASE WHEN/);
    assert.deepEqual(queries[2].values, [25, null, null, null, true, 7, 12]);
    queries = [];
    responses = [{ rowCount: 0, rows: [] }];
    await assert.rejects(conversations.update(auth, 25, { deleted: true }), { code: 'CHAT_NOT_FOUND' });
    assert.equal(queries.length, 1);
});

test('sin migración permite renombrar y archivar, y explica la limitación de preferencias', async () => {
    responses = [owned, { rows: [{ id: 25, status: 'archived' }] }];
    await conversations.update(auth, 25, { status: 'archived' });
    assert.deepEqual(queries[1].values, [25, null, 'archived', 7, 12]);
    assert.doesNotMatch(queries[1].sql, /SET.*pinned_at/);
    for (const changes of [{ pinned: true }, { deleted: true }]) {
        queries = [];
        responses = [owned, legacy];
        await assert.rejects(conversations.update(auth, 25, changes), { code: 'CHAT_PREFERENCES_UNAVAILABLE' });
        assert.equal(queries.length, 2);
    }
});

test('rechaza cambios inválidos antes de consultar datos', async () => {
    for (const changes of [{ pinned: 'true' }, { deleted: false }, { deleted: true, title: 'x' }, { title: ' ' }, {}]) {
        await assert.rejects(conversations.update(auth, 25, changes), { statusCode: 400 });
    }
    assert.equal(queries.length, 0);
});

test('los planes de conversaciones eliminadas quedan fuera de las consultas', async () => {
    const plans = createTaskPlanStore({ transaction: operation => operation(client) });
    responses = [{ rows: [] }, { rows: [] }];
    assert.equal(await plans.findPending(auth, 25), null);
    assert.equal(await plans.findLatest(auth, 25), null);
    for (const query of queries) {
        assert.match(query.sql, /to_jsonb\(c\)->>'deleted_at' IS NULL/);
        assert.deepEqual(query.values, [25, 7, 12]);
    }
});
