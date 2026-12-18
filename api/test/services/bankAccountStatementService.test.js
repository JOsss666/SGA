import test from "node:test";
import assert from "node:assert/strict";
import {
    buildBankAccountStatement,
    getBankAccountStatement,
} from "../../services/bankAccountStatementService.js";

const account = {
    account_id: "10",
    link_count: "1",
    currency_policy: { primary_currency: "COP", allowed_currencies: ["COP"] },
};
const ledger = (id, overrides = {}) => ({
    id: String(id),
    document_id: String(100 + id),
    amount: "100",
    nature: "DB",
    payment_currency: null,
    created_at: `2026-11-0${id}T12:00:00.000000Z`,
    business_date: `2026-11-0${id}`,
    ...overrides,
});
const bank = (id, overrides = {}) => ({
    id: String(id),
    document_id: String(200 + id),
    amount: "25.50",
    currency: "COP",
    direction: "out",
    created_at: `2026-11-0${id}T13:00:00.000000Z`,
    business_date: `2026-11-0${id}`,
    ...overrides,
});

test("incluye débitos, créditos y registros bancarios con saldo acumulado", () => {
    const result = buildBankAccountStatement({
        account,
        ledger: [ledger(1), ledger(2, { nature: "CR", amount: "30.125" })],
        bank: [bank(3)],
    });
    assert.equal(result.balance_available, true);
    assert.deepEqual(result.movements.map(row => [row.id, row.balance]), [
        ["bank:3", "44.375000"], ["ledger:2", "69.875000"], ["ledger:1", "100.000000"],
    ]);
    assert.equal(result.balances[0].balance, "44.375000");
    assert.equal(result.balances[0].total_out, "55.625000");
});

test("agrupa una coincidencia única sin duplicar el importe", () => {
    const result = buildBankAccountStatement({
        account, ledger: [ledger(1)], bank: [bank(1, {
            document_id: "101", amount: "100.000000", direction: "in",
        })],
    });
    assert.equal(result.movements.length, 1);
    assert.match(result.movements[0].source, /coincidencia/);
    assert.equal(result.balances[0].balance, "100.000000");
});

test("una coincidencia ambigua no produce un saldo definitivo", () => {
    const result = buildBankAccountStatement({
        account,
        ledger: [ledger(1), ledger(2, { document_id: "101" })],
        bank: [bank(1, { document_id: "101", amount: "100", direction: "in" })],
    });
    assert.equal(result.movements.length, 3);
    assert.equal(result.balance_available, false);
    assert.deepEqual(result.balances, []);
    assert.ok(result.movements.every(row => row.balance === null));
    assert.match(result.warnings[0], /coincidencia única/);
});

test("los registros parciales del mismo documento requieren revisión", () => {
    const result = buildBankAccountStatement({
        account, ledger: [ledger(1)], bank: [bank(1, { document_id: "101" })],
    });
    assert.equal(result.balance_available, false);
    assert.equal(result.movements.length, 2);
});

test("una reversión bancaria conserva su efecto después de agrupar el original", () => {
    const result = buildBankAccountStatement({
        account, ledger: [ledger(1)],
        bank: [
            bank(1, { document_id: "101", amount: "100", direction: "in" }),
            bank(2, { document_id: "101", amount: "100", direction: "out" }),
        ],
    });
    // La reversión no se confunde con el original contable.
    assert.equal(result.balance_available, true);
    assert.equal(result.movements.length, 2);
    assert.equal(result.balances[0].balance, "0.000000");
});

test("advierte sobre una cuenta contable compartida y conserva sus movimientos", () => {
    const result = buildBankAccountStatement({ account: { ...account, link_count: "2" }, ledger: [ledger(1)] });
    assert.equal(result.movements.length, 1);
    assert.equal(result.balance_available, false);
    assert.match(result.warnings[0], /varias cuentas bancarias/);
});

test("no inventa moneda para una cuenta multimoneda", () => {
    const multi = { ...account, currency_policy: { primary_currency: "COP", allowed_currencies: ["COP", "USD"] } };
    const result = buildBankAccountStatement({
        account: multi, ledger: [ledger(1), ledger(2, { payment_currency: "USD" })],
    });
    assert.equal(result.balance_available, false);
    assert.equal(result.movements.find(row => row.id === "ledger:1").currency, null);
    assert.equal(result.movements.find(row => row.id === "ledger:2").currency, "USD");
});

