const fail = (code, message, statusCode = 409) => {
    throw Object.assign(new Error(message), { code, statusCode });
};

const parseSpecialConfig = (value) => {
    if (!value) return {};

    if (typeof value === "object" && !Array.isArray(value)) {
        return value;
    }

    if (typeof value === "string") {
        try {
            const parsed = JSON.parse(value);
            return parsed && typeof parsed === "object" ? parsed : {};
        } catch {
            return {};
        }
    }

    return {};
};

export const documentPolicy = {
    async authorize({ action, client, companyId, document, payload = {} }) {
        if (action !== "edit") return;

        if (document.document_type === "Facturation Order") {
            if (document.status !== "draft") {
                fail(
                    "FACTURATION_ORDER_STATUS_NOT_EDITABLE",
                    "Solo se puede editar una orden de facturación mientras está en borrador."
                );
            }

            if (Number(document.paid_amount) > 0) {
                fail(
                    "FACTURATION_ORDER_ALREADY_INVOICED_OR_PAID",
                    "No se puede editar esta orden porque ya fue facturada o tiene un pago asociado."
                );
            }

            const transactions = await client.query(
                `
                    SELECT id
                    FROM "Ecosystem".transactions
                    WHERE company_id = $1
                      AND doc_id = $2
                    LIMIT 1;
                `,
                [companyId, document.id]
            );

            if (transactions.rows.length > 0) {
                fail(
                    "FACTURATION_ORDER_HAS_TRANSACTIONS",
                    "No se puede editar esta orden porque tiene transacciones contables asociadas."
                );
            }

            const payments = await client.query(
                `
                    SELECT id
                    FROM "Treasury".portfolio_payments
                    WHERE company_id = $1
                      AND (
                            document_id = $2
                            OR "creationDocument_id" = $2
                      )
                    LIMIT 1;
                `,
                [companyId, document.id]
            );

            if (payments.rows.length > 0) {
                fail(
                    "FACTURATION_ORDER_HAS_PAYMENTS",
                    "No se puede editar esta orden porque tiene pagos asociados."
                );
            }

            if (
                payload.items !== undefined ||
                payload.source_doc_ids !== undefined
            ) {
                const specialConfig = parseSpecialConfig(
                    document.special_config
                );
                const sourceMovements = specialConfig.source_movements;

                if (
                    !sourceMovements ||
                    typeof sourceMovements !== "object" ||
                    Array.isArray(sourceMovements)
                ) {
                    fail(
                        "FACTURATION_ORDER_SOURCE_MAP_UNAVAILABLE",
                        "No se pueden modificar los ítems de esta orden porque no tiene guardado el origen de cada movimiento."
                    );
                }
            }

            return;
        }

        if (document.document_type === "Purchase Order") {
            if (document.status !== "draft") {
                fail(
                    "PURCHASE_ORDER_STATUS_NOT_EDITABLE",
                    "Solo se puede editar una orden de compra mientras está en borrador."
                );
            }

            const relatedDocuments = await client.query(
                `
                    SELECT child.id, child.document_type
                    FROM "Ecosystem".documents_group relation
                    JOIN "Ecosystem".documents child
                      ON child.id = relation.doc_id
                     AND child.company_id = $1
                    WHERE relation.main_doc_id = $2
                    LIMIT 1;
                `,
                [companyId, document.id]
            );

            if (relatedDocuments.rows.length > 0) {
                fail(
                    "PURCHASE_ORDER_HAS_RELATED_DOCUMENTS",
                    "No se puede editar esta orden porque ya tiene documentos asociados."
                );
            }

            const transactions = await client.query(
                `
                    SELECT id
                    FROM "Ecosystem".transactions
                    WHERE company_id = $1
                      AND doc_id = $2
                    LIMIT 1;
                `,
                [companyId, document.id]
            );

            if (transactions.rows.length > 0) {
                fail(
                    "PURCHASE_ORDER_HAS_TRANSACTIONS",
                    "No se puede editar esta orden porque tiene transacciones contables asociadas."
                );
            }

            const payments = await client.query(
                `
                    SELECT id
                    FROM "Treasury".portfolio_payments
                    WHERE company_id = $1
                      AND (
                            document_id = $2
                            OR "creationDocument_id" = $2
                      )
                    LIMIT 1;
                `,
                [companyId, document.id]
            );

            if (payments.rows.length > 0) {
                fail(
                    "PURCHASE_ORDER_HAS_PAYMENTS",
                    "No se puede editar esta orden porque tiene pagos asociados."
                );
            }

            return;
        }

        if (document.document_type !== "Client Order") {
            fail(
                "DOCUMENT_TYPE_NOT_EDITABLE",
                "La edición todavía no está habilitada para este tipo de documento.",
                422
            );
        }

        if (document.status !== "active") {
            fail(
                "DOCUMENT_STATUS_NOT_EDITABLE",
                "Solo se pueden editar órdenes de cliente activas."
            );
        }

        const processResult = await client.query(
            `
                SELECT
                    process.id,
                    process.status,
                    process.step_id,
                    relation.step_instance
                FROM "Ecosystem".docs_instances relation
                JOIN "Process".process_instance process
                  ON process.id = relation.instance_id
                 AND process.company_id = $1
                WHERE relation.doc_id = $2
                  AND (
                    process.status::text <> 'active'
                    OR process.step_id IS DISTINCT FROM relation.step_instance
                  )
                LIMIT 1;
            `,
            [companyId, document.id]
        );

        if (processResult.rows.length > 0) {
            fail(
                "CLIENT_ORDER_PROCESS_ADVANCED",
                "No se puede editar esta orden porque su proceso ya avanzó de etapa."
            );
        }

        if (payload.items !== undefined) {
            const relatedDocuments = await client.query(
                `
                    SELECT child.id, child.document_type
                    FROM "Ecosystem".documents_group relation
                    JOIN "Ecosystem".documents child
                      ON child.id = relation.doc_id
                     AND child.company_id = $1
                    WHERE relation.main_doc_id = $2
                    LIMIT 1;
                `,
                [companyId, document.id]
            );

            if (relatedDocuments.rows.length > 0) {
                fail(
                    "CLIENT_ORDER_HAS_RELATED_DOCUMENTS",
                    "No se pueden cambiar los productos porque la orden ya tiene documentos asociados."
                );
            }

            const transactions = await client.query(
                `
                    SELECT id
                    FROM "Ecosystem".transactions
                    WHERE company_id = $1
                      AND doc_id = $2
                    LIMIT 1;
                `,
                [companyId, document.id]
            );

            if (transactions.rows.length > 0) {
                fail(
                    "CLIENT_ORDER_HAS_TRANSACTIONS",
                    "No se pueden cambiar los productos porque la orden tiene transacciones asociadas."
                );
            }
        }
    },
};