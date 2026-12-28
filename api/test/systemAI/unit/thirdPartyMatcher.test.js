import test from 'node:test';
import assert from 'node:assert/strict';
import { matchThirdParty } from '../../../systemAI/services/thirdPartyMatcher.js';

const rows = [
    { id: 1, names: 'Render', lastNames: null, corporative_name: null, indentification_number: '900123456', mail: 'billing@render.com', type: 'supplier' },
    { id: 2, names: 'Rendón Construcciones', lastNames: null, corporative_name: 'Rendón Construcciones SAS', indentification_number: '800111222', mail: 'a@rendon.co', type: 'client' },
    { id: 3, names: 'Juan', lastNames: 'Pérez', corporative_name: null, indentification_number: '1020', mail: 'juan@gmail.com', type: 'client' }
];

test('identificación exacta tiene prioridad e ignora puntos y guiones', () => {
    const result = matchThirdParty(rows, { identification_number: '900.123.456-', name: 'Otro nombre' });
    assert.equal(result.match_type, 'exact');
    assert.equal(result.candidates[0].id, 1);
});

test('sin cruce directo sugiere por nombre, incluso con alias dba y EIN distinto', () => {
    const result = matchThirdParty(rows, { identification_number: '82-4269471', name: 'Render Services, Inc dba Render', email: 'support@render.com', role: 'supplier' });
    assert.equal(result.match_type, 'suggested');
    assert.equal(result.candidates[0].id, 1);
    assert.ok(result.candidates[0].score >= 0.85);
});

test('cruza por dominio de correo cuando el nombre difiere', () => {
    const result = matchThirdParty(rows, { name: 'Cloud Hosting Ltd', email: 'ventas@render.com' });
    assert.equal(result.candidates[0].id, 1);
});

test('si no hay nada parecido responde none', () => {
    const result = matchThirdParty(rows, { name: 'Zeta Logistics Group', email: 'x@zeta.io' });
    assert.equal(result.match_type, 'none');
    assert.deepEqual(result.candidates, []);
});

test('no confunde nombres solo parecidos en el prefijo', () => {
    const result = matchThirdParty(rows, { name: 'Render' });
    assert.equal(result.candidates[0].id, 1);
    assert.ok(!result.candidates.some(c => c.id === 2 && c.score >= 0.85));
});

test('prioriza la cámara correcta sobre nombres de cámaras de otras ciudades', () => {
    const candidates = [
        { id: 1, names: 'CAMARA DE COMERCIO DE MEDELLIN', type: 'supplier' },
        { id: 2, names: 'CAMARA DE COMERCIO DE CALI', type: 'supplier' },
        { id: 3, names: 'CÁMARA DE COMERCIO DE BOGOTÁ', type: 'supplier' },
        { id: 4, names: 'CAMARA DE COMERCIO', type: 'supplier' }
    ];
    const result = matchThirdParty(candidates, {
        name: '26-09-01 CAMARA DE COMERCIO DE BOGOTA 11162089.pdf', role: 'supplier'
    });
    assert.equal(result.match_type, 'suggested');
    assert.equal(result.candidates[0].id, 3);
});

test('no confunde dominios .com.co y no usa correos públicos como coincidencia', () => {
    const candidates = [
        { id: 1, names: 'Empresa Uno', mail: 'uno@uno.com.co' },
        { id: 2, names: 'Empresa Dos', mail: 'dos@dos.com.co' },
        { id: 3, names: 'Empresa Tres', mail: 'tres@gmail.com' }
    ];
    assert.equal(matchThirdParty(candidates, { email: 'ventas@dos.com.co' }).candidates[0].id, 2);
    assert.equal(matchThirdParty(candidates, { email: 'otra@gmail.com' }).match_type, 'none');
});

test('una identificación parcial o similar requiere confirmación', () => {
    const result = matchThirdParty([{ id: 1, names: 'Empresa', indentification_number: '900123456' }], {
        identification_number: '900123456-7'
    });
    assert.equal(result.match_type, 'suggested');
    assert.equal(result.candidates[0].id, 1);
});

test('encuentra nombres parciales al escribir en el buscador', () => {
    const result = matchThirdParty([{ id: 3, names: 'CÁMARA DE COMERCIO DE BOGOTÁ' }], { name: 'cama' });
    assert.equal(result.candidates[0].id, 3);
});
