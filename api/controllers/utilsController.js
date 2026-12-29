import { useDataBase, withTransaction } from "../app.js";
import { prepareAdvanceDocument, applyCustomerAdvances, findDocumentRetry, saveDocumentRequest, moneyUnits, moneyText } from "../services/customerAdvanceService.js";
import processController from "./processController.js";
import { isSellInvoice } from '../services/sellInvoiceTypes.js';

const utilsController = {};

utilsController.readJsonBody = (req) => new Promise((resolve, reject) => {
    let data = "";

    req.on("data", chunk => {
        data += chunk;
    });

    req.on("end", () => {
        try {
            resolve(data ? JSON.parse(data) : {});
        } catch (err) {
            reject(err);
        }
    });

    req.on("error", reject);
});

utilsController.normalizeOptionalId = (value) => (
    value !== "" && value !== undefined && value !== null ? value : undefined
);

utilsController.withTransaction = withTransaction;

utilsController.normalizeProcessInstances = (info) => {
    const instances = Array.isArray(info.instances) && info.instances.length > 0
        ? info.instances
        : info.instance_id;

    if (!Array.isArray(instances)) {
        const instanceId = utilsController.normalizeOptionalId(instances);

        return instanceId !== undefined
            ? [{ instance_id: instanceId, step_id: info.step_id }]
            : [];
    }

    return instances
        .map(instance => {
            if (typeof instance === "object" && instance !== null) {
                return {
                    ...instance,
                    instance_id: instance.instance_id ?? instance.id
                };
            }

            return {
                instance_id: instance,
                step_id: info.step_id
            };
        })
        .filter(instance => utilsController.normalizeOptionalId(instance.instance_id) !== undefined);
};

utilsController.registerDocument = async (info, options = {}) => {
    if (options.client && info.request_id) {
        const retry = await findDocumentRetry(options.client, info);
        if (retry) return retry;
    }
    const processInstances = utilsController.normalizeProcessInstances(info);
    const primaryProcessInstance = processInstances[0];
    const instanceId = options.includeProcessFields
        ? utilsController.normalizeOptionalId(primaryProcessInstance?.instance_id)
        : undefined;

    const stepId = options.includeProcessFields
        ? utilsController.normalizeOptionalId(primaryProcessInstance?.step_id ?? info.step_id)
        : undefined;

    const docCreation = `
        INSERT INTO "Ecosystem".documents(
            company_id,
            store_id,
            "thirdParty_id",
            document_type,
            status,
            "subTotal",
            total,
            created_by,
            description,
            attached,
            instance_id,
            step_instance${info.specialConfig !== undefined ? ', "specialConfig"' : ''})
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12${info.specialConfig !== undefined ? ', $13::jsonb' : ''})
        RETURNING id, "ownSerial";
    `;

    const values = [
        info.company_id,
        info.store_id,
        info.thirdParty_id,
        info.doc_type ?? info.document_type ?? info.type,
        info.status,
        info.subTotal,
        info.total,
        info.created_by,
        info.description,
        JSON.stringify(info.attached),
        instanceId,
        stepId
    ];
    if (info.specialConfig !== undefined) values.push(JSON.stringify(info.specialConfig));

    if (options.client) {
        const result = await options.client.query(docCreation, values);
        await saveDocumentRequest(options.client, info, result.rows[0].id);
        return result.rows[0];
    }

    return await useDataBase(docCreation, values, 3);
};

