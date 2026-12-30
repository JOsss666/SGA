import utilsController from "../controllers/utilsController.js";

const cashReceiptService = {};

cashReceiptService.reversePortfolioWithClient = async (
    client,
    { companyId, docId, document }
) => {
    const fail = (message, statusCode = 409) => {
        throw Object.assign(new Error(message), { statusCode });
    };

    const currentConfig =
        document.special_config &&
            typeof document.special_config === "object" &&
            !Array.isArray(document.special_config)
            ? document.special_config
            : {};

    const allocations = Array.isArray(currentConfig.portfolio_allocations)
        ? currentConfig.portfolio_allocations
        : [];

    const oldPayments = await client.query(
        `
            SELECT id, document_id, paid_value
            FROM "Treasury".portfolio_payments
            WHERE company_id = $1
              AND "creationDocument_id" = $2
            ORDER BY id
            FOR UPDATE;
        `,
        [companyId, docId]
    );

    if (oldPayments.rows.length !== allocations.length) {
        fail(
            "No se puede recalcular este recibo porque no se encontró el detalle completo de sus pagos anteriores."
        );
    }

    const allocationsByPaymentId = new Map(
        allocations.map((allocation) => [
            String(allocation.payment_id),
            allocation,
        ])
    );

    for (const payment of oldPayments.rows) {
        const allocation = allocationsByPaymentId.get(String(payment.id));

        if (
            !allocation ||
            !allocation.receivable_id ||
            Math.round(Number(allocation.paid_value) * 100) !==
            Math.round(Number(payment.paid_value) * 100)
        ) {
            fail(
                "No se puede identificar con seguridad una cuenta por cobrar pagada por este recibo."
            );
        }

        const receivableResult = await client.query(
            `
                SELECT id, document_id, paid_amount
                FROM "Treasury".accounts_receivable
                WHERE company_id = $1
                  AND id = $2
                  AND "thirdParty_id" = $3
                FOR UPDATE;
            `,
            [companyId, allocation.receivable_id, document.thirdParty_id]
        );

        const receivable = receivableResult.rows[0];
        const paidValue = Number(payment.paid_value);

        if (
            !receivable ||
            String(receivable.document_id) !== String(payment.document_id) ||
            Number(receivable.paid_amount) < paidValue
        ) {
            fail("No se puede restaurar de forma segura el saldo de cartera.");
        }

        await client.query(
            `
                UPDATE "Treasury".accounts_receivable
                SET paid_amount = paid_amount - $3
                WHERE company_id = $1
                  AND id = $2;
            `,
            [companyId, receivable.id, paidValue]
        );

        await client.query(
            `
                UPDATE "Ecosystem".documents
                SET paid_amount = GREATEST(COALESCE(paid_amount, 0) - $3, 0)
                WHERE company_id = $1
                  AND id = $2;
            `,
            [companyId, receivable.document_id, paidValue]
        );
    }

    const oldSourceDocumentAllocations = Array.isArray(
        currentConfig.source_document_allocations
    )
        ? currentConfig.source_document_allocations
        : [];

    for (const allocation of oldSourceDocumentAllocations) {
        const sourceDocId = allocation?.doc_id;
        const paidValue = Number(allocation?.paid_value);

        if (!sourceDocId || !Number.isFinite(paidValue) || paidValue <= 0) {
            fail("No se puede identificar una asignación anterior del recibo.");
        }

        const sourceDocumentResult = await client.query(
            `
            SELECT id, document_type, "thirdParty_id", paid_amount
            FROM "Ecosystem".documents
            WHERE company_id = $1
              AND id = $2
            FOR UPDATE;
        `,
            [companyId, sourceDocId]
        );

        const sourceDocument = sourceDocumentResult.rows[0];

        if (
            !sourceDocument ||
            sourceDocument.document_type !== "Client Order" ||
            String(sourceDocument.thirdParty_id) !== String(document.thirdParty_id) ||
            Number(sourceDocument.paid_amount ?? 0) < paidValue
        ) {
            fail("No se puede restaurar con seguridad el saldo de una orden de cliente.");
        }

        await client.query(
            `
            UPDATE "Ecosystem".documents
            SET paid_amount = GREATEST(COALESCE(paid_amount, 0) - $3, 0)
            WHERE company_id = $1
              AND id = $2;
        `,
            [companyId, sourceDocId, paidValue]
        );
    }

    const ownReceivable = await client.query(
        `
            SELECT id
            FROM "Treasury".accounts_receivable
            WHERE company_id = $1
              AND document_id = $2
              AND paid_amount > 0
            LIMIT 1
            FOR UPDATE;
        `,
        [companyId, docId]
    );

    if (ownReceivable.rows.length > 0) {
        fail("No se puede editar este recibo porque tiene pagos posteriores asociados.");
    }

    await client.query(
        `
            DELETE FROM "Treasury".portfolio_payments
            WHERE company_id = $1
              AND "creationDocument_id" = $2;
        `,
        [companyId, docId]
    );

    const transactions = await client.query(
        `
            SELECT id, user_id, concept_id, doc_date, "costCenter_id", bussines_id
            FROM "Ecosystem".transactions
            WHERE company_id = $1
              AND doc_id = $2
              AND status::text <> 'cancelled'
            ORDER BY id DESC
            FOR UPDATE;
        `,
        [companyId, docId]
    );

    const transactionIds = transactions.rows.map((row) => String(row.id));

    if (transactionIds.length > 0) {
        const details = await client.query(
            `
                SELECT id
                FROM "Ecosystem".transaction_detail
                WHERE company_id = $1
                  AND transaction_id = ANY($2::bigint[])
                FOR UPDATE;
            `,
            [companyId, transactionIds]
        );

        const detailIds = details.rows.map((row) => String(row.id));

        if (detailIds.length > 0) {
            await client.query(
                `
                    DELETE FROM "Facturation".shift_settlement_details
                    WHERE "transactionDetail_id" = ANY($1::bigint[]);
                `,
                [detailIds]
            );

            await client.query(
                `
                    UPDATE "Ecosystem".transaction_detail
                    SET status = 'cancelled'::transactions_status
                    WHERE company_id = $1
                      AND id = ANY($2::bigint[]);
                `,
                [companyId, detailIds]
            );
        }

        await client.query(
            `
                UPDATE "Ecosystem".transactions
                SET status = 'cancelled'::transactions_status,
                    updated_at = CURRENT_TIMESTAMP
                WHERE company_id = $1
                  AND id = ANY($2::bigint[]);
            `,
            [companyId, transactionIds]
        );
    }

    await client.query(
        `
            DELETE FROM "Treasury".customer_advances
            WHERE company_id = $1
              AND document_id = $2;
        `,
        [companyId, docId]
    );

    await client.query(
        `
            DELETE FROM "Treasury".accounts_receivable
            WHERE company_id = $1
              AND document_id = $2;
        `,
        [companyId, docId]
    );

    return transactions;
};

