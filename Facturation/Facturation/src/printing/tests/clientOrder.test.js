import test from 'node:test';
import assert from 'node:assert/strict';
import {clientOrderTemplate, renderTemplate} from '../index.js';
import { clientOrderData } from '../documentData.js';
import { resolveClientOrderConcept } from '../clientOrderConcept.js';
const order={doc_id:1,ownSerial:2122,created_at:'2026-12-21T14:30:00-05:00',services:[{units:1,name:'A & B',value:220000}],total:220000};
test('Resuelve el nombre por concept_id o por las transacciones del documento', async () => {
    const calls = [];
    const request = async (route, data) => {
        calls.push([route, data]);
        return route === '/getConcepts' ? [true, [{ name: 'Venta' }]]
            : [true, [{ doc_id: 12, concept_name: 'Venta' }, { doc_id: 12, concept_name: 'Venta' },
                { doc_id: 12, concept_name: 'Servicio' }, { doc_id: 13, concept_name: 'Otro documento' }]];
    };
    assert.equal(await resolveClientOrderConcept({ concept_id: 8, description: 'Nota' }, 7, request), 'Venta');
    assert.equal(await resolveClientOrderConcept({ id: 12, description: 'Nota' }, 7, request), 'Venta / Servicio');
    assert.deepEqual(calls, [
        ['/getConcepts', { company_id: 7, id: 8 }],
        ['/getTransactions', { company_id: 7, doc_id: 12 }]
    ]);
    assert.equal(await resolveClientOrderConcept({ doc_id: 12, description: 'Nota' }, 7, async () => [true, []]), null);
    assert.equal(await resolveClientOrderConcept({ doc_id: 12 }, 7, async () => [false, []]), null);
    assert.equal(await resolveClientOrderConcept({ concept_id: 8 }, 7, async () => [false, []]), null);
    await assert.rejects(resolveClientOrderConcept({ doc_id: 12 }, 7, async () => [false]), /concepto/);
    await assert.rejects(resolveClientOrderConcept({ doc_id: 12 }, 7, async () => [false, {}]), /concepto/);
});
test('La orden activa ubica el QR del documento después del título', async () => {
    const html = await renderTemplate({ template: clientOrderTemplate, data: {
        company: { company_key: 'demo', time_zone: 'America/Bogota' }, order
    } });
    assert.ok(html.indexOf('representación digital') > html.indexOf('ORDEN DE CLIENTE'));
});

test('La orden activa usa negritas explícitas y trunca las celdas largas', async () => {
    const html = await renderTemplate({ template: clientOrderTemplate, data: {
        company: { company_key: 'demo', time_zone: 'America/Bogota' },
        order: { ...order, instance_id: 123, description: 'Observación' }
    } });
    assert.match(html, /body:has\(> \.co-ticket\)\{[^}]*width:72mm;[^}]*margin:0;padding:0 2mm/);
    assert.match(html, /\.co-ticket\{[^}]*max-width:68mm;margin:0 auto;[^}]*font:400 /);
    assert.match(html, /\.co-ticket \.title\{text-align:left/);
    assert.match(html, /\.co-ticket \.title b\{font-size:18px;font-weight:800/);
    assert.match(html, /<div class="title"><b>ORDEN DE CLIENTE #2122<\/b><\/div>/);
    assert.match(html, /\.co-ticket table\{[^}]*table-layout:fixed/);
    assert.match(html, /\.co-ticket th,\.co-ticket td\{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis/);
    assert.match(html, /<th><b>Cant<\/b><\/th>/);
    assert.match(html, /<div class="caption">Escanea este QR/);
    assert.doesNotMatch(html, /<strong>/);
});

test('El concepto contable aparece antes del tercero y la descripción queda en Observaciones', async () => {
    const company = { company_key: 'demo', time_zone: 'America/Bogota' };
    for (const [fields, expected] of [
        [{ concept_name: 'Venta & entrega', description: 'Nota' }, 'Venta &amp; entrega'],
        [{ description: 'Referencia del pedido' }, '—'],
        [{}, '—']
    ]) {
        const data = clientOrderData({ ...order, ...fields, thirdParty_name: 'Cliente' }, company, false);
        const html = await renderTemplate({ template: clientOrderTemplate, data });
        assert.ok(html.includes(`<div>Concepto: ${expected}</div>`));
        assert.ok(html.indexOf('Concepto:') < html.indexOf('Tercero:'));
        if (fields.description) {
            assert.ok(html.includes(`<b>Observaciones:</b> ${fields.description}`));
            assert.ok(!html.includes(`<b>Observaciones: ${fields.description}</b>`));
        }
    }
});
for (const template of ['clientOrderV1','clientOrderV2']) {
    const render=(changes,showBarcode=true)=>renderTemplate({template,data:{company:{company_key:'demo',time_zone:'America/Bogota'},order:{...order,...changes},showBarcode}});
    test(template+' posición y copias',async()=>{
        const html=await render({instance_id:123});
        assert.equal(html.indexOf('representación digital') < html.indexOf('ORDEN DE CLIENTE'),template==='clientOrderV2');
        assert.equal((html.match(/data:image\/png/g)||[]).length,2);
        assert.match(html,/<svg/);
        assert.match(html,/21-Dic-2026.*2:30pm/);
        assert.match(html,/A &amp; B/);
        assert.match(html,/<footer>.*Sapo SGA.*SGA 360/);
        const customer = await render({instance_id:123},false);
        assert.doesNotMatch(customer,/<svg/);
        assert.match(customer, /class="co-ticket customer"/);
        assert.match(customer, /<div class="closing">\s*<section[^>]*>[\s\S]*?<footer>[\s\S]*?Sapo SGA[\s\S]*?<\/footer>\s*<\/div>/);
        assert.doesNotMatch(html, /class="closing"|class="co-ticket customer"/);
        assert.doesNotMatch(await render({}),/<svg|estado de tu pedido|Base IVA|undefined/);
    });
}

test('Orden calcula el valor de la línea y respeta la zona comercial', async () => {
    const html = await renderTemplate({
        template: 'clientOrderV2',
        data: {
            company: { company_key: 'demo', time_zone: 'America/Bogota' },
            order: { ...order, created_at: '2026-12-22T04:30:00Z',
                services: [{ units: 3, service_name: 'Servicio', unit_value: 2000 }], total: 6000 }
        }
    });
    assert.match(html, /21-Dic-2026/);
    assert.match(html, /Servicio<\/td><td>6\.000/);
});
