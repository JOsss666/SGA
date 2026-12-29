import { documentPolicy } from "./documentPolicy.js";
import sellInvoiceService from "./sellInvoiceService.js";
import cashReceiptService from "./cashReceiptService.js";
import { isSellInvoice } from './sellInvoiceTypes.js';
import utilsController from "../controllers/utilsController.js";

function fail(message, statusCode = 400) {
    throw Object.assign(new Error(message), { statusCode });
}

function id(value, field) {
    if (typeof value === "number" && !Number.isSafeInteger(value)) {
        fail(`${field} no es válido.`);
    }

    if (
        !/^[1-9]\d*$/.test(String(value)) ||
        BigInt(value) > 9223372036854775807n
    ) {
        fail(`${field} no es válido.`);
    }

    return String(value);
}

function decimal(value, field) {
    if (
        value === "" ||
        value === null ||
        value === undefined ||
        !Number.isFinite(Number(value)) ||
        Number(value) < 0
    ) {
        fail(`${field} debe ser un número válido mayor o igual a cero.`);
    }

    return Number(value);
}

function parseSpecialConfig(value) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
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
}

const LEDGER_SYNC = {
    activate: { to: "posted", from: ["draft"] },
    cancel: {
        to: "cancelled",
        from: ["draft", "posted", "pendingPayment"],
    },
};

const DOCUMENT_STATUS = {
    activate: "active",
    cancel: "cancelled",
};

const MAX_DESCRIPTION = 2000;
const MAX_ITEMS = 500;

