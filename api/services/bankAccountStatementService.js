import { appendBusinessDateRange, companyTimeZoneSql } from "./businessTimeZoneService.js";

const fail = (message, statusCode = 400) => {
    const error = new Error(message);
    error.statusCode = statusCode;
    throw error;
};

const requireId = (value, name) => {
    if (typeof value === "number" && !Number.isSafeInteger(value)) {
        fail(`${name} no es válido.`);
    }
    const id = String(value ?? "").trim();
    if (!/^[1-9]\d*$/.test(id)) fail(`${name} no es válido.`);
    return id;
};

const requireDate = (value, name) => {
    if (value == null || value === "") return null;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        fail(`${name} debe ser una fecha válida.`);
    }
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        fail(`${name} debe ser una fecha válida.`);
    }
    return value;
};

// Los importes bancarios admiten seis decimales. Se conservan como enteros
// durante la suma para evitar errores de redondeo en los saldos.
const amountUnits = (value) => {
    const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(value ?? ""));
    if (!match) return null;
    const exponent = Number(match[4] ?? 0);
    if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 100) return null;
    const fraction = match[3] ?? "";
    const scale = 6 + exponent - fraction.length;
    let units = BigInt(match[2] + fraction);
    if (scale >= 0) {
        units *= 10n ** BigInt(scale);
    } else {
        const divisor = 10n ** BigInt(-scale);
        if (units % divisor !== 0n) return null;
        units /= divisor;
    }
    return match[1] ? -units : units;
};

const amountText = (units) => {
    const sign = units < 0n ? "-" : "";
    const absolute = units < 0n ? -units : units;
    return `${sign}${absolute / 1000000n}.${String(absolute % 1000000n).padStart(6, "0")}`;
};

const currencyCode = (value) => {
    const code = String(value ?? "").trim().toUpperCase();
    return /^[A-Z]{3}$/.test(code) ? code : null;
};

const accountCurrencies = (policy = {}) => {
    const allowed = [...new Set((Array.isArray(policy.allowed_currencies)
        ? policy.allowed_currencies : []).map(currencyCode).filter(Boolean))];
    const primary = currencyCode(policy.primary_currency);
    if (!allowed.length && primary) return [primary];
    if (primary && !allowed.includes(primary)) return [];
    return allowed;
};

const movementKey = (row) => row.document_id && row.currency && row.units !== null
    ? JSON.stringify([String(row.document_id), row.currency, row.direction, String(row.units)])
    : null;

const groupBy = (rows, keyFor) => {
    const groups = new Map();
    for (const row of rows) {
        const key = keyFor(row);
        if (key == null) continue;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    }
    return groups;
};

// La cuenta contable es de naturaleza deudora. Una coincidencia entre
// fuentes solo se agrupa cuando es única en ambos lados y coincide en todo.
export function buildBankAccountStatement({ account, ledger = [], bank = [], start, end }) {
    const currencies = accountCurrencies(account.currency_policy ?? {});
    const warnings = new Set();
    let balanceAvailable = true;
    const warn = (message) => {
        warnings.add(message);
        balanceAvailable = false;
    };

    if (Number(account.link_count) > 1) {
        warn("La cuenta contable está vinculada a varias cuentas bancarias. Los movimientos contables se muestran compartidos y no se puede calcular un saldo individual.");
    }

    const ledgerRows = ledger.map((row) => {
        const methodCurrency = row.payment_currency ? currencyCode(row.payment_currency) : null;
        const currency = row.payment_currency
            ? (methodCurrency && currencies.includes(methodCurrency) ? methodCurrency : null)
            : currencies.length === 1 ? currencies[0] : null;
        const amount = amountUnits(row.amount);
        let direction = row.nature === "DB" ? "in" : row.nature === "CR" ? "out" : null;
        if (amount !== null && amount < 0n && direction) {
            direction = direction === "in" ? "out" : "in";
        }
        return {
            ...row,
            id: `ledger:${row.id}`,
            currency,
            direction,
            units: amount === null ? null : amount < 0n ? -amount : amount,
            source: "Contabilidad",
        };
    });
    const bankRows = bank.map((row) => ({
        ...row,
        id: `bank:${row.id}`,
        currency: currencyCode(row.currency),
        units: amountUnits(row.amount),
        source: "Registro bancario",
    }));

    const ledgerGroups = groupBy(ledgerRows, movementKey);
    const bankGroups = groupBy(bankRows, movementKey);
    const matchedBank = new Set();
    for (const [key, bankGroup] of bankGroups) {
        const ledgerGroup = ledgerGroups.get(key);
        if (bankGroup.length === 1 && ledgerGroup?.length === 1) {
            ledgerGroup[0].source = "Contabilidad y banco (coincidencia por documento)";
            matchedBank.add(bankGroup[0].id);
        }
    }

    const remainingBank = bankRows.filter((row) => !matchedBank.has(row.id));
    const remainingLedger = ledgerRows.filter((row) => row.source === "Contabilidad");
    const ledgerDocuments = new Set(remainingLedger.map((row) => row.document_id).filter(Boolean).map(String));
    if (remainingBank.some((row) => row.document_id && ledgerDocuments.has(String(row.document_id)))) {
        warn("Hay registros bancarios y contables del mismo documento sin una coincidencia única. Revisa esos movimientos para evitar duplicar el saldo.");
    }

    const rows = [...ledgerRows, ...remainingBank];
    if (rows.some((row) => !row.currency || row.units === null || !["in", "out"].includes(row.direction))) {
        warn("Hay movimientos sin moneda, importe o naturaleza identificables. El saldo no está disponible hasta revisar esos datos.");
    }
    if (rows.some((row) => !row.created_at || !row.business_date)) {
        warn("Hay movimientos sin fecha comercial identificable. El saldo no está disponible hasta revisar esos datos.");
    }

    rows.sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) ||
        a.id.localeCompare(b.id, "en", { numeric: true }));
    const totals = new Map();
    for (const row of rows) {
        if (!balanceAvailable) {
            row.balance = null;
            continue;
        }
        const current = totals.get(row.currency) ?? { in: 0n, out: 0n, count: 0 };
        current[row.direction] += row.units;
        current.count += 1;
        totals.set(row.currency, current);
        row.balance = amountText(current.in - current.out);
    }
    const balances = [...totals].map(([currency, total]) => ({
        currency,
        total_in: amountText(total.in),
        total_out: amountText(total.out),
        balance: amountText(total.in - total.out),
        detail_count: total.count,
    })).sort((a, b) => a.currency.localeCompare(b.currency));

    const movements = rows.reverse()
        .filter((row) => row.in_range ?? ((!start || row.business_date >= start) && (!end || row.business_date <= end)))
        .map(({ units, amount, nature, payment_currency, in_range, ...row }) => ({
            ...row,
            reference: row.reference ?? row.document_id ?? null,
            amount: units === null ? null : amountText(units),
        }));
    return { movements, balances, balance_available: balanceAvailable, warnings: [...warnings] };
}

