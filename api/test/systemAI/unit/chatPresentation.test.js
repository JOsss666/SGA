import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import generalAssistant from '../../../systemAI/agents/definitions/generalAssistant.agent.js';
import {
    CHAT_PRESENTATION_COMPONENTS,
    CHAT_PRESENTATION_INSTRUCTIONS
} from '../../../systemAI/agents/presentation/chatPresentation.js';

test('el asistente recibe los contratos de presentación y las reglas de aprobación', () => {
    assert.ok(generalAssistant.instructions.includes(CHAT_PRESENTATION_INSTRUCTIONS));
    for (const [name, definition] of Object.entries(CHAT_PRESENTATION_COMPONENTS)) {
        assert.ok(CHAT_PRESENTATION_INSTRUCTIONS.includes(name + ' acepta ' + definition.props.join(', ')));
    }
    assert.match(CHAT_PRESENTATION_INSTRUCTIONS, /propose_sell_invoice/);
    assert.match(CHAT_PRESENTATION_INSTRUCTIONS, /propose_cash_receipt/);
    assert.match(CHAT_PRESENTATION_INSTRUCTIONS, /Nunca emitas ActionApproval/);
});

test('el ejemplo del prompt es JSON válido y usa una tabla con claves coincidentes', () => {
    const fence = String.fromCharCode(96).repeat(3);
    const example = CHAT_PRESENTATION_INSTRUCTIONS.split(fence + 'component\n')[1]?.split('\n' + fence)[0];
    const spec = JSON.parse(example);
    assert.equal(spec.component, 'DataTable');
    for (const column of spec.props.columns) {
        assert.ok(spec.props.rows.every(row => Object.hasOwn(row, column.key)));
    }
});

test('los componentes y propiedades del prompt existen en el catálogo del chat', async () => {
    const catalog = await readFile(new URL(
        '../../../../Facturation/Facturation/src/modules/userApp/components/ChatAiComponents/chatComponents.js',
        import.meta.url
    ), 'utf8');
    for (const [name, definition] of Object.entries(CHAT_PRESENTATION_COMPONENTS)) {
        const block = catalog.match(new RegExp('\\n    ' + name + ': \\{([\\s\\S]*?)(?=\\n    \\w+: \\{|\\n\\}\\);)'))?.[1];
        assert.ok(block, name + ' no está registrado');
        for (const prop of definition.props) {
            assert.match(block, new RegExp('\\b' + prop + ':')), name + '.' + prop;
        }
    }
});
