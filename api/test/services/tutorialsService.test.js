import test from 'node:test';
import assert from 'node:assert/strict';
import { tutorialsService, normalizeKeywords, slugify } from '../../services/tutorialsService.js';
import { requireTutorialAdmin } from '../../middleware/requireTutorialAdmin.js';

const recorder = (rows = []) => {
    const calls = [];
    return { calls, query: async (sql, values) => { calls.push({ sql, values }); return { rows }; } };
};

test('normaliza palabras clave y slugs', () => {
    assert.deepEqual(normalizeKeywords([' Caja ', 'caja', 'Cierre   diario', '']), ['caja', 'cierre diario']);
    assert.equal(slugify('Tesorería y Bancos!'), 'tesoreria-y-bancos');
});

test('el listado público aplica estado, visibilidad y exclusividad', async () => {
    const client = recorder();
    await tutorialsService.list(client, { companyId: 7, filters: { status: 'draft' } });
    const { sql, values } = client.calls[0];
    assert.match(sql, /t\.status = 'active' AND t\.is_visible AND \(NOT t\.exclusive OR t\.company_id = \$1\)/);
    assert.deepEqual(values, ['7', 24, 0]);
});

test('la fecha comercial usa la zona de la compañía sobre un valor UTC', async () => {
    const client = recorder();
    await tutorialsService.list(client, { companyId: 7 });
    assert.match(client.calls[0].sql, /created_at AT TIME ZONE 'UTC'\) AT TIME ZONE/);
    assert.match(client.calls[0].sql, /company_settings/);
});

test('rechaza URLs que no sean http o https', async () => {
    await assert.rejects(tutorialsService.create(recorder(), {
        companyId: 1, data: { name: 'a', description: 'b', url: 'javascript:alert(1)' }
    }), /http o https/);
});

test('rechaza exclusivo sin compañía y activo sin url', async () => {
    const base = { name: 'a', description: 'b' };
    await assert.rejects(tutorialsService.create(recorder(), { companyId: 1, data: { ...base, exclusive: true } }), /company_id/);
    await assert.rejects(tutorialsService.create(recorder(), { companyId: 1, data: { ...base, status: 'active' } }), /requiere url/);
});

test('exige una compañía válida', () => {
    assert.throws(() => tutorialsService.list(recorder(), { companyId: undefined }), /company_id/);
});

test('administrar está cerrado sin configuración y limitado a las compañías autorizadas', () => {
    const run = companyId => {
        let error;
        requireTutorialAdmin({ auth: { userId: 1, companyId } }, {}, value => { error = value; });
        return error?.statusCode ?? 200;
    };
    const previous = process.env.TUTORIALS_ADMIN_COMPANY_IDS;
    delete process.env.TUTORIALS_ADMIN_COMPANY_IDS;
    assert.equal(run(1), 403);
    process.env.TUTORIALS_ADMIN_COMPANY_IDS = '3, 9';
    assert.equal(run(9), 200);
    assert.equal(run(1), 403);
    if (previous === undefined) delete process.env.TUTORIALS_ADMIN_COMPANY_IDS;
    else process.env.TUTORIALS_ADMIN_COMPANY_IDS = previous;
});