cashReceiptService.editWithClient = async (
    client,
    { companyId, docId, document, userId, changes = {} }
) => {
    const fail = (message, statusCode = 409) => {
        throw Object.assign(new Error(message), { statusCode });
    };

    if (document.document_type !== "Cash Recipt") {
        fail("El documento indicado no es un recibo de caja.");
    }

    if (!["active", "draft"].includes(document.status)) {
        fail("Solo se pueden editar recibos de caja activos o en borrador.");
    }

    const total = Number(changes.total);

    if (!Number.isFinite(total) || total <= 0) {
        fail("El total del recibo debe ser mayor que cero.", 422);
    }

    if (
        !Array.isArray(changes.transactionDetails) ||
        changes.transactionDetails.length === 0
    ) {
        fail("El recibo debe conservar sus detalles contables.", 422);
    }

    const transactionDetails = changes.transactionDetails;
    const debit = transactionDetails
        .filter((detail) => detail.nature === "DB")
        .reduce((sum, detail) => sum + Number(detail.total || 0), 0);
    const credit = transactionDetails
        .filter((detail) => detail.nature === "CR")
        .reduce((sum, detail) => sum + Number(detail.total || 0), 0);

    if (
        transactionDetails.some(
            (detail) =>
                !detail.account_id ||
                !["DB", "CR"].includes(detail.nature) ||
                !Number.isFinite(Number(detail.total)) ||
                Number(detail.total) < 0
        ) ||
        Math.abs(debit - credit) > 0.01
    ) {
        fail("Los detalles contables del recibo no son válidos o no están balanceados.", 422);
    }

    const transactions = await cashReceiptService.reversePortfolioWithClient(
        client,
        { companyId, docId, document }
    );

    const description =
        changes.description !== undefined
            ? changes.description
            : document.description;
    const attached =
        changes.attached !== undefined ? changes.attached : document.attached;
    const previousTransaction = transactions.rows[0] ?? {};

    await client.query(
        `
            UPDATE "Ecosystem".documents
            SET "subTotal" = $3,
                total = $3,
                paid_amount = 0,
                description = $4,
                attached = $5::jsonb,
                updated_at = CURRENT_TIMESTAMP
            WHERE company_id = $1
              AND id = $2;
        `,
        [
            companyId,
            docId,
            total,
            description ?? "",
            JSON.stringify(attached ?? []),
        ]
    );

    const documentInfo = {
        ...changes,
        company_id: companyId,
        user_id: userId ?? previousTransaction.user_id,
        doc_id: docId,
        doc_type: "Cash Recipt",
        status: document.status,
        store_id: document.store_id,
        thirdParty_id: document.thirdParty_id,
        description: description ?? "",
        attached,
        subTotal: total,
        total,
        concept_id: changes.concept_id ?? previousTransaction.concept_id,
        costCenter_id:
            changes.costCenter_id ?? previousTransaction.costCenter_id,
        bussines_id: changes.bussines_id ?? previousTransaction.bussines_id,
        doc_date: changes.doc_date ?? previousTransaction.doc_date,
        transactionDetails,
        payedBills: Array.isArray(changes.payedBills)
            ? changes.payedBills
            : [],
        instance_id: document.instance_id,
    };

    await utilsController.cancelPortfolioSettlementDocuments({
        client,
        companyId,
        receiptDocumentId: docId
    });

    const portfolioResult = await utilsController.applyPortfolioPayments(
        documentInfo,
        documentInfo.payedBills,
        docId,
        { client }
    );

    const newAllocations = (portfolioResult.payments ?? [])
        .filter((payment) => payment.status === "OK")
        .map((payment) => ({
            payment_id: String(payment.payment_id),
            receivable_id: String(payment.bill_id),
            paid_value: Number(payment.paid_value),
        }));

    if (
        changes.source_document_allocations !== undefined &&
        !Array.isArray(changes.source_document_allocations)
    ) {
        fail("Las asignaciones a documentos deben ser una lista.", 422);
    }

    const newSourceDocumentAllocations = [];

    for (const allocation of changes.source_document_allocations ?? []) {
        const sourceDocId = allocation?.doc_id;
        const paidValue = Number(allocation?.paid_value);

        if (!sourceDocId || !Number.isFinite(paidValue) || paidValue <= 0) {
            fail("Una asignación a documento tiene datos inválidos.", 422);
        }

        const sourceDocumentResult = await client.query(
            `
            SELECT id, document_type, "thirdParty_id", total, paid_amount
            FROM "Ecosystem".documents
            WHERE company_id = $1
              AND id = $2
            FOR UPDATE;
        `,
            [companyId, sourceDocId]
        );

        const sourceDocument = sourceDocumentResult.rows[0];
        const pendingValue =
            Number(sourceDocument?.total ?? 0) -
            Number(sourceDocument?.paid_amount ?? 0);

        if (
            !sourceDocument ||
            sourceDocument.document_type !== "Client Order" ||
            String(sourceDocument.thirdParty_id) !== String(document.thirdParty_id) ||
            paidValue > pendingValue + 0.01
        ) {
            fail(
                `No se puede aplicar ese valor a la orden de cliente #${sourceDocId}.`,
                409
            );
        }

        await client.query(
            `
            UPDATE "Ecosystem".documents
            SET paid_amount = COALESCE(paid_amount, 0) + $3
            WHERE company_id = $1
              AND id = $2;
        `,
            [companyId, sourceDocId, paidValue]
        );

        newSourceDocumentAllocations.push({
            doc_id: String(sourceDocId),
            paid_value: paidValue,
        });
    }

    const accountResult = await utilsController.accountDocument(
        documentInfo,
        { client }
    );

    await client.query(
        `
        UPDATE "Ecosystem".documents
        SET "specialConfig" =
            COALESCE("specialConfig", '{}'::jsonb)
            || jsonb_build_object(
                'portfolio_allocations', $3::jsonb,
                'source_document_allocations', $4::jsonb
            )
        WHERE company_id = $1
          AND id = $2;
    `,
        [
            companyId,
            docId,
            JSON.stringify(newAllocations),
            JSON.stringify(newSourceDocumentAllocations),
        ]
    );

    return {
        status: "OK",
        action: "edit",
        doc_id: String(docId),
        message: "El recibo de caja se actualizó y sus movimientos fueron recalculados.",
        total,
        portfolio: portfolioResult,
        accounting: accountResult,
        ledgerChanged: true,
        portfolioChanged: true,
    };
};

