import sharp from "sharp";
import { useDataBase } from "../../app.js";
import { getCompanyLogo } from "../../services/companyLogoService.js";
import { createNexoOtpReportHandler } from "./nexoOtpReportController.js";
import { createNexoProcessReportHandler } from "./nexoProcessReportController.js";
import utilsController from "../utilsController.js";
import processController from "../processController.js";
import { createNexo360Service } from "../../services/costumeServices/nexo360service.js";
import { createProcessInstance } from "../../services/processInstanceService.js";

const nexo360Controller = createNexo360Service({
    withTransaction: utilsController.withTransaction,
    advanceProcessInstance: processController.advanceProcessInstance,
    createProcessInstance,
    registerDocument: utilsController.registerDocument,
    registerPurchaseItems: utilsController.registerPurchaseItems,
    linkDocumentInstances: utilsController.linkDocumentInstances,
});

nexo360Controller.getOtpProductionReport =
    createNexoOtpReportHandler({ useDataBase });

nexo360Controller.getProcessAdministrationReport =
    createNexoProcessReportHandler({ useDataBase });

const isValidDatabaseId = (value) =>
    /^[1-9]\d*$/.test(String(value ?? "").trim());

nexo360Controller.getCompanyLogo = async (req, res) => {
    try {
        const logo = await getCompanyLogo(
            { useDataBase, sharp },
            { company_id: req.get?.("X-SGA-Company-Id") ?? req.body?.company_id }
        );
        return res.status(200).json({ status: "OK", data: logo });
    } catch (error) {
        console.error("getCompanyLogo falló:", error);
        return res.status(error.statusCode ?? 500).json({
            status: "ERROR",
            message: "No fue posible consultar el logo de la compañía.",
        });
    }
};

nexo360Controller.registerDeliveryOrder = async (req, res) => {
    try {
        const body = req.body ?? {};
        const companyId = String(
            req.get?.("X-SGA-Company-Id") ?? body.company_id ?? ""
        ).trim();
        const userId = String(body.user_id ?? "").trim();
        const storeId = String(body.store_id ?? "").trim();

        const submittedValues =
            body.values && typeof body.values === "object"
                ? body.values
                : {};

        if (!isValidDatabaseId(companyId)) {
            return res.status(400).json({
                status: "ERROR",
                message: "Se requiere una empresa válida.",
            });
        }

        if (!isValidDatabaseId(userId)) {
            return res.status(400).json({
                status: "ERROR",
                message: "Se requiere un usuario válido.",
            });
        }

        if (!isValidDatabaseId(storeId)) {
            return res.status(400).json({
                status: "ERROR",
                message: "Seleccione una sede de despacho válida.",
            });
        }

        const deliveryNumber = String(
            submittedValues.deliveryNumber ?? ""
        ).trim();

        const values = {
            ...submittedValues,
            deliveryNumber,
            authorizedName:
                submittedValues.authorizedName ??
                submittedValues.delivererName,
        };

        const attachedFiles = Array.isArray(body.attached) ? body.attached : [];

        const deliveryPdf = [...attachedFiles]
            .reverse()
            .find((file) =>
                /\.pdf(?:$|[?#])/i.test(
                    `${file?.name ?? ""} ${file?.url ?? ""}`
                )
            );

        const deliveryQuantityOverrides = (
            Array.isArray(values.orders) ? values.orders : []
        )
            .flatMap((order) =>
                Array.isArray(order.products) ? order.products : []
            )
            .filter((product) => {
                if (product.productId == null) return false;

                const orderedQuantity = Number(
                    product.orderedQuantity ?? 0
                );
                const deliveredQuantity = Number(
                    product.deliveredQuantity ?? orderedQuantity
                );

                return deliveredQuantity !== orderedQuantity;
            })
            .map((product) => [
                String(product.productId),
                Number(product.deliveredQuantity ?? 0),
            ]);

        const compactSpecialConfig = {
            type: "4KDeliveryOrder",
            deliveryNumber: deliveryNumber || null,
            issueDate: values.issueDate ?? null,
            deliveryDate: values.deliveryDate ?? null,
            deliveryTime: values.deliveryTime ?? null,
            deliveryAddress: values.deliveryAddress ?? null,
            carrier: values.carrier ?? null,
            plate: values.plate ?? null,
            phone: values.phone ?? null,
            delivererName: values.delivererName ?? null,
            receiverName: values.receiverName ?? null,
            packages: values.packages ?? null,
            approximateWeight: values.approximateWeight ?? null,
            departureTime: values.departureTime ?? null,
            deliveryType: values.deliveryType ?? null,
            goodCondition: Boolean(values.goodCondition),
            correctIdentification: Boolean(values.correctIdentification),
            countVerified: Boolean(values.countVerified),
            hasNovelties: Boolean(values.hasNovelties),
            notes: values.notes ?? null,
            parentInstanceIds: Array.isArray(values.parentInstanceIds)
                ? values.parentInstanceIds.map(String)
                : [],
            deliveryQuantityOverrides,
            attachmentName: values.attachmentName ?? null,
            pdfUrl:
                typeof deliveryPdf?.url === "string"
                    ? deliveryPdf.url
                    : null,
            pdfFileName: deliveryPdf?.name ?? null,
        };

        const result = await utilsController.withTransaction(async (client) => {
            const document = await utilsController.registerDocument(
                {
                    company_id: companyId,
                    store_id: storeId,
                    thirdParty_id: null,
                    doc_type: "JSON Parametrization",
                    status: "active",
                    subTotal: 0,
                    total: 0,
                    created_by: userId,
                    description: `Orden de entrega ${
                        deliveryNumber || "4K 360"
                    }`,
                    attached: attachedFiles,
                    specialConfig: compactSpecialConfig,
                },
                { client }
            );

            if (!document?.id) {
                throw new Error(
                    "No se pudo registrar el documento de entrega."
                );
            }

            if (!values.deliveryNumber) {
                values.deliveryNumber = String(
                    document.ownSerial ?? document.id
                );
            }

            const delivery = await nexo360Controller.create4KDeliveryOrder(
                {
                    payload: { values },
                    context: {
                        company_id: companyId,
                        user_id: userId,
                    },
                    doc_id: document.id,
                },
                { client }
            );

            return {
                ...delivery,
                ownSerial: document.ownSerial,
            };
        });

        return res.status(201).json({
            status: "OK",
            data: result,
            message: "Orden de entrega registrada y vinculada a las órdenes.",
        });
    } catch (error) {
        console.error("registerDeliveryOrder falló:", error);

        return res.status(error.statusCode ?? 500).json({
            status: "ERROR",
            message:
                error.statusCode && error.statusCode < 500
                    ? error.message
                    : "No fue posible registrar la orden de entrega.",
        });
    }
};

export default nexo360Controller;