export async function getBankAccountStatement(client, info = {}) {
    if (!client || typeof client.query !== "function") fail("Se requiere un cliente válido.", 500);
    const companyId = requireId(info.company_id, "company_id");
    const accountId = requireId(info.bank_account_id, "bank_account_id");
    const start = requireDate(info.start_date, "start_date");
    const end = requireDate(info.end_date, "end_date");
    if (start && end && start > end) fail("La fecha final debe ser igual o posterior a la inicial.");
    const zone = companyTimeZoneSql("$1");
    const accountResult = await client.query(
        `SELECT a.account_id, a.currency_policy, (${zone}) AS business_time_zone,
            (SELECT COUNT(*) FROM "Treasury".bank_accounts linked
             WHERE linked.company_id = a.company_id AND linked.account_id = a.account_id) AS link_count
         FROM "Treasury".bank_accounts a
         WHERE a.company_id = $1 AND a.id = $2`,
        [companyId, accountId]
    );
    const account = accountResult.rows[0];
    if (!account) fail("La cuenta bancaria no existe o no pertenece a la compañía.", 404);

    // Se consulta todo el historial para calcular el saldo anterior al rango.
    // La pertenencia al rango se determina con los límites comerciales en SQL.
    const range = (column) => {
        const values = [companyId, account.account_id];
        const clauses = [];
        appendBusinessDateRange({ whereClauses: clauses, values, column, start, end });
        return { values, expression: clauses.length ? clauses.join(" AND ") : "true" };
    };
    const ledgerRange = range("td.created_at");
    const ledgerResult = await client.query(
        `SELECT td.id, t.doc_id AS document_id, td.total::text AS amount,
            td.nature, pm.currency::text AS payment_currency,
            COALESCE(NULLIF(td.voucher, ''), NULLIF(d.description, ''), t.doc_type::text, 'Movimiento contable') AS description,
            d."ownSerial"::text AS reference,
            to_char(td.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
            to_char(td.created_at AT TIME ZONE (${zone}), 'YYYY-MM-DD') AS business_date,
            (${ledgerRange.expression}) AS in_range
         FROM "Ecosystem".transaction_detail td
         JOIN "Ecosystem".transactions t ON t.id = td.transaction_id AND t.company_id = td.company_id
         LEFT JOIN "Ecosystem".documents d ON d.id = t.doc_id AND d.company_id = td.company_id
         LEFT JOIN "Ecosystem".payment_methods pm ON pm.id = td."paymentMethod_id" AND pm.company_id = td.company_id
         WHERE td.company_id = $1 AND td.account_id = $2 AND td.status = 'posted'`,
        ledgerRange.values
    );
    const bankRange = range("bt.created_at");
    bankRange.values[1] = accountId;
    const bankResult = await client.query(
        `SELECT bd.id, bt.document_id, bd.currency, bd.amount::text AS amount, bd.direction,
            COALESCE(NULLIF(bt.description, ''), NULLIF(bd.concept, ''), 'Movimiento bancario') AS description,
            bt.document_id::text AS reference,
            to_char(bt.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
            to_char(bt.created_at AT TIME ZONE (${zone}), 'YYYY-MM-DD') AS business_date,
            (${bankRange.expression}) AS in_range
         FROM "Treasury".bank_transactions bt
         JOIN "Treasury".bank_transaction_details bd
           ON bd.company_id = bt.company_id AND bd.transaction_id = bt.id
         WHERE bt.company_id = $1 AND bt.bank_account_id = $2`,
        bankRange.values
    );
    const statement = buildBankAccountStatement({
        account, ledger: ledgerResult.rows, bank: bankResult.rows, start, end,
    });
    return {
        ...statement,
        movements: info.summary_only === true ? [] : statement.movements,
        business_time_zone: account.business_time_zone,
    };
}