cashReceiptService.register = async (info) => {
    const steps = [];

    const { document, portfolioResult, accountResult, processResult } = await utilsController.withTransaction(async (client) => {
        const document = await utilsController.registerDocument(info, {
            includeProcessFields: false,
            client
        });

        if (document?.replayed) {
            return { document, portfolioResult: { status: 'replayed' }, accountResult: { status: 'replayed' }, processResult: { status: 'replayed' } };
        }

        if (document?.id === undefined) {
            throw new Error("No se pudo crear el recibo de caja.");
        }

        const documentInfo = {
            ...info,
            doc_id: document.id,
            ownSerial: document.ownSerial
        };

        const portfolioResult = await utilsController.applyPortfolioPayments(
            documentInfo,
            documentInfo.payedBills,
            document.id,
            { client }
        );

        const portfolioAllocations = (portfolioResult.payments ?? [])
            .filter((payment) =>
                payment.status === "OK" &&
                payment.bill_id != null &&
                Number(payment.paid_value) > 0
            )
            .map((payment) => ({
                payment_id: String(payment.payment_id),
                receivable_id: String(payment.bill_id),
                paid_value: Number(payment.paid_value),
            }));

        if (
            info.source_document_allocations !== undefined &&
            !Array.isArray(info.source_document_allocations)
        ) {
            throw new Error("Las asignaciones a documentos deben ser una lista.");
        }

        const sourceDocumentAllocations = [];

        for (const allocation of info.source_document_allocations ?? []) {
            const sourceDocId = allocation?.doc_id;
            const paidValue = Number(allocation?.paid_value);

            if (!sourceDocId || !Number.isFinite(paidValue) || paidValue <= 0) {
                throw new Error("Una asignación a documento tiene datos inválidos.");
            }

            const sourceDocumentResult = await client.query(
                `
            SELECT id, document_type, "thirdParty_id", total, paid_amount
            FROM "Ecosystem".documents
            WHERE company_id = $1
              AND id = $2
            FOR UPDATE;
        `,
                [info.company_id, sourceDocId]
            );

            const sourceDocument = sourceDocumentResult.rows[0];
            const pendingValue = Number(sourceDocument?.total ?? 0)
                - Number(sourceDocument?.paid_amount ?? 0);

            if (
                !sourceDocument ||
                sourceDocument.document_type !== "Client Order" ||
                String(sourceDocument.thirdParty_id) !== String(info.thirdParty_id) ||
                paidValue > pendingValue + 0.01
            ) {
                throw new Error(
                    `No se puede aplicar el valor indicado a la orden de cliente #${sourceDocId}.`
                );
            }

            await client.query(
                `
            UPDATE "Ecosystem".documents
            SET paid_amount = COALESCE(paid_amount, 0) + $3
            WHERE company_id = $1
              AND id = $2;
        `,
                [info.company_id, sourceDocId, paidValue]
            );

            sourceDocumentAllocations.push({
                doc_id: String(sourceDocId),
                paid_value: paidValue,
            });
        }

        await client.query(
            `
        UPDATE "Ecosystem".documents
        SET "specialConfig" =
            COALESCE("specialConfig", '{}'::jsonb)
            || jsonb_build_object(
                'portfolio_allocations', $3::jsonb,
                'source_document_allocations', $4::jsonb
            )
        WHERE company_id = $1
          AND id = $2;
    `,
            [
                info.company_id,
                document.id,
                JSON.stringify(portfolioAllocations),
                JSON.stringify(sourceDocumentAllocations),
            ]
        );

        const accountResult = await utilsController.accountDocument(
            documentInfo,
            { client }
        );

        const processResult = await utilsController.linkDocumentInstances(
            document.id,
            documentInfo,
            { client }
        );

        return {
            document,
            portfolioResult,
            accountResult,
            processResult
        };
    });

    steps.push({
        name: "registerDocument",
        status: "OK",
        id: document.id,
        ownSerial: document.ownSerial
    });

    steps.push({
        name: "applyPortfolioPayments",
        ...portfolioResult
    });

    steps.push({
        name: "accountDocument",
        ...accountResult
    });

    steps.push({
        name: "linkDocumentInstances",
        ...processResult
    });

    const refreshViewsResult = await utilsController.refreshDocumentViews();
    steps.push({
        name: "refreshDocumentViews",
        ...refreshViewsResult
    });

    return {
        status: "OK",
        message: `Recibo de caja #${document.ownSerial} creado correctamente.`,
        id: document.id,
        ownSerial: document.ownSerial,
        replayed: document.replayed === true,
        steps
    };
};

cashReceiptService.delete = async (info) => { };

cashReceiptService.suspend = async (info) => { };

export default cashReceiptService;
