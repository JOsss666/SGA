import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupThirdParties, thirdPartyOptions } from '../../../systemAI/services/thirdPartyLookup.js';

test('muestra todos los terceros de una compañía pequeña y ordena primero los relevantes', async () => {
    const rows = [
        { id: 1, names: 'Otro tercero' },
        { id: 2, names: 'CÁMARA DE COMERCIO DE BOGOTÁ', indentification_number: '900123456' },
        ...Array.from({ length: 25 }, (_, i) => ({ id: i + 3, names: `Tercero ${i}` }))
    ];
    const queries = [];
    const result = await lookupThirdParties({
        companyId: 7, query: { name: 'CAMARA DE COMERCIO DE BOGOTA' }, includeSmall: true,
        read: async (sql, values) => { queries.push({ sql, values }); return rows; }
    });
    assert.equal(result.match_type, 'suggested');
    assert.equal(result.candidates.length, 27);
    assert.equal(result.candidates[0].id, 2);
    assert.deepEqual(queries[0].values, [7]);
    assert.equal(thirdPartyOptions(result.candidates)[0].value, 2);
});

test('busca la identificación directamente antes de cualquier muestra', async () => {
    const queries = [];
    const result = await lookupThirdParties({
        companyId: 9, query: { identification_number: '900.123.456-7' },
        read: async (sql, values) => {
            queries.push({ sql, values });
            return [{ id: 8000, names: 'Cámara', indentification_number: '9001234567' }];
        }
    });
    assert.equal(result.match_type, 'exact');
    assert.equal(result.candidates[0].id, 8000);
    assert.equal(queries.length, 1);
    assert.match(queries[0].sql, /company_id = \$1/);
    assert.match(queries[0].sql, /regexp_replace/);
    assert.deepEqual(queries[0].values, [9, '9001234567']);
});

test('en compañías grandes ordena en SQL antes de limitar candidatos', async () => {
    const queries = [];
    const result = await lookupThirdParties({
        companyId: 7, query: { name: 'Cámara de Comercio de Bogotá' }, includeSmall: true,
        read: async (sql, values) => {
            queries.push({ sql, values });
            if (!sql.includes('WITH normalized')) return Array.from({ length: 51 }, (_, i) => ({ id: i + 1 }));
            return [{ id: 8001, names: 'CAMARA DE COMERCIO DE BOGOTA' }];
        }
    });
    assert.equal(result.candidates[0].id, 8001);
    assert.match(queries[1].sql, /ORDER BY[\s\S]*name_hits DESC[\s\S]*LIMIT 200/);
    assert.equal(queries[1].values[0], 7);
    assert.ok(queries[1].values[2].includes('bogota'));
});

test('rechaza compañías inválidas y nunca convierte una búsqueda vacía en una consulta global', async () => {
    await assert.rejects(() => lookupThirdParties({ companyId: 0 }), error => error.code === 'COMPANY_REQUIRED');
    const result = await lookupThirdParties({
        companyId: 7, query: { name: 'Zeta Logística' },
        read: async () => [{ id: 1, names: 'Juan Pérez' }]
    });
    assert.equal(result.match_type, 'none');
    assert.deepEqual(result.candidates, []);
});
