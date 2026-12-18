import utilsController from "../controllers/utilsController.js";
import { moneyUnits, moneyText } from "./customerAdvanceService.js";

const cashExitService = {};

const DOCUMENT_TYPE = "Exit Recipt";
const fail = (message) => { const error = new Error(message); error.statusCode = 422; throw error; };

// Todo lo que decide dinero se valida aquí, antes de escribir: el egreso solo
// puede abonar cuentas por pagar y salir por medios reales de pago.
const prepare = async (client, info) => {
    const required = ["company_id", "thirdParty_id", "store_id", "user_id", "concept_id", "request_id"];
    if (required.some((field) => info[field] === undefined || info[field] === null || info[field] === "")) {
        fail("Faltan datos obligatorios del egreso.");
    }

    const concept = (await client.query(`SELECT account_id, for_wallet, for_balance, "for_cashExit"
        FROM "Ecosystem".concepts WHERE id = $1 AND company_id = $2 AND status = 'active'`,
    [info.concept_id, info.company_id])).rows[0];
    if (!concept?.for_wallet || !concept.for_cashExit || concept.for_balance) {
        fail("Seleccione un concepto activo marcado para cartera y para gastos.");
    }

    const total = moneyUnits(info.total);
    const bills = info.payedBills ?? [];
    if (total <= 0n || bills.length === 0) fail("Seleccione las cuentas por pagar y su valor.");
    if (new Set(bills.map((bill) => String(bill.id))).size !== bills.length) fail("Hay cuentas por pagar repetidas.");
    if (bills.some((bill) => moneyUnits(bill.paid_value) <= 0n)) fail("Cada cuenta debe tener un valor mayor que cero.");

    const payments = (info.transactionDetails ?? []).filter((detail) => detail.type === "payment");
    if (payments.length === 0) fail("Agregue un medio de pago.");

    const methods = (await client.query(`SELECT id, account_id, for_balance, for_wallet
        FROM "Ecosystem".payment_methods WHERE company_id = $1 AND id = ANY($2::bigint[]) AND status = 'active'`,
    [info.company_id, payments.map((detail) => detail.paymentMethod_id)])).rows;

    for (const detail of payments) {
        const method = methods.find((item) => String(item.id) === String(detail.paymentMethod_id));
        if (!method) fail("Seleccione un medio de pago activo de la compañía.");
        if (method.for_wallet || method.for_balance) fail("El egreso solo admite medios de pago reales, sin crédito ni saldo a favor.");
        if (moneyUnits(detail.total) <= 0n) fail("Cada medio de pago debe tener un valor mayor que cero.");

        // La caja es opcional; si se indica, debe estar abierta.
        if (!detail.shift_id && !detail.cashBox_id) continue;
        const shift = (await client.query(`SELECT id FROM "Facturation".register_shifts
            WHERE id = $1 AND company_id = $2 AND "cashBox_id" = $3 AND status = 'open'`,
        [detail.shift_id, info.company_id, detail.cashBox_id])).rows[0];
        if (!shift) fail("Seleccione una caja abierta.");
    }

    const sum = (rows, field) => rows.reduce((value, row) => value + moneyUnits(row[field]), 0n);
    if (sum(bills, "paid_value") !== total || sum(payments, "total") !== total) {
        fail("Las cuentas y los medios de pago deben sumar el total del egreso.");
    }

    // La contabilización se arma en el servidor: débito a la cuenta del concepto,
    // crédito a cada medio de pago.
    const amount = moneyText(total);
    return {
        ...info,
        doc_type: DOCUMENT_TYPE,
        status: "active",
        cash_box_optional: true,
        total: amount,
        subTotal: amount,
        transactionDetails: [
            ...payments.map((detail) => ({ ...detail, subtotal: detail.total, nature: "CR", for_wallet: false })),
            { type: "operation", account_id: concept.account_id, total: amount, subtotal: amount, nature: "DB" }
        ]
    };
};

cashExitService.register = async (info) => {
    const request = { ...info, doc_type: DOCUMENT_TYPE };

    const result = await utilsController.withTransaction(async (client) => {
        const prepared = await prepare(client, request);
        const document = await utilsController.registerDocument(prepared, {
            includeProcessFields: false,
            client
        });

        if (document?.replayed) return { document };
        if (document?.id === undefined) throw new Error("No se pudo crear el recibo de egreso.");

        const documentInfo = { ...prepared, doc_id: document.id, ownSerial: document.ownSerial };
        await utilsController.applyPayablePayments(documentInfo, documentInfo.payedBills, document.id, { client });
        await utilsController.accountDocument(documentInfo, { client });
        await utilsController.linkDocumentInstances(document.id, documentInfo, { client });

        return { document };
    });

    await utilsController.refreshDocumentViews();
    const { document } = result;

    return {
        status: "OK",
        message: `Recibo de egreso #${document.ownSerial} creado correctamente.`,
        id: document.id,
        ownSerial: document.ownSerial,
        replayed: document.replayed === true
    };
};

export default cashExitService;