utilsController.registerPurchaseItems = async (info, docId, options = {}) => {
    const items = Array.isArray(info.items) ? info.items : [];

    if (items.length === 0) {
        return {
            status: "skipped",
            description: "La compra no trae ítems para registrar."
        };
    }

    const sentence = `
        INSERT INTO "Inventory".services_movement(
            company_id,
            store_id,
            "thirdParty_id",
            service_id,
            units,
            unit_value,
            total,
            description,
            instance_id,
            doc_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id;
    `;
    const instanceId = utilsController.normalizeOptionalId(info.instance_id);
    const results = [];

    for (const item of items) {
        const productId = item.product_id ?? item.service_id ?? item.id;
        const values = [
            info.company_id,
            info.store_id,
            info.thirdParty_id,
            productId,
            item.units,
            item.unit_value,
            item.total,
            item.description,
            instanceId,
            docId
        ];

        const row = options.client
            ? (await options.client.query(sentence, values)).rows[0]
            : await useDataBase(sentence, values, 3);

        results.push({
            status: row?.id !== undefined ? "OK" : "Error",
            id: row?.id,
            product_id: productId
        });
    }

    return {
        status: results.every(item => item.status === "OK") ? "OK" : "Error",
        items: results,
        description: "Ítems de la compra registrados correctamente."
    };
};

utilsController.linkDocumentInstances = async (docId, infoOrInstances, options = {}) => {
    const instances = Array.isArray(infoOrInstances)
        ? utilsController.normalizeProcessInstances({ instances: infoOrInstances })
        : utilsController.normalizeProcessInstances(infoOrInstances ?? {});

    if (docId === undefined || docId === null || instances.length === 0) {
        return {
            status: "skipped",
            description: "No hay instancias de proceso para relacionar."
        };
    }

    if (options.client) {
        const values = [];
        const placeholders = [];
        let counter = 1;

        instances.forEach(instance => {
            values.push(docId, instance.instance_id, instance.step_id);
            placeholders.push(`($${counter++}, $${counter++}, $${counter++})`);
        });

        const sentence = `
            INSERT INTO "Ecosystem".docs_instances (doc_id, instance_id, step_instance)
            VALUES ${placeholders.join(", ")}
            ON CONFLICT (doc_id, instance_id)
            DO UPDATE SET step_instance = EXCLUDED.step_instance;
        `;
        const result = await options.client.query(sentence, values);

        return {
            status: "OK",
            result: [true, result.rowCount],
            description: "Documento relacionado con proceso correctamente."
        };
    }

    const result = await processController.relatedoc_instances(docId, instances);
    return {
        status: result?.[0] ? "OK" : "Error",
        result,
        description: result?.[0]
            ? "Documento relacionado con proceso correctamente."
            : "No se pudo relacionar el documento con el proceso."
    };
};

utilsController.refreshThirdPartyPortfolio = async () => {
    const result = await useDataBase(
        'REFRESH MATERIALIZED VIEW CONCURRENTLY "Ecosystem".mv_thirdparty_account_balances;',
        [],
        2
    );

    return {
        status: result?.[0] ? "OK" : "Error",
        result
    };
};

utilsController.refreshThirdPartyPayables = async () => {
    const result = await useDataBase(
        'REFRESH MATERIALIZED VIEW CONCURRENTLY "Treasury".mv_thirdparty_payable_balances;',
        [],
        2
    );

    return {
        status: result?.[0] ? "OK" : "Error",
        result
    };
};

utilsController.refreshDocumentViews = async () => {
    const results = {};

    results.thirdPartyPortfolio = await utilsController.refreshThirdPartyPortfolio();
    results.thirdPartyPayables = await utilsController.refreshThirdPartyPayables();
    results.shiftPaymentSummaries = await useDataBase(
        'REFRESH MATERIALIZED VIEW CONCURRENTLY "Facturation".mv_shift_payment_summaries;',
        [],
        2
    );

    return {
        status: results.thirdPartyPortfolio.status === "OK"
            && results.thirdPartyPayables.status === "OK"
            && results.shiftPaymentSummaries?.[0]
            ? "OK"
            : "Error",
        results
    };
};

utilsController.updateDocumentPaidAmount = async (docId, amount, options = {}) => {
    const sentence = `
        UPDATE "Ecosystem".documents
        SET paid_amount = paid_amount + $1
        WHERE id = $2;
    `;
    const values = [amount, docId];

    if (options.client) {
        const result = await options.client.query(sentence, values);
        return [true, result.rowCount];
    }

    return await useDataBase(sentence, values, 2);
};

