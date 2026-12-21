import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
const url = path => new URL(path, import.meta.url).href;

const state = { role: {}, existing: [], created: 0 };
mock.module(url('../../../app.js'), {
    namedExports: {
        useDataBase: async sql => [true, sql.includes('treasury_request_key') ? state.existing : []]
    }
});
mock.module(url('../../../repositories/sessionRepository.js'), {
    defaultExport: { findMembership: async () => ({ role_config: state.role }) }
});
mock.module(url('../../../systemAI/tools/executors/documentBuilders.js'), {
    namedExports: {
        buildSellInvoiceInfo: async () => ({
            info: { thirdParty_id: 4, store_id: 1, total: '200.00', subTotal: '168.07',
                transactionDetails: [{ type: 'payment', paymentMethod_id: 1, total: '200.00' }] }
        }),
        buildCashReceiptInfo: async ({ args }) => ({
            info: { thirdParty_id: 4, total: '100.00', payedBills: [{ id: 9, paid_value: '100.00' }],
                transactionDetails: [{ type: 'payment', paymentMethod_id: 1, total: '100.00' }], request_id: args.request_id }
        })
    }
});
mock.module(url('../../../systemAI/tools/executors/createCashReceipt.executor.js'), {
    defaultExport: async () => {
        state.created += 1;
        return { document_id: 1, own_serial: 5, message: 'Recibo de caja #5 creado correctamente.' };
    }
});

mock.module(url('../../../systemAI/tools/executors/createSellInvoice.executor.js'), {
    defaultExport: async () => ({ document_id: 2, own_serial: 8, message: 'Factura de venta #8 creada.' })
});

const { default: service } = await import('../../../systemAI/services/actionProposalService.js');
const context = { companyId: 1, userId: 2, requestId: 'req' };
const propose = () => service.propose({ type: 'cash-receipt', args: { third_party_id: 4 }, context });

test('proponer no crea; confirmar crea una sola vez', async () => {
    const proposal = await propose();
    assert.equal(state.created, 0);
    assert.equal((await propose()).id, proposal.id);

    const result = await service.confirm({ token: proposal.token, companyId: 1, userId: 2 });
    assert.equal(result.own_serial, 5);
    assert.equal(state.created, 1);

    state.existing = [{ id: 1, ownSerial: 5 }];
    assert.equal((await service.confirm({ token: proposal.token, companyId: 1, userId: 2 })).replayed, true);
    assert.equal(state.created, 1);
    state.existing = [];
});

test('rechaza otra sesión, un token alterado, uno vencido y un rol sin permiso', async context_ => {
    const { token } = await propose();
    const before = state.created;
    const confirm = overrides => service.confirm({ token, companyId: 1, userId: 2, ...overrides });

    await assert.rejects(confirm({ userId: 3 }), { code: 'ACTION_PROPOSAL_FORBIDDEN' });
    await assert.rejects(confirm({ companyId: 8 }), { code: 'ACTION_PROPOSAL_FORBIDDEN' });
    await assert.rejects(confirm({ token: `${token.slice(0, -4)}AAAA` }), { code: 'INVALID_ACTION_PROPOSAL' });

    state.role = { access: { services: { sga: { AI: { documents: { cashreceipt: { create: false } } } } } } };
    await assert.rejects(confirm(), { code: 'ROLE_ACCESS_DENIED' });
    await assert.rejects(propose(), { code: 'ROLE_ACCESS_DENIED' });
    state.role = {};

    context_.mock.timers.enable({ apis: ['Date'], now: Date.now() + 16 * 60_000 });
    await assert.rejects(confirm(), { code: 'ACTION_PROPOSAL_EXPIRED' });
    assert.equal(state.created, before);
});

test('la factura de venta usa su propio ejecutor', async () => {
    const before = state.created;
    const proposal = await service.propose({
        type: 'sell-invoice', args: { third_party_id: 4, items: [{ product_id: 3, units: 2, unit_value: 100 }] }, context
    });
    assert.equal(proposal.noun, 'la factura de venta');
    assert.equal((await service.confirm({ token: proposal.token, companyId: 1, userId: 2 })).own_serial, 8);
    assert.equal(state.created, before);
});
