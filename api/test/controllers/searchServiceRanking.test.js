import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// Ejecutar con node --experimental-test-module-mocks --test.
test('busca terceros por nombre normalizado, identificación o correo con permisos de compañía', async () => {
    const queries = [];
    let canSearch = true;
    mock.module('../../app.js', {
        exports: {
            useDataBase: async (sql, values) => {
                queries.push({ sql, values });
                return [true, [{ id: 42, corporative_name: 'CÁMARA DE COMERCIO DE BOGOTÁ' }]];
            }
        }
    });
    mock.module('../../repositories/sessionRepository.js', {
        exports: { default: { findMembership: async (userId, companyId) => {
            assert.equal(userId, 4);
            assert.equal(companyId, 7);
            return { role_config: { access: { sections: {
                search: { overAll: canSearch }, thirdparties: { overAll: true }
            } } } };
        } } }
    });
    try {
        const { default: search } = await import('../../services/searchService.js');
        const options = { company_id: 7, user_id: 4, category: 'thirdParties', page: 2 };
        const [result] = await search('CÁMARA DE COMERCIO DE BOGOTÁ', options);
        assert.equal(result.results[0].id, 42);
        const { sql, values } = queries[0];
        assert.match(sql, /FROM "Ecosystem"\.thirdparties WHERE company_id = \$1/);
        assert.match(sql, /ORDER BY exact_id DESC, exact_mail DESC/);
        assert.match(sql, /LIMIT 5 OFFSET 5/);
        assert.deepEqual(values, [7, 'CÁMARA DE COMERCIO DE BOGOTÁ', 'camara de comercio de bogota', ['camara', 'comercio', 'bogota'], '']);
        await search('900.123.456-7', options);
        assert.equal(queries.at(-1).values[4], '9001234567');
        await search('impuestos@ccb.org.co', options);
        assert.equal(queries.at(-1).values[1], 'impuestos@ccb.org.co');
        canSearch = false;
        assert.deepEqual(await search('Cámara', options), []);
        assert.equal(queries.length, 3);
    } finally {
        mock.restoreAll();
    }
});