utilsController.isPurchaseDocument = (docType) => (
    ["Purchase Invoice", "Purchase Document", "Equivalent Purchase Document"].includes(docType)
);

utilsController.getDocumentPaidAmount = (info) => {
    if (!isSellInvoice(info.doc_type) && !utilsController.isPurchaseDocument(info.doc_type)) {
        return info.total;
    }

    const paymentDetails = info.transactionDetails ?? [];
    const paid = paymentDetails
        .filter(detail => detail.type === "payment" && detail.for_wallet !== true)
        .reduce((sum, detail) => sum + Number(detail.total || 0), 0);

    // En compras, las retenciones practicadas extinguen parte de la obligación con el
    // proveedor (se giran a la DIAN, no al tercero), por lo que cuentan como "pagado"
    // para efectos del saldo pendiente del documento (pending_value = total - paid_amount).
    if (utilsController.isPurchaseDocument(info.doc_type)) {
        const withheld = paymentDetails
            .filter(detail => detail.type === "withholding")
            .reduce((sum, detail) => sum + Number(detail.total || 0), 0);
        return paid + withheld;
    }

    return paid;
};


// CONTABILITY UTILS --> TRANSACTIONS AND TRANSACTION DETAILS

utilsController.createAccountTransactionHeader = async (info, options = {}) => {
    const sentence = `
            INSERT INTO "Ecosystem".transactions
                (
                    user_id,
                    "thirdParty_id",
                    company_id,
                    store_id,
                    concept_id,
                    doc_date,
                    doc_type,
                    doc_id,
                    "subTotal",
                    total,
                    "costCenter_id",
                    bussines_id
                )
            VALUES
                ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
            RETURNING id;
        `;
    const values = [
        info.user_id,
        info.thirdParty_id,
        info.company_id,
        info.store_id,
        info.concept_id,
        info.doc_date != undefined ? info.doc_date.replace(/\//g, "-") : undefined,
        info.doc_type,
        info.doc_id,
        info.subTotal,
        info.total,
        info.costCenter_id,
        info.bussines_id
    ];

    if (options.client) {
        const result = await options.client.query(sentence, values);
        return result.rows[0];
    }

    return await useDataBase(sentence, values, 3);
};

utilsController.createAccountTransactionDetail = async (info, transactionId, detail, options = {}) => {
    const detailStatus = detail.status ?? (info.status === 'draft' ? 'draft' : 'posted');
    const sentence = `
            INSERT INTO "Ecosystem".transaction_detail(
                company_id,
                transaction_id,
                "thirdParty_id",
                account_id,
                type,
                "subTotal",
                total,
                nature,
                "paymentMethod_id",
                voucher,
                status)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            RETURNING id;
        `;
    const values = [
        info.company_id,
        transactionId,
        info.thirdParty_id,
        detail.account_id,
        detail.type,
        detail.subtotal,
        detail.total,
        detail.nature,
        detail.paymentMethod_id != undefined ? detail.paymentMethod_id : undefined,
        detail.voucher,
        detailStatus
    ];

    if (options.client) {
        const result = await options.client.query(sentence, values);
        return result.rows[0];
    }

    return await useDataBase(sentence, values, 3);
};

utilsController.shouldRegisterCashMovement = (info, detail) => {
    const cashBoxTypes = ["Cash Recipt", "Sell Invoice", "Exit Recipt"];
    // Los documentos de tesorería pueden no pasar por una caja POS.
    if (info.cash_box_optional === true && !detail.shift_id) return false;
    return cashBoxTypes.includes(info.doc_type)
        && detail.type === "payment"
        && detail.for_wallet !== true
        && detail.for_balance !== true
        && info.status !== "draft";
};

utilsController.registerShiftSettlementDetail = async (info, detail, transactionDetailId, options = {}) => {
    const sentence = `
            INSERT INTO "Facturation".shift_settlement_details(
                company_id,
                user_id,
                "cashBox_id",
                "transactionDetail_id",
                shift_id)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id;
        `;
    const values = [
        info.company_id,
        info.user_id,
        detail.cashBox_id,
        transactionDetailId,
        detail.shift_id
    ];

    if (options.client) {
        const result = await options.client.query(sentence, values);
        return result.rows[0];
    }

    return await useDataBase(sentence, values, 3);
};

utilsController.createReceivableFromTransactionDetail = async (info, detail, options = {}) => {
    const sentence = `
            INSERT INTO "Treasury".accounts_receivable(
                company_id,
                "thirdParty_id",
                document_id,
                total,
                paid_amount,
                due_date)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id;
        `;
    const values = [
        info.company_id,
        info.thirdParty_id,
        info.doc_id,
        detail.total,
        0,
        detail.due_date
    ];

    if (options.client) {
        const result = await options.client.query(sentence, values);
        return result.rows[0];
    }

    return await useDataBase(sentence, values, 3);
};

utilsController.createPayableFromTransactionDetail = async (info, detail, options = {}) => {
    const sentence = `
            INSERT INTO "Treasury".accounts_payable(
                company_id,
                "thirdParty_id",
                document_id,
                total,
                paid_amount,
                due_date)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id;
        `;
    const values = [
        info.company_id,
        info.thirdParty_id,
        info.doc_id,
        detail.total,
        0,
        detail.due_date
    ];

    if (options.client) {
        const result = await options.client.query(sentence, values);
        return result.rows[0];
    }

    return await useDataBase(sentence, values, 3);
};

utilsController.createAccountTransactionDetails = async (info, transactionId, options = {}) => {
    const details = info.transactionDetails ?? [];
    const results = [];

    for (const detail of details) {
        const transactionDetail = await utilsController.createAccountTransactionDetail(
            info,
            transactionId,
            detail,
            options
        );

        const result = {
            status: transactionDetail?.id !== undefined ? "OK" : "Error",
            id: transactionDetail?.id,
            type: detail.type
        };

        if (utilsController.shouldRegisterCashMovement(info, detail) && transactionDetail?.id !== undefined) {
            result.cashMovement = await utilsController.registerShiftSettlementDetail(
                info,
                detail,
                transactionDetail.id,
                options
            );
        }

        if (detail.for_wallet === true && transactionDetail?.id !== undefined) {
            if (utilsController.isPurchaseDocument(info.doc_type)) {
                result.payable = await utilsController.createPayableFromTransactionDetail(
                    info,
                    detail,
                    options
                );
            } else {
                result.receivable = await utilsController.createReceivableFromTransactionDetail(
                    info,
                    detail,
                    options
                );
            }
        }

        results.push(result);
    }

    return results;
};

utilsController.accountDocument = async (info, options = {}) => {
    const execute = async (clientOptions) => {
        info = await prepareAdvanceDocument(clientOptions.client, info);
        if (!Array.isArray(info.transactionDetails) || info.transactionDetails.length === 0) {
            return { status: "skipped", description: "El documento no trae detalles contables." };
        }
        const paidAmountResult = await utilsController.updateDocumentPaidAmount(
            info.doc_id,
            utilsController.getDocumentPaidAmount(info),
            clientOptions
        );
        const transaction = await utilsController.createAccountTransactionHeader(info, clientOptions);

        if (transaction?.id === undefined) {
            throw new Error("No se pudo crear el encabezado contable del documento.");
        }

        const details = await utilsController.createAccountTransactionDetails(
            info,
            transaction.id,
            clientOptions
        );

        const advances = await applyCustomerAdvances(clientOptions.client, info, transaction.id, details);

        return {
            status: "OK",
            advances,
            transaction_id: transaction.id,
            paidAmountResult,
            details
        };
    };

    return options.client
        ? await execute(options)
        : await withTransaction(client => execute({ client }));
};

// Conserva el historial de los documentos de cartera de una versión anterior.
        utilsController.cancelPortfolioSettlementDocuments = async ({
            client,
            companyId,
            receiptDocumentId
        }) => {
            return await client.query(`
        UPDATE "Ecosystem".documents
        SET status = 'cancelled'::comercial_state,
            updated_at = CURRENT_TIMESTAMP
        WHERE company_id = $1
          AND document_type::text IN ('Payment', 'Collection')
          AND status::text = 'active'
          AND "specialConfig"->'portfolio_settlement'->>'receipt_document_id' = $2::text
        RETURNING id;
    `, [companyId, String(receiptDocumentId)]);
        };

// Registra el documento de cobro o pago y lo vincula con el documento original.
// La actualización de cartera y la contabilización se mantienen en el flujo existente.
utilsController.registerPortfolioSettlementDocument = async ({
    client,
    info,
    originalDocumentId,
    receiptDocumentId,
    accountId,
    amount,
    documentType
}) => {
    if (!["Payment", "Collection"].includes(documentType)) {
        throw new Error("Tipo de documento de cartera inválido.");
    }

    const document = await utilsController.registerDocument({
        company_id: info.company_id,
        store_id: info.store_id,
        thirdParty_id: info.thirdParty_id,
        created_by: info.user_id ?? info.created_by,
        doc_type: documentType,
        status: "active",
        subTotal: amount,
        total: amount,
        description: documentType === "Collection"
            ? "Cobro de cartera"
            : "Pago de cartera",
        attached: [],
        specialConfig: {
            portfolio_settlement: {
                account_id: String(accountId),
                receipt_document_id: String(receiptDocumentId),
                original_document_id: String(originalDocumentId)
            }
        }
    }, {
        includeProcessFields: false,
        client
    });

    if (!document?.id) {
        throw new Error("No se pudo crear el documento de cartera.");
    }

    await client.query(`
        INSERT INTO "Ecosystem".documents_group(main_doc_id, doc_id)
        VALUES ($1, $2)
        ON CONFLICT (main_doc_id, doc_id) DO NOTHING;
    `, [originalDocumentId, document.id]);

    return document;
};

// PORTFOLIO PAYMENTS AND CONTROL

utilsController.applyPortfolioPayments = async (info, payedBills, creationDocumentId, options = {}) => {
    if (!Array.isArray(payedBills) || payedBills.length === 0) {
        return {
            status: "skipped",
            payments: [],
            description: "El documento no trae pagos de cartera."
        };
    }

    const registerPayments = async (client) => {
        const results = [];

        for (const bill of [...payedBills].sort((a, b) => Number(a.id) - Number(b.id))) {
            const paymentUnits = moneyUnits(bill.paid_value);
            const paymentValue = moneyText(paymentUnits);
            if (paymentUnits > 0n) {
                const accountResult = await client.query(`
                    SELECT
                        id,
                        total,
                        paid_amount,
                        document_id
                    FROM "Treasury".accounts_receivable
                    WHERE id = $1 AND company_id = $2 AND "thirdParty_id" = $3
                    FOR UPDATE;
                `, [bill.id, info.company_id, info.thirdParty_id]);

                const account = accountResult.rows[0];
                if (!account) {
                    throw new Error(`No existe la cuenta por cobrar #${bill.id}.`);
                }

                if (bill.document_id != null && String(bill.document_id) !== String(account.document_id)) {
                    throw new Error("El documento no corresponde a la cuenta por cobrar.");
                }

                const pendingUnits = moneyUnits(account.total) - moneyUnits(account.paid_amount);
                const pendingAmount = moneyText(pendingUnits);
                if (paymentUnits > pendingUnits) {
                    throw new Error(`El pago ${paymentValue} supera el saldo pendiente ${pendingAmount} de cartera #${bill.id}.`);
                }

                await utilsController.registerPortfolioSettlementDocument({
                    client,
                    info,
                    originalDocumentId: account.document_id,
                    receiptDocumentId: creationDocumentId,
                    accountId: bill.id,
                    amount: paymentValue,
                    documentType: "Collection"
                });

                const insertPayment = await client.query(`
                    INSERT INTO "Treasury".portfolio_payments(
                        company_id,
                        store_id,
                        "thirdParty_id",
                        document_id,
                        instance_id,
                        paid_value,
                        "creationDocument_id")
                    VALUES ($1, $2, $3, $4, $5, $6, $7)
                    RETURNING id;
                `, [
                    info.company_id,
                    info.store_id,
                    info.thirdParty_id,
                    bill.document_id ?? account.document_id,
                    bill.instance_id,
                    paymentValue,
                    creationDocumentId
                ]);

                await client.query(`
                    UPDATE "Treasury".accounts_receivable
                    SET paid_amount = paid_amount + $2
                    WHERE id = $1 AND company_id = $3 AND "thirdParty_id" = $4;
                `, [bill.id, paymentValue, info.company_id, info.thirdParty_id]);

                await client.query(`UPDATE "Ecosystem".documents
                    SET paid_amount = paid_amount + $1
                    WHERE id = $2 AND company_id = $3 AND "thirdParty_id" = $4`,
                    [paymentValue, account.document_id, info.company_id, info.thirdParty_id]);

                results.push({
                    status: "OK",
                    bill_id: bill.id,
                    payment_id: insertPayment.rows[0]?.id,
                    paid_value: paymentValue
                });
            }
        }

        return results;
    };

    const payments = options.client
        ? await registerPayments(options.client)
        : await withTransaction(registerPayments);

    return {
        status: "OK",
        payments,
        description: "Pagos de cartera aplicados correctamente."
    };
};

// Abonos a proveedores: mismo registro en portfolio_payments, contra accounts_payable.
utilsController.applyPayablePayments = async (info, payedBills, creationDocumentId, { client }) => {
    for (const bill of [...payedBills].sort((a, b) => Number(a.id) - Number(b.id))) {
        const paymentUnits = moneyUnits(bill.paid_value);
        const paymentValue = moneyText(paymentUnits);
        const account = (await client.query(`
            SELECT id, total, paid_amount, document_id
            FROM "Treasury".accounts_payable
            WHERE id = $1 AND company_id = $2 AND "thirdParty_id" = $3
            FOR UPDATE;
        `, [bill.id, info.company_id, info.thirdParty_id])).rows[0];

        if (!account) throw new Error(`No existe la cuenta por pagar #${bill.id}.`);
        if (bill.document_id != null && String(bill.document_id) !== String(account.document_id)) {
            throw new Error("El documento no corresponde a la cuenta por pagar.");
        }

        const pendingUnits = moneyUnits(account.total) - moneyUnits(account.paid_amount);
        if (paymentUnits > pendingUnits) {
            throw new Error(`El pago ${paymentValue} supera el saldo pendiente ${moneyText(pendingUnits)} de la cuenta #${bill.id}.`);
        }

        await utilsController.registerPortfolioSettlementDocument({
            client,
            info,
            originalDocumentId: account.document_id,
            receiptDocumentId: creationDocumentId,
            accountId: bill.id,
            amount: paymentValue,
            documentType: "Payment"
        });

        await client.query(`
            INSERT INTO "Treasury".portfolio_payments(
                company_id, store_id, "thirdParty_id", document_id, instance_id, paid_value, "creationDocument_id")
            VALUES ($1, $2, $3, $4, $5, $6, $7);
        `, [info.company_id, info.store_id, info.thirdParty_id, account.document_id,
        bill.instance_id, paymentValue, creationDocumentId]);

        await client.query(`
            UPDATE "Treasury".accounts_payable
            SET paid_amount = paid_amount + $2, updated_at = CURRENT_TIMESTAMP
            WHERE id = $1 AND company_id = $3 AND "thirdParty_id" = $4;
        `, [bill.id, paymentValue, info.company_id, info.thirdParty_id]);

        await client.query(`UPDATE "Ecosystem".documents
            SET paid_amount = paid_amount + $1
            WHERE id = $2 AND company_id = $3 AND "thirdParty_id" = $4`,
            [paymentValue, account.document_id, info.company_id, info.thirdParty_id]);
    }
};

export default utilsController;
