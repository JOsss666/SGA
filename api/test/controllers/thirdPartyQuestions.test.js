import test, { mock } from 'node:test';
import assert from 'node:assert/strict';

// Ejecutar con node --experimental-test-module-mocks --test.
test('la clasificación ofrece terceros ordenados y acepta la selección del usuario', async () => {
    const queries = [];
    const thirdParties = [
        { id: 1, names: 'Otro tercero' },
        { id: 2, corporative_name: 'CÁMARA DE COMERCIO DE BOGOTÁ', indentification_number: '900123456' },
        ...Array.from({ length: 25 }, (_, i) => ({ id: i + 3, names: `Tercero ${i}` }))
    ];
    const noWrites = () => { throw new Error('No se permiten escrituras'); };
    mock.module('../../app.js', {
        exports: {
            useDataBase: async (sql, values) => {
                queries.push({ sql, values });
                assert.match(sql, /"Ecosystem"\.thirdparties/);
                return [true, thirdParties];
            },
            withTransaction: noWrites,
            queryDataBase: noWrites
        }
    });
    mock.module('../../repositories/sessionRepository.js', {
        exports: { default: { findMembership: async () => ({ role_config: {} }) } }
    });
    try {
        const { completeDraftDefaults, applyDraftAnswers } = await import('../../systemAI/tools/executors/documentBuilders.js');
        const context = { companyId: 7, userId: 4 };
        const draft = {
            counterparty: { name: 'Cámara de Comercio de Bogotá' },
            store_id: 1, costCenter_id: 2, concept_id: 3
        };
        const result = await completeDraftDefaults({ documentType: 'SellInvoice', draft, context });
        const [question] = result.questions;
        assert.equal(question.field, 'thirdParty_id');
        assert.equal(question.searchable, true);
        assert.equal(question.options.length, 27);
        assert.equal(question.options[0].value, 2);
        assert.deepEqual(queries[0].values, [7]);

        const answered = applyDraftAnswers(result.draft, { thirdParty_id: 2 });
        const resumed = await completeDraftDefaults({ documentType: 'SellInvoice', draft: answered, context });
        assert.equal(resumed.draft.thirdParty_id, 2);
        assert.deepEqual(resumed.questions, []);
        assert.equal(queries.length, 1);
    } finally {
        mock.restoreAll();
    }
});