export function createDocumentActionsService({
    policy = documentPolicy,
} = {}) {
    async function lockDocument(client, companyId, docId) {
        const result = await client.query(
            `
                SELECT
                    id,
                    company_id,
                    document_type,
                    status::text AS status,
                    description,
                    attached,
                    created_at,
                    "thirdParty_id",
                    store_id,
                    instance_id,
                    paid_amount,
                    "specialConfig" AS special_config
                FROM "Ecosystem".documents
                WHERE company_id = $1
                  AND id = $2
                FOR UPDATE;
            `,
            [companyId, docId]
        );

        if (!result.rows[0]) {
            fail("El documento no existe en la compañía.", 404);
        }

        return result.rows[0];
    }

    async function assertActor(client, companyId, userId) {
        const result = await client.query(
            `
                SELECT user_id
                FROM "Ecosystem".users
                WHERE company_id = $1
                  AND user_id = $2
                  AND status = 'active';
            `,
            [companyId, userId]
        );

        if (!result.rows[0]) {
            fail(
                "El usuario no pertenece a esta compañía o no está activo.",
                401
            );
        }
    }

    async function syncLedger(client, companyId, docId, { to, from }) {
        const transactions = await client.query(
            `
                UPDATE "Ecosystem".transactions
                SET
                    status = $3::transactions_status,
                    updated_at = CURRENT_TIMESTAMP
                WHERE company_id = $1
                  AND doc_id = $2
                  AND status = ANY($4::transactions_status[])
                RETURNING id;
            `,
            [companyId, docId, to, from]
        );

        const transactionIds = transactions.rows.map((row) =>
            String(row.id)
        );

        if (transactionIds.length > 0) {
            await client.query(
                `
                    UPDATE "Ecosystem".transaction_detail
                    SET status = $3::transactions_status
                    WHERE company_id = $1
                      AND transaction_id = ANY($2::bigint[])
                      AND status = ANY($4::transactions_status[]);
                `,
                [companyId, transactionIds, to, from]
            );
        }

        return transactionIds;
    }

    async function changeStatus(action, client, input) {
    const companyId = id(input?.companyId, "company_id");
    const userId = id(input?.userId, "user_id");
    const docId = id(input?.docId, "doc_id");

    await assertActor(client, companyId, userId);

    const document = await lockDocument(client, companyId, docId);

    await policy.authorize({
        action,
        client,
        companyId,
        userId,
        document,
        payload: input.payload ?? {},
    });

    const target = DOCUMENT_STATUS[action];
    const previousStatus = document.status;
    let reversedTransactionIds = [];
    let portfolioChanged = false;

    if (
        action === "activate" &&
        document.document_type === "Cash Recipt" &&
        previousStatus === "cancelled"
    ) {
        fail(
            "No se puede reactivar este recibo sin reconstruir sus movimientos de cartera.",
            409
        );
    }

    if (
        action === "cancel" &&
        document.document_type === "Cash Recipt" &&
        previousStatus !== "cancelled"
    ) {
        if (!["active", "draft"].includes(previousStatus)) {
            fail("El estado del recibo no permite cancelarlo.", 409);
        }

        // Reutiliza las validaciones de cartera y anticipos del recibo.
        await policy.authorize({
            action: "edit",
            client,
            companyId,
            userId,
            document,
            payload: {},
        });

        const reversed = await cashReceiptService.reversePortfolioWithClient(
            client,
            { companyId, docId, document }
        );

        reversedTransactionIds = reversed.rows.map((row) => String(row.id));

        await utilsController.cancelPortfolioSettlementDocuments({
            client,
            companyId,
            receiptDocumentId: docId,
        });

        portfolioChanged = true;
    }

    if (previousStatus !== target) {
        await client.query(
            `
                UPDATE "Ecosystem".documents
                SET status = $3::comercial_state,
                    updated_at = CURRENT_TIMESTAMP
                WHERE company_id = $1
                  AND id = $2;
            `,
            [companyId, docId, target]
        );
    }

    const transactionIds = await syncLedger(
        client,
        companyId,
        docId,
        LEDGER_SYNC[action]
    );

    const updatedTransactionIds = [
        ...new Set([...reversedTransactionIds, ...transactionIds]),
    ];

    return {
        status: "OK",
        action,
        doc_id: docId,
        document_type: document.document_type,
        previous_status: previousStatus,
        current_status: target,
        changed:
            previousStatus !== target ||
            updatedTransactionIds.length > 0,
        transactions_updated: updatedTransactionIds,
        ledgerChanged: updatedTransactionIds.length > 0,
        portfolioChanged,
    };
}

    async function validateAndNormalizeItems(
        client,
        companyId,
        docId,
        items
    ) {
        if (!Array.isArray(items)) {
            fail("items debe ser una lista de productos.");
        }

        if (items.length === 0) {
            fail("La orden debe tener al menos un producto.");
        }

        if (items.length > MAX_ITEMS) {
            fail(`La orden no puede tener más de ${MAX_ITEMS} productos.`);
        }

        const existingResult = await client.query(
            `
                SELECT
                    id,
                    service_id,
                    units,
                    unit_value,
                    description
                FROM "Inventory".services_movement
                WHERE company_id = $1
                  AND doc_id = $2
                ORDER BY id
                FOR UPDATE;
            `,
            [companyId, docId]
        );

        const existingById = new Map(
            existingResult.rows.map((row) => [String(row.id), row])
        );

        const normalizedItems = items.map((item, index) => {
            const position = index + 1;
            const serviceId = id(
                item?.service_id ?? item?.product_id,
                `Producto ${position}`
            );

            const units = Number(item?.units);

            if (!Number.isInteger(units) || units <= 0) {
                fail(
                    `Las unidades del producto ${position} deben ser mayores a cero.`
                );
            }

            const unitValue = decimal(
                item?.unit_value,
                `El valor unitario del producto ${position}`
            );

            const movementId =
                item?.id === undefined ||
                    item?.id === null ||
                    item?.id === ""
                    ? null
                    : id(item.id, `ID del producto ${position}`);

            if (movementId && !existingById.has(movementId)) {
                fail(
                    `El producto ${position} no pertenece a esta orden.`,
                    422
                );
            }

            if (
                item?.description !== undefined &&
                item.description !== null &&
                typeof item.description !== "string"
            ) {
                fail(
                    `La descripción del producto ${position} debe ser texto.`
                );
            }

            return {
                id: movementId,
                service_id: serviceId,
                units,
                unit_value: unitValue,
                total: units * unitValue,
                description: item?.description ?? "",
            };
        });

        const movementIds = normalizedItems
            .map((item) => item.id)
            .filter(Boolean);

        if (new Set(movementIds).size !== movementIds.length) {
            fail("La lista contiene productos repetidos.");
        }

        const serviceIds = [
            ...new Set(normalizedItems.map((item) => item.service_id)),
        ];

        const servicesResult = await client.query(
            `
                SELECT id
                FROM "Inventory"."products&services"
                WHERE company_id = $1
                  AND id = ANY($2::bigint[]);
            `,
            [companyId, serviceIds]
        );

        if (servicesResult.rows.length !== serviceIds.length) {
            fail("Uno o más productos no existen en esta compañía.", 422);
        }

        return {
            normalizedItems,
            existingById,
        };
    }

    async function saveItems(client, document, companyId, docId, items) {
        const { normalizedItems, existingById } =
            await validateAndNormalizeItems(
                client,
                companyId,
                docId,
                items
            );

        const childrenResult = await client.query(
            `
                SELECT child.id, child.document_type
                FROM "Ecosystem".documents_group relation
                JOIN "Ecosystem".documents child
                  ON child.id = relation.doc_id
                 AND child.company_id = $1
                WHERE relation.main_doc_id = $2
                LIMIT 1;
            `,
            [companyId, docId]
        );

        if (childrenResult.rows.length > 0) {
            fail(
                "Esta orden ya tiene documentos asociados. No se pueden modificar sus productos.",
                409
            );
        }

        const itemsById = new Map(
            normalizedItems
                .filter((item) => item.id)
                .map((item) => [item.id, item])
        );

        for (const item of normalizedItems) {
            const total = item.total.toFixed(6);

            if (item.id) {
                await client.query(
                    `
                        UPDATE "Inventory".services_movement
                        SET
                            service_id = $4,
                            units = $5,
                            unit_value = $6,
                            total = $7,
                            description = $8
                        WHERE company_id = $1
                          AND doc_id = $2
                          AND id = $3;
                    `,
                    [
                        companyId,
                        docId,
                        item.id,
                        item.service_id,
                        item.units,
                        item.unit_value,
                        total,
                        item.description,
                    ]
                );
            } else {
                await client.query(
                    `
                        INSERT INTO "Inventory".services_movement (
                            company_id,
                            store_id,
                            "thirdParty_id",
                            service_id,
                            units,
                            unit_value,
                            total,
                            description,
                            instance_id,
                            doc_id
                        )
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);
                    `,
                    [
                        companyId,
                        document.store_id,
                        document.thirdParty_id,
                        item.service_id,
                        item.units,
                        item.unit_value,
                        total,
                        item.description,
                        document.instance_id,
                        docId,
                    ]
                );
            }
        }

        const removedIds = [...existingById.keys()].filter(
            (movementId) => !itemsById.has(movementId)
        );

        if (removedIds.length > 0) {
            await client.query(
                `
                    DELETE FROM "Inventory".services_movement
                    WHERE company_id = $1
                      AND doc_id = $2
                      AND id = ANY($3::bigint[]);
                `,
                [companyId, docId, removedIds]
            );
        }

        const total = normalizedItems.reduce(
            (sum, item) => sum + item.total,
            0
        );

        await client.query(
            `
                UPDATE "Ecosystem".documents
                SET
                    "subTotal" = $3,
                    total = $3,
                    updated_at = CURRENT_TIMESTAMP
                WHERE company_id = $1
                  AND id = $2;
            `,
            [companyId, docId, total.toFixed(6)]
        );

        return {
            count: normalizedItems.length,
            total: total.toFixed(6),
        };
    }

    async function editFacturationOrder(
        client,
        document,
        companyId,
        docId,
        changes
    ) {
        const allowedKeys = new Set([
            "description",
            "attached",
            "items",
            "source_doc_ids",
        ]);

        const unexpectedKeys = Object.keys(changes).filter(
            (key) => !allowedKeys.has(key)
        );

        if (unexpectedKeys.length > 0) {
            fail(`No se permite modificar este campo: ${unexpectedKeys[0]}.`);
        }

        const fields = [];
        const values = [companyId, docId];
        let itemsResult = null;

        if (changes.description !== undefined) {
            if (
                changes.description !== null &&
                typeof changes.description !== "string"
            ) {
                fail("description debe ser texto.");
            }

            const description = changes.description ?? "";

            if (description.length > MAX_DESCRIPTION) {
                fail(
                    `description admite máximo ${MAX_DESCRIPTION} caracteres.`
                );
            }

            values.push(description);
            fields.push(`description = $${values.length}`);
        }

        if (changes.attached !== undefined) {
            if (!Array.isArray(changes.attached)) {
                fail("attached debe ser un arreglo.");
            }

            values.push(JSON.stringify(changes.attached));
            fields.push(`attached = $${values.length}`);
        }

        const editingItems =
            changes.items !== undefined ||
            changes.source_doc_ids !== undefined;

        if (editingItems) {
            if (!Array.isArray(changes.items) || changes.items.length === 0) {
                fail("La orden debe conservar al menos un ítem.");
            }

            if (!Array.isArray(changes.source_doc_ids)) {
                fail(
                    "source_doc_ids debe indicar las órdenes de cliente que se conservan."
                );
            }

            const specialConfig = parseSpecialConfig(
                document.special_config
            );
            const sourceMap = specialConfig.source_movements;

            if (
                !sourceMap ||
                typeof sourceMap !== "object" ||
                Array.isArray(sourceMap)
            ) {
                fail(
                    "Esta orden no tiene el mapa de origen necesario para editar sus ítems.",
                    409
                );
            }

            const originalSourceIds = Object.keys(sourceMap);
            const keptSourceIds = [
                ...new Set(changes.source_doc_ids.map(String)),
            ];

            if (
                keptSourceIds.length === 0 ||
                keptSourceIds.some(
                    (sourceId) => !originalSourceIds.includes(sourceId)
                )
            ) {
                fail("Las órdenes de cliente seleccionadas no son válidas.");
            }

            if (changes.items.length > MAX_ITEMS) {
                fail(
                    `La orden no puede tener más de ${MAX_ITEMS} productos.`
                );
            }

            const existingMovementsResult = await client.query(
                `
                    SELECT
                        id,
                        service_id,
                        units,
                        unit_value,
                        description
                    FROM "Inventory".services_movement
                    WHERE company_id = $1
                      AND doc_id = $2
                    ORDER BY id
                    FOR UPDATE;
                `,
                [companyId, docId]
            );

            const existingById = new Map(
                existingMovementsResult.rows.map((row) => [
                    String(row.id),
                    row,
                ])
            );

            const originByMovementId = new Map();

            for (const [sourceDocId, entries] of Object.entries(sourceMap)) {
                if (!Array.isArray(entries)) {
                    fail(
                        "El mapa de origen de esta orden no tiene un formato válido.",
                        409
                    );
                }

                for (const entry of entries) {
                    const facturationMovementId = id(
                        entry?.facturation_movement_id,
                        "facturation_movement_id"
                    );

                    const sourceMovementId = id(
                        entry?.source_movement_id,
                        "source_movement_id"
                    );

                    if (originByMovementId.has(facturationMovementId)) {
                        fail(
                            "El mapa de origen contiene movimientos repetidos.",
                            409
                        );
                    }

                    if (!existingById.has(facturationMovementId)) {
                        fail(
                            "El mapa de origen no coincide con los movimientos guardados.",
                            409
                        );
                    }

                    originByMovementId.set(facturationMovementId, {
                        source_doc_id: String(sourceDocId),
                        source_movement_id: sourceMovementId,
                    });
                }
            }

            const normalizedItems = changes.items.map((item, index) => {
                const position = index + 1;
                const movementId = id(item?.id, `ID del ítem ${position}`);
                const sourceDocId = id(
                    item?.source_doc_id,
                    `Orden de origen del ítem ${position}`
                );
                const sourceMovementId = id(
                    item?.source_movement_id,
                    `Movimiento de origen del ítem ${position}`
                );

                const existingMovement = existingById.get(movementId);
                const origin = originByMovementId.get(movementId);

                if (!existingMovement || !origin) {
                    fail(`El ítem ${position} no pertenece a esta orden.`);
                }

                if (
                    !keptSourceIds.includes(sourceDocId) ||
                    origin.source_doc_id !== sourceDocId ||
                    origin.source_movement_id !== sourceMovementId
                ) {
                    fail(
                        `El origen indicado para el ítem ${position} no coincide con la orden.`
                    );
                }

                const units = Number(item?.units);

                if (!Number.isInteger(units) || units <= 0) {
                    fail(
                        `Las unidades del ítem ${position} deben ser mayores a cero.`
                    );
                }

                const unitValue = decimal(
                    item?.unit_value,
                    `El valor unitario del ítem ${position}`
                );

                if (
                    item?.description !== undefined &&
                    item.description !== null &&
                    typeof item.description !== "string"
                ) {
                    fail(
                        `La descripción del ítem ${position} debe ser texto.`
                    );
                }

                // El producto se conserva para proteger su origen y sus presets.
                return {
                    id: movementId,
                    source_doc_id: sourceDocId,
                    source_movement_id: sourceMovementId,
                    service_id: String(existingMovement.service_id),
                    units,
                    unit_value: unitValue,
                    total_cents: Math.round(units * unitValue * 100),
                    description:
                        item.description ??
                        existingMovement.description ??
                        "",
                };
            });

            const receivedIds = normalizedItems.map((item) => item.id);

            if (new Set(receivedIds).size !== receivedIds.length) {
                fail("La solicitud contiene ítems repetidos.");
            }

            const representedSourceIds = [
                ...new Set(
                    normalizedItems.map((item) => item.source_doc_id)
                ),
            ];

            if (
                representedSourceIds.length !== keptSourceIds.length ||
                keptSourceIds.some(
                    (sourceId) => !representedSourceIds.includes(sourceId)
                )
            ) {
                fail(
                    "Cada orden de cliente conservada debe tener al menos un ítem."
                );
            }

            const serviceIds = [
                ...new Set(
                    normalizedItems.map((item) => item.service_id)
                ),
            ];

            const taxResult = await client.query(
                `
                    SELECT ps.id, tax.rate
                    FROM "Inventory"."products&services" ps
                    LEFT JOIN "Ecosystem".taxes tax
                      ON tax.id = ps.tax_id
                    WHERE ps.company_id = $1
                      AND ps.id = ANY($2::bigint[]);
                `,
                [companyId, serviceIds]
            );

            if (taxResult.rows.length !== serviceIds.length) {
                fail("Algún producto de esta orden ya no está disponible.");
            }

            const taxRates = new Map(
                taxResult.rows.map((row) => [
                    String(row.id),
                    Math.max(0, Number(row.rate) || 0),
                ])
            );

            let totalCents = 0;
            let subTotalCents = 0;

            for (const item of normalizedItems) {
                totalCents += item.total_cents;
                subTotalCents += Math.round(
                    item.total_cents /
                    (1 + taxRates.get(item.service_id) / 100)
                );

                await client.query(
                    `
                        UPDATE "Inventory".services_movement
                        SET
                            units = $4,
                            unit_value = $5,
                            total = $6,
                            description = $7
                        WHERE company_id = $1
                          AND doc_id = $2
                          AND id = $3;
                    `,
                    [
                        companyId,
                        docId,
                        item.id,
                        item.units,
                        item.unit_value,
                        (item.total_cents / 100).toFixed(2),
                        item.description,
                    ]
                );
            }

            const keptMovementIds = new Set(receivedIds);
            const removedMovementIds = [...existingById.keys()].filter(
                (movementId) => !keptMovementIds.has(movementId)
            );

            const removedSourceIds = originalSourceIds.filter(
                (sourceId) => !keptSourceIds.includes(sourceId)
            );

            if (removedMovementIds.length > 0) {
                // Quita referencias de presets antes de borrar sus movimientos.
                await client.query(
                    `
                        DELETE FROM "Inventory".preset_movement_lines
                        WHERE service_movement_id = ANY($1::bigint[]);
                    `,
                    [removedMovementIds]
                );

                // Borra los encabezados de preset que quedaron sin componentes.
                await client.query(
                    `
                        DELETE FROM "Inventory".preset_movements preset
                        WHERE preset.company_id = $1
                          AND preset.doc_id = $2
                          AND NOT EXISTS (
                              SELECT 1
                              FROM "Inventory".preset_movement_lines line
                              WHERE line.preset_movement_id = preset.id
                          );
                    `,
                    [companyId, docId]
                );

                await client.query(
                    `
                        DELETE FROM "Inventory".services_movement
                        WHERE company_id = $1
                          AND doc_id = $2
                          AND id = ANY($3::bigint[]);
                    `,
                    [companyId, docId, removedMovementIds]
                );
            }

            if (removedSourceIds.length > 0) {
                // El vínculo guardado es orden de cliente -> orden de facturación.
                await client.query(
                    `
                        DELETE FROM "Ecosystem".documents_group
                        WHERE doc_id = $1
                          AND main_doc_id = ANY($2::bigint[]);
                    `,
                    [docId, removedSourceIds]
                );
            }

            const nextSourceMap = {};

            for (const item of normalizedItems) {
                if (!nextSourceMap[item.source_doc_id]) {
                    nextSourceMap[item.source_doc_id] = [];
                }

                nextSourceMap[item.source_doc_id].push({
                    source_movement_id: item.source_movement_id,
                    facturation_movement_id: item.id,
                });
            }

            specialConfig.source_documents = keptSourceIds;
            specialConfig.source_movements = nextSourceMap;

            itemsResult = {
                count: normalizedItems.length,
                total: (totalCents / 100).toFixed(2),
            };

            values.push(
                (subTotalCents / 100).toFixed(2),
                (totalCents / 100).toFixed(2),
                JSON.stringify(specialConfig)
            );

            fields.push(`"subTotal" = $${values.length - 2}`);
            fields.push(`total = $${values.length - 1}`);
            fields.push(`"specialConfig" = $${values.length}::jsonb`);
        }

        if (fields.length === 0) {
            fail("No hay campos para actualizar.");
        }

        const result = await client.query(
            `
                UPDATE "Ecosystem".documents
                SET ${fields.join(", ")},
                    updated_at = CURRENT_TIMESTAMP
                WHERE company_id = $1
                  AND id = $2
                RETURNING
                    id,
                    description,
                    attached,
                    "subTotal",
                    total,
                    "specialConfig" AS special_config,
                    status::text AS status;
            `,
            values
        );

        return {
            status: "OK",
            action: "edit",
            doc_id: docId,
            document: result.rows[0],
            items_updated: itemsResult?.count ?? 0,
            total: itemsResult?.total ?? result.rows[0]?.total,
            ledgerChanged: false,
        };
    }
    async function editPurchaseOrder(
        client,
        document,
        companyId,
        docId,
        changes
    ) {
        const allowedKeys = new Set([
            "description",
            "attached",
            "expected_date",
            "items",
        ]);

        const unexpectedKey = Object.keys(changes).find(
            (key) => !allowedKeys.has(key)
        );

        if (unexpectedKey) {
            fail(`No se permite modificar este campo: ${unexpectedKey}.`);
        }

        const fields = [];
        const values = [companyId, docId];
        const specialConfig = parseSpecialConfig(document.special_config);
        let itemsResult = null;

        if (changes.description !== undefined) {
            if (
                changes.description !== null &&
                typeof changes.description !== "string"
            ) {
                fail("description debe ser texto.");
            }

            const description = changes.description ?? "";

            if (description.length > MAX_DESCRIPTION) {
                fail(`description admite máximo ${MAX_DESCRIPTION} caracteres.`);
            }

            values.push(description);
            fields.push(`description = $${values.length}`);
        }

        if (changes.attached !== undefined) {
            if (!Array.isArray(changes.attached)) {
                fail("attached debe ser un arreglo.");
            }

            values.push(JSON.stringify(changes.attached));
            fields.push(`attached = $${values.length}`);
        }

        if (changes.expected_date !== undefined) {
            const expectedDate = changes.expected_date || null;

            if (
                expectedDate !== null &&
                !/^\d{4}-\d{2}-\d{2}$/.test(String(expectedDate))
            ) {
                fail("expected_date debe tener el formato YYYY-MM-DD.");
            }

            specialConfig.expected_date = expectedDate;
            values.push(JSON.stringify(specialConfig));
            fields.push(`"specialConfig" = $${values.length}::jsonb`);
        }

        if (changes.items !== undefined) {
            const { normalizedItems, existingById } =
                await validateAndNormalizeItems(
                    client,
                    companyId,
                    docId,
                    changes.items
                );

            const serviceIds = [
                ...new Set(normalizedItems.map((item) => item.service_id)),
            ];

            const taxResult = await client.query(
                `
                SELECT
                    product.id,
                    COALESCE(tax.rate, 0) AS rate
                FROM "Inventory"."products&services" product
                LEFT JOIN "Ecosystem".taxes tax
                  ON tax.id = product.tax_id
                WHERE product.company_id = $1
                  AND product.id = ANY($2::bigint[]);
            `,
                [companyId, serviceIds]
            );

            if (taxResult.rows.length !== serviceIds.length) {
                fail(
                    "No se pudieron consultar los impuestos de los productos.",
                    422
                );
            }

            const taxRates = new Map(
                taxResult.rows.map((row) => [
                    String(row.id),
                    Math.max(0, Number(row.rate) || 0),
                ])
            );

            const keptIds = new Set();

            let totalCents = 0;
            let subTotalCents = 0;

            for (const item of normalizedItems) {
                const lineTotalCents = Math.round(item.total * 100);
                const taxRate = taxRates.get(item.service_id) ?? 0;
                const lineSubTotalCents = Math.round(
                    lineTotalCents / (1 + taxRate / 100)
                );

                totalCents += lineTotalCents;
                subTotalCents += lineSubTotalCents;

                const movementTotal = (lineTotalCents / 100).toFixed(6);

                if (item.id) {
                    keptIds.add(item.id);

                    await client.query(
                        `
                        UPDATE "Inventory".services_movement
                        SET
                            service_id = $4,
                            units = $5,
                            unit_value = $6,
                            total = $7,
                            description = $8
                        WHERE company_id = $1
                          AND doc_id = $2
                          AND id = $3;
                    `,
                        [
                            companyId,
                            docId,
                            item.id,
                            item.service_id,
                            item.units,
                            item.unit_value,
                            movementTotal,
                            item.description,
                        ]
                    );
                } else {
                    await client.query(
                        `
                        INSERT INTO "Inventory".services_movement (
                            company_id,
                            store_id,
                            "thirdParty_id",
                            service_id,
                            units,
                            unit_value,
                            total,
                            description,
                            instance_id,
                            doc_id
                        )
                        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);
                    `,
                        [
                            companyId,
                            document.store_id,
                            document.thirdParty_id,
                            item.service_id,
                            item.units,
                            item.unit_value,
                            movementTotal,
                            item.description,
                            document.instance_id,
                            docId,
                        ]
                    );
                }
            }

            const removedIds = [...existingById.keys()].filter(
                (movementId) => !keptIds.has(movementId)
            );

            if (removedIds.length > 0) {
                await client.query(
                    `
                    DELETE FROM "Inventory".services_movement
                    WHERE company_id = $1
                      AND doc_id = $2
                      AND id = ANY($3::bigint[]);
                `,
                    [companyId, docId, removedIds]
                );
            }

            values.push(
                (subTotalCents / 100).toFixed(2),
                (totalCents / 100).toFixed(2)
            );

            fields.push(`"subTotal" = $${values.length - 1}`);
            fields.push(`total = $${values.length}`);

            itemsResult = {
                count: normalizedItems.length,
                total: (totalCents / 100).toFixed(2),
            };
        }

        if (fields.length === 0) {
            fail("No hay campos para actualizar.");
        }

        const result = await client.query(
            `
            UPDATE "Ecosystem".documents
            SET ${fields.join(", ")},
                updated_at = CURRENT_TIMESTAMP
            WHERE company_id = $1
              AND id = $2
            RETURNING
                id,
                description,
                attached,
                "subTotal",
                total,
                "specialConfig" AS special_config,
                status::text AS status;
        `,
            values
        );

        return {
            status: "OK",
            action: "edit",
            doc_id: docId,
            document: result.rows[0],
            items_updated: itemsResult?.count ?? 0,
            total: itemsResult?.total ?? result.rows[0]?.total,
            ledgerChanged: false,
        };
    }

    async function edit(client, input) {
        const companyId = id(input?.companyId, "company_id");
        const docId = id(input?.docId, "doc_id");
        const changes = input?.changes ?? {};

        if (
            !changes ||
            typeof changes !== "object" ||
            Array.isArray(changes)
        ) {
            fail("changes debe ser un objeto.");
        }

        const document = await lockDocument(client, companyId, docId);

        await policy.authorize({
            action: "edit",
            client,
            companyId,
            document,
            payload: changes,
        });

        if (isSellInvoice(document.document_type)) {
            return sellInvoiceService.editWithClient(client, {
                companyId,
                docId,
                document,
                userId: input?.userId,
                changes,
            });
        }

        if (document.document_type === "Cash Recipt") {
            return cashReceiptService.editWithClient(client, {
                companyId,
                docId,
                document,
                userId: input?.userId,
                changes,
            });
        }

        if (document.document_type === "Facturation Order") {
            return editFacturationOrder(
                client,
                document,
                companyId,
                docId,
                changes
            );
        }

        if (document.document_type === "Purchase Order") {
            return editPurchaseOrder(
                client,
                document,
                companyId,
                docId,
                changes
            );
        }

        if (document.document_type !== "Client Order") {
            fail(
                "Por ahora no se pueden editar este tipo de documento.",
                422
            );
        }

        const legacyOrder = await client.query(
            `
                SELECT 1
                FROM "Ecosystem".process_details
                WHERE company_id = $1
                  AND document_id = $2
                LIMIT 1;
            `,
            [companyId, docId]
        );

        if (legacyOrder.rows.length > 0) {
            fail(
                "Este formato antiguo de orden de cliente todavía no se puede editar desde este formulario.",
                422
            );
        }

        const fields = [];
        const values = [companyId, docId];

        if (changes.description !== undefined) {
            if (
                changes.description !== null &&
                typeof changes.description !== "string"
            ) {
                fail("description debe ser texto.");
            }

            if ((changes.description ?? "").length > MAX_DESCRIPTION) {
                fail(
                    `description admite máximo ${MAX_DESCRIPTION} caracteres.`
                );
            }

            values.push(changes.description ?? "");
            fields.push(`description = $${values.length}`);
        }

        if (changes.attached !== undefined) {
            if (!Array.isArray(changes.attached)) {
                fail("attached debe ser un arreglo.");
            }

            values.push(JSON.stringify(changes.attached));
            fields.push(`attached = $${values.length}`);
        }

        let itemsResult = null;

        if (changes.items !== undefined) {
            itemsResult = await saveItems(
                client,
                document,
                companyId,
                docId,
                changes.items
            );
        }

        if (fields.length === 0 && changes.items === undefined) {
            fail(
                "No hay campos para actualizar. Envía description, attached o items."
            );
        }

        let updatedDocument = document;

        if (fields.length > 0) {
            const result = await client.query(
                `
                    UPDATE "Ecosystem".documents
                    SET ${fields.join(", ")},
                        updated_at = CURRENT_TIMESTAMP
                    WHERE company_id = $1
                      AND id = $2
                    RETURNING
                        id,
                        description,
                        attached,
                        "subTotal",
                        total,
                        status::text AS status;
                `,
                values
            );

            updatedDocument = result.rows[0];
        } else if (itemsResult) {
            const result = await client.query(
                `
                    SELECT
                        id,
                        description,
                        attached,
                        "subTotal",
                        total,
                        status::text AS status
                    FROM "Ecosystem".documents
                    WHERE company_id = $1
                      AND id = $2;
                `,
                [companyId, docId]
            );

            updatedDocument = result.rows[0];
        }

        return {
            status: "OK",
            action: "edit",
            doc_id: docId,
            document: updatedDocument,
            items_updated: itemsResult?.count ?? 0,
            total: itemsResult?.total ?? updatedDocument?.total,
            ledgerChanged: false,
        };
    }

    return {
        activate: (client, input) =>
            changeStatus("activate", client, input),
        cancel: (client, input) =>
            changeStatus("cancel", client, input),
        edit,
    };
}

export const documentActionsService = createDocumentActionsService();