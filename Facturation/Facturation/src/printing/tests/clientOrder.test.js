import test from 'node:test';
import assert from 'node:assert/strict';
import {renderTemplate} from '../index.js';
const order={doc_id:1,ownSerial:2122,created_at:'2026-12-21T14:30:00-05:00',services:[{units:1,name:'A & B',value:220000}],total:220000};
for (const template of ['clientOrderV1','clientOrderV2']) {
    const render=(changes,showBarcode=true)=>renderTemplate({template,data:{company:{company_key:'demo'},order:{...order,...changes},showBarcode}});
    test(template+' posición y copias',async()=>{
        const html=await render({instance_id:123});
        assert.equal(html.indexOf('representación digital') < html.indexOf('ORDEN DE CLIENTE'),template==='clientOrderV2');
        assert.equal((html.match(/data:image\/png/g)||[]).length,2);
        assert.match(html,/<svg/);
        assert.match(html,/21-Dic-2026.*2:30pm/);
        assert.match(html,/A &amp; B/);
        assert.match(html,/<footer>.*Sapo SGA.*SGA 360/);
        assert.doesNotMatch(await render({instance_id:123},false),/<svg/);
        assert.doesNotMatch(await render({}),/<svg|estado de tu pedido|Base IVA|undefined/);
    });
}
