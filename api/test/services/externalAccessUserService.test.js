import test from 'node:test';
import assert from 'node:assert/strict';
import {
    createExternalAccessUserService, hashPassword, resolveExternalKey, verifyPassword
} from '../../services/externalAccessUserService.js';

test('la contraseña se guarda con sal y solo verifica la correcta', async () => {
    const first = await hashPassword('clave-segura-1');
    const second = await hashPassword('clave-segura-1');
    assert.notEqual(first, second);
    assert.equal(await verifyPassword('clave-segura-1', first), true);
    assert.equal(await verifyPassword('otra-clave-99', first), false);
    assert.equal(await verifyPassword('clave-segura-1', 'no-es-un-hash'), false);
});

test('la llave de una persona se traduce a la del acceso; cualquier otra queda igual', async () => {
    const person = { id: 3, access_key: 'parent', full_name: 'Ana' };
    assert.deepEqual(await resolveExternalKey(async () => [person], 'company', 'own'),
        { accessKey: 'parent', user: person });
    assert.deepEqual(await resolveExternalKey(async () => [], 'company', 'legacy'),
        { accessKey: 'legacy', user: null });
});

test('administrar usuarios filtra siempre por la compañía y valida la entrada', async () => {
    const calls = [];
    const service = createExternalAccessUserService({ query: async (sql, params) => {
        calls.push({ sql, params });
        return [];
    } });

    await assert.rejects(service.create({ companyId: 7, thirdPartyId: 5, fullName: 'Ana', mail: 'ana@x.co', password: 'corta' }), { statusCode: 400 });
    await assert.rejects(service.create({ companyId: 7, thirdPartyId: 5, fullName: ' ', mail: 'ana@x.co', password: 'clave-segura' }), { statusCode: 400 });
    assert.equal(calls.length, 0);

    // El tercero de otra compañía no tiene acceso visible y no se inserta nada.
    await assert.rejects(service.create({ companyId: 7, thirdPartyId: 5, fullName: 'Ana', mail: 'ana@x.co', password: 'clave-segura' }), { statusCode: 404 });
    await assert.rejects(service.setEnabled({ companyId: 7, userId: 9, enabled: false }), { statusCode: 404 });
    await assert.rejects(service.resetPassword({ companyId: 7, userId: 9, password: 'clave-segura' }), { statusCode: 404 });
    assert.ok(calls.every(call => call.params[0] === 7 && /company_id = \$1/.test(call.sql)));
    assert.ok(calls.every(call => !/INSERT/.test(call.sql)));
});

test('eliminar un usuario queda limitado a la compañía de la sesión', async () => {
    const calls = [];
    const service = createExternalAccessUserService({
        query: async (sql, params) => { calls.push({ sql, params }); return params[0] === 7 ? [{ id: 5 }] : []; }
    });
    assert.deepEqual(await service.remove({ companyId: 7, userId: '5' }), { id: 5 });
    assert.match(calls[0].sql, /DELETE FROM "Ecosystem"\.external_access_users\s+WHERE company_id = \$1 AND id = \$2/);
    assert.deepEqual(calls[0].params, [7, 5]);
    await assert.rejects(service.remove({ companyId: 8, userId: 5 }), { statusCode: 404 });
    await assert.rejects(service.remove({ companyId: 7, userId: 'x' }), { statusCode: 400 });
});

const accessService = ({ type = 'supplier', existing = false } = {}) => {
    const calls = [];
    const service = createExternalAccessUserService({
        hashAccessPassword: () => 'hash',
        query: async (sql, params) => {
            calls.push({ sql, params });
            if (sql.includes('INSERT INTO')) return existing ? [] : [{ id: 11 }];
            if (sql.includes('.thirdparties')) return [{ type }];
            if (sql.includes('FROM "Ecosystem".users\n')) return [{ id: 86, name: 'Ana' }];
            if (sql.includes('priority')) return [{ config: { access: {} } }];
            if (sql.includes('expired')) return existing ? [{ id: 4 }] : [];
            return [];
        }
    });
    return { service, calls };
};
const accessData = { companyId: 7, thirdPartyId: 214, mail: 'A@b.co', password: 'clave-segura', responsibleId: 86, expiresOn: '2027-12-31' };

test('crea el acceso con permisos del rol del portal y sin reemplazar uno existente', async () => {
    const { service, calls } = accessService();
    assert.deepEqual(await service.createAccess(accessData), { id: 11 });
    const insert = calls.find(call => call.sql.includes('INSERT INTO'));
    assert.match(insert.sql, /DO NOTHING/);
    assert.deepEqual(insert.params.slice(0, 6), [7, 214, 86, 'a@b.co', 'hash', '2027-12-31']);
    assert.equal(calls.find(call => call.sql.includes('priority')).params[1], 'Proveedor');
    await assert.rejects(accessService({ existing: true }).service.createAccess(accessData), { statusCode: 409 });
});

test('rechaza terceros sin portal, responsables ajenos, fechas inválidas y usuarios sin permiso', async () => {
    await assert.rejects(accessService({ type: 'employee' }).service.createAccess(accessData), { statusCode: 422 });
    const { service } = accessService();
    await assert.rejects(service.createAccess({ ...accessData, responsibleId: 99 }), { statusCode: 422 });
    await assert.rejects(service.createAccess({ ...accessData, expiresOn: '2027-02-30' }), { statusCode: 400 });
    await assert.rejects(service.assertCanEdit({ companyId: 7, actorId: 1 }), { statusCode: 403 });
});