test("separa saldos por moneda y rechaza monedas incompatibles", () => {
    const multi = { ...account, currency_policy: { primary_currency: "COP", allowed_currencies: ["COP", "USD"] } };
    const result = buildBankAccountStatement({
        account: multi,
        ledger: [ledger(1, { payment_currency: "USD" }), ledger(2, { payment_currency: "COP" })],
    });
    assert.deepEqual(result.balances.map(row => [row.currency, row.balance]), [
        ["COP", "100.000000"], ["USD", "100.000000"],
    ]);
    assert.equal(buildBankAccountStatement({
        account, ledger: [ledger(1, { payment_currency: "USD" })],
    }).balance_available, false);
});

test("normaliza importes negativos y conserva precisión decimal", () => {
    const result = buildBankAccountStatement({
        account, ledger: [ledger(1, { amount: "-1.25e-1" }), ledger(2, { amount: "0.200001" })],
    });
    assert.equal(result.balances[0].balance, "0.075001");
    assert.equal(result.movements[1].direction, "out");
});

test("filtrar fechas conserva el saldo anterior al inicio del rango", () => {
    const result = buildBankAccountStatement({
        account, ledger: [ledger(1), ledger(2), ledger(3)],
        start: "2026-11-02", end: "2026-11-02",
    });
    assert.equal(result.movements.length, 1);
    assert.equal(result.movements[0].balance, "200.000000");
    assert.equal(result.balances[0].balance, "300.000000");
});

test("respeta el día comercial al cruzar medianoche durante el cambio de horario", () => {
    // Nueva York, 1 de noviembre de 2026, tiene 25 horas.
    const result = buildBankAccountStatement({
        account,
        ledger: [
            ledger(1, { created_at: "2026-11-01T03:59:59.999999Z", business_date: "2026-10-31", in_range: false }),
            ledger(2, { created_at: "2026-11-01T04:00:00.000000Z", business_date: "2026-11-01", in_range: true }),
            ledger(3, { created_at: "2026-11-02T04:59:59.999999Z", business_date: "2026-11-01", in_range: true }),
            ledger(4, { created_at: "2026-11-02T05:00:00.000000Z", business_date: "2026-11-02", in_range: false }),
        ],
        start: "2026-11-01", end: "2026-11-01",
    });
    assert.deepEqual(result.movements.map(row => row.id), ["ledger:3", "ledger:2"]);
    assert.deepEqual(result.movements.map(row => row.balance), ["300.000000", "200.000000"]);
    assert.equal(result.balances[0].balance, "400.000000");
});

test("un importe no representable no produce saldos incompletos", () => {
    const result = buildBankAccountStatement({
        account, ledger: [ledger(1, { amount: "0.0000001" })],
    });
    assert.equal(result.balance_available, false);
    assert.equal(result.movements[0].amount, null);
});

test("consulta por compañía y usa límites comerciales incluidos y excluidos", async () => {
    const calls = [];
    const client = { async query(sql, values) {
        calls.push({ sql, values });
        return { rows: calls.length === 1 ? [{ ...account, business_time_zone: "America/New_York" }] : [] };
    } };
    const result = await getBankAccountStatement(client, {
        company_id: "1", bank_account_id: "2", start_date: "2026-11-01", end_date: "2026-11-01",
    });
    assert.equal(result.business_time_zone, "America/New_York");
    assert.deepEqual(calls[0].values, ["1", "2"]);
    assert.deepEqual(calls[1].values, ["1", "10", "2026-11-01", "2026-11-01"]);
    assert.deepEqual(calls[2].values, ["1", "2", "2026-11-01", "2026-11-01"]);
    assert.match(calls[1].sql, /td\.company_id = \$1 AND td\.account_id = \$2 AND td\.status = 'posted'/);
    assert.match(calls[1].sql, /td\.created_at >= \(\$3::date/);
    assert.match(calls[1].sql, /td\.created_at < \(\(\(\$4::date \+ 1\)/);
    assert.match(calls[2].sql, /bt\.company_id = \$1 AND bt\.bank_account_id = \$2/);
});

test("rechaza cuentas ajenas, identificadores y fechas inválidas", async () => {
    const client = { async query() { return { rows: [] }; } };
    await assert.rejects(getBankAccountStatement(client, { company_id: 1, bank_account_id: 2 }), { statusCode: 404 });
    await assert.rejects(getBankAccountStatement(client, { company_id: 1, bank_account_id: 0 }), { statusCode: 400 });
    await assert.rejects(getBankAccountStatement(client, {
        company_id: 1, bank_account_id: 2, start_date: "2026-02-30",
    }), { statusCode: 400 });
    await assert.rejects(getBankAccountStatement(client, {
        company_id: 1, bank_account_id: 2, start_date: "2026-12-02", end_date: "2026-12-01",
    }), { statusCode: 400 });
});
