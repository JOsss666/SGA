import { useEffect, useMemo, useRef, useState } from "react";
import jsPDF from "jspdf";
import { useAppInfo } from "../../../../Facturation/Facturation/src/context/context";
import { FormInput } from "../../../../Facturation/Facturation/src/modules/userApp/components/FormInput";
import { FileInput } from "../../../../Facturation/Facturation/src/modules/userApp/components/FileInput";
import { CheckSquare } from "../../../../Facturation/Facturation/src/modules/userApp/components/CheckSquare";
import { SwitchOption } from "../../../../Facturation/Facturation/src/modules/userApp/components/SwitchOption";
import { FormButton } from "../../../../Facturation/Facturation/src/modules/userApp/components/FormButton";
import { postInfo, uploadFiles } from "../../../../Facturation/Facturation/src/utils/functions";
import { usePresetViews } from "../../../../Facturation/Facturation/src/modules/userApp/components/usePresetViews";
import { buildDeliveryRows, getComponentDeliveries, getProductQuantity } from "../services/deliveryPresetRows.mjs";
import "./FormDeliveryOrder.css";

const getToday = () => {
    const date = new Date();

    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
    ].join("-");
};

const createInitialForm = () => ({
    issueDate: getToday(),
    deliveryDate: getToday(),
    deliveryTime: "",
    deliveryAddress: "",
    carrier: "",
    plate: "",
    phone: "",
    packages: "",
    approximateWeight: "",
    departureTime: "",
    deliveryType: "Total",
    goodCondition: false,
    correctIdentification: false,
    countVerified: false,
    hasNovelties: false,
    evidenceAttached: false,
    notes: "",
    delivererName: "",
    delivererId: "",
    authorizationName: "",
    authorizationId: "",
    receiverName: "",
    receiverId: "",
});

const requiredStage = "Terminando";

const isFinishedStage = (stage) =>
    String(stage ?? "").trim().toLowerCase() === requiredStage.toLowerCase();

const formatDate = (value) => {
    if (!value) return "—";

    const [year, month, day] = String(value).split("-");

    return year && month && day ? `${day}/${month}/${year}` : value;
};

const getProductName = (product) =>
    product?.name ??
    product?.description ??
    `Producto #${product?.id ?? "—"}`;

// El logo es opcional: si no se puede obtener, el PDF sale sin él.
const loadCompanyLogo = async (companyId) => {
    try {
        const response = await postInfo("/nexo360/getCompanyLogo", { company_id: companyId });
        return response?.data ?? null;
    } catch (logoError) {
        console.error("No fue posible cargar el logo de la compañía:", logoError);
        return null;
    }
};

function SignatureField({
    title,
    name,
    nameValue,
    idValue,
    onNameChange,
    onIdChange,
    signature,
    onSignatureChange,
}) {
    const canvasRef = useRef(null);
    const drawingRef = useRef(false);

    const getPoint = (event) => {
        const canvas = canvasRef.current;
        const rect = canvas.getBoundingClientRect();

        return {
            x: ((event.clientX - rect.left) / rect.width) * canvas.width,
            y: ((event.clientY - rect.top) / rect.height) * canvas.height,
        };
    };

    const startDrawing = (event) => {
        const canvas = canvasRef.current;
        const context = canvas.getContext("2d");
        const point = getPoint(event);

        drawingRef.current = true;
        canvas.setPointerCapture(event.pointerId);
        context.beginPath();
        context.moveTo(point.x, point.y);
    };

    const draw = (event) => {
        if (!drawingRef.current) return;

        const context = canvasRef.current.getContext("2d");
        const point = getPoint(event);

        context.lineWidth = 2;
        context.lineCap = "round";
        context.strokeStyle = "#111827";
        context.lineTo(point.x, point.y);
        context.stroke();

        onSignatureChange(canvasRef.current.toDataURL("image/png"));
    };

    const stopDrawing = () => {
        drawingRef.current = false;
    };

    const clearSignature = () => {
        const canvas = canvasRef.current;

        canvas
            .getContext("2d")
            .clearRect(0, 0, canvas.width, canvas.height);

        onSignatureChange("");
    };

    return (
        <section className="deliverySignature">
            <strong>{title}</strong>

            <canvas
                ref={canvasRef}
                width={900}
                height={220}
                aria-label={title}
                onPointerDown={startDrawing}
                onPointerMove={draw}
                onPointerUp={stopDrawing}
                onPointerCancel={stopDrawing}
            />

            <FormInput
                title={name}
                placeholder="Nombre completo"
                value={nameValue}
                action={onNameChange}
                required={false}
            />

            <FormInput
                title="C.C."
                type="number"
                placeholder="Número de identificación"
                value={idValue}
                action={onIdChange}
                required={false}
            />

            <FormButton
                type="button"
                text="Limpiar firma"
                onClick={clearSignature}
            />

            {signature && <small>Firma capturada</small>}
        </section>
    );
}

export function FormDeliveryOrder({ orders = [], onCancel }) {
    const { appInfo, userInfo } = useAppInfo();

    const [form, setForm] = useState(createInitialForm);
    const [deliveredQuantities, setDeliveredQuantities] = useState({});
    const [delivererSignature, setDelivererSignature] = useState("");
    const [authorizationSignature, setAuthorizationSignature] = useState("");
    const [receiverSignature, setReceiverSignature] = useState("");
    const [attachment, setAttachment] = useState(null);
    const [supportAttachment, setSupportAttachment] = useState(null);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    const parentInstanceIds = useMemo(
        () =>
            [
                ...new Set(
                    orders
                        .map((order) => order.parentInstanceId)
                        .filter((id) => id != null)
                        .map(String)
                ),
            ],
        [orders]
    );

    const ordersWithoutProcess = useMemo(
        () => orders.filter((order) => !order.parentInstanceId),
        [orders]
    );

    const unfinishedOrders = useMemo(
        () => orders.filter((order) => !isFinishedStage(order.processStage)),
        [orders]
    );
    const unfinishedOrdersMessage = unfinishedOrders.length
        ? `Para crear la entrega, todos los procesos deben estar en la etapa "${requiredStage}". Pendientes: ${unfinishedOrders
              .map((order) => `orden #${order.reference ?? order.id} (${order.processStage || "sin etapa"})`)
              .join(", ")}.`
        : "";

    const orderStoreIds = useMemo(
        () => [...new Set(orders.map((order) => String(order.storeId ?? order.store_id ?? "").trim()).filter(Boolean))],
        [orders]
    );
    const hasMissingOrderStore = orders.some((order) => !String(order.storeId ?? order.store_id ?? "").trim());
    const hasMixedOrderStores = orderStoreIds.length > 1;
    const storeId = !hasMissingOrderStore && orderStoreIds.length === 1 ? orderStoreIds[0] : "";

    // Las órdenes de cliente se muestran agrupadas por sus presets registrados.
    // Si la consulta falla, la orden queda por ítems sin interrumpir al usuario.
    const getDocumentId = (order) => order.doc_id ?? order.documentId ?? order.id;
    const { views: presetViews } = usePresetViews({
        companyId: appInfo?.company_id,
        documentIds: orders.map(getDocumentId),
        enabled: Boolean(appInfo?.company_id),
    });
    const isLoadingOrder = (order) => !presetViews[String(getDocumentId(order))];
    const loadingProducts = Boolean(appInfo?.company_id) && orders.some(isLoadingOrder);
    const getRows = (order) =>
        buildDeliveryRows(order.components ?? [], presetViews[String(getDocumentId(order))]);
    const getDeliveries = (order) => {
        const rows = getRows(order);

        return getComponentDeliveries(
            order.components ?? [],
            rows,
            Object.fromEntries(
                rows.map((row) => [row.key, deliveredQuantities[getQuantityKey(order, row)]])
            )
        );
    };

    const updateField = (key, value) => {
        setForm((current) => ({ ...current, [key]: value }));
    };

    const getQuantityKey = (order, row) => `${order.id}-${row.key}`;

    const buildPdf = async () => {
        const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const margin = 8;
        const contentWidth = pageWidth - margin * 2;
        const right = pageWidth - margin;
        const companyName =
            appInfo?.legal_name ||
            appInfo?.trade_name ||
            appInfo?.company_name ||
            "Empresa";
        const companyTaxId =
            appInfo?.indentification_number || appInfo?.nit || appInfo?.identification || appInfo?.document_number || "";
        const companyPhone = appInfo?.phone || appInfo?.company_phone || "";
        const companyAddress = appInfo?.city || appInfo?.address || appInfo?.company_address || "";
        const clients = [
            ...new Map(
                orders.map((order) => [
                    String(order.thirdPartyId ?? order.clientName ?? order.id),
                    {
                        name: order.clientName,
                        taxId: order.clientTaxId ?? order.clientIdentification ?? "",
                        contact: order.clientContact ?? "",
                        phone: order.clientPhone ?? "",
                        address: order.clientAddress ?? "",
                    },
                ])
            ).values(),
        ];

        // El tamaño se reduce solo si la cantidad real de datos lo requiere.
        const productCount = orders.reduce(
            (count, order) => count + getRows(order).length,
            0
        );
        const noteLines = form.notes?.trim()
            ? Math.min(4, Math.ceil(form.notes.trim().length / 92))
            : 1;
        const estimatedHeight =
            229 +
            Math.max(0, clients.length - 1) * 14 +
            Math.max(0, orders.length - 1) * 7 +
            Math.max(0, productCount - 3) * 4.2 +
            Math.max(0, noteLines - 1) * 3.2;
        const scale = Math.min(
            1,
            (pageHeight - margin * 2 - 7) / estimatedHeight
        );
        if (scale < 0.68) {
            throw new Error(
                "La información no cabe legible en una sola página. Reduzca la cantidad de órdenes, productos o el texto de observaciones."
            );
        }

        const mm = (value) => value * scale;
        const font = (size, color = [35, 42, 52], bold = false) => {
            pdf.setFont("helvetica", bold ? "bold" : "normal");
            pdf.setFontSize(size * scale);
            pdf.setTextColor(...color);
        };
        const rule = (top, color = [208, 216, 226], width = 0.25) => {
            pdf.setDrawColor(...color);
            pdf.setLineWidth(width * scale);
            pdf.line(margin, top, right, top);
        };
        const wrap = (value, width, maxLines = 2) =>
            pdf
                .splitTextToSize(String(value || "—"), width)
                .slice(0, maxLines);
        const card = (x, top, width, height, label, value) => {
            pdf.setFillColor(250, 251, 253);
            pdf.setDrawColor(211, 218, 227);
            pdf.setLineWidth(0.28 * scale);
            pdf.roundedRect(x, top, width, height, mm(2), mm(2), "FD");
            font(6.15, [83, 96, 114], true);
            pdf.text(String(label).toLocaleUpperCase("es"), x + mm(2), top + mm(3.8));
            font(7.4, [30, 38, 50]);
            const lines = wrap(value, width - mm(4), 2);
            pdf.text(lines, x + mm(2), top + mm(7.6), { lineHeightFactor: 1.08 });
        };

        let y = margin;

        // Logo de la compañía arriba a la izquierda, sin deformarlo.
        const logo = await loadCompanyLogo(appInfo?.company_id);
        const logoWidth = mm(34);
        if (logo) {
            const logoScale = Math.min(logoWidth / logo.width, mm(20) / logo.height);
            pdf.addImage(logo.dataUrl, "PNG", margin, y + mm(2), logo.width * logoScale, logo.height * logoScale);
        }

        // Encabezado compacto con los datos legales disponibles en la empresa activa.
        font(11.5, [22, 43, 75], true);
        pdf.text(companyName, pageWidth / 2, y + mm(4.5), { align: "center" });
        font(6.6, [84, 94, 108]);
        const companyMeta = [
            companyTaxId ? `NIT ${companyTaxId}` : "",
            [companyPhone ? `Tel. ${companyPhone}` : "", companyAddress].filter(Boolean).join(" · "),
        ].filter(Boolean);
        companyMeta.forEach((line, index) => {
            pdf.text(
                pdf.splitTextToSize(line, contentWidth - (logoWidth + mm(2)) * 2).slice(0, 1),
                pageWidth / 2,
                y + mm(8.5 + index * 3.3),
                { align: "center" }
            );
        });
        font(15, [22, 43, 75], true);
        pdf.text("ORDEN DE ENTREGA", pageWidth / 2, y + mm(19), { align: "center" });
        font(7.1, [78, 89, 104]);
        pdf.text(
            `Emisión ${formatDate(form.issueDate)}  ·  Entrega ${formatDate(form.deliveryDate)}  ·  ${form.deliveryTime || "Hora pendiente"}`,
            pageWidth / 2,
            y + mm(23),
            { align: "center" }
        );
        const orderReferences = orders
            .map((order) => order.reference ?? order.id)
            .filter((value) => value != null)
            .join(", ");
        font(6.6, [0, 91, 190], true);
        pdf.text(
            `Órdenes de cliente: ${orderReferences || "—"}`,
            pageWidth / 2,
            y + mm(27),
            { align: "center" }
        );
        y += mm(31);
        rule(y, [35, 43, 55], 0.55);
        y += mm(3);

        // Cuatro datos del destinatario, en el mismo orden visual de la referencia.
        clients.forEach((client, index) => {
            if (clients.length > 1) {
                font(6.5, [0, 79, 166], true);
                pdf.text(`DESTINATARIO ${index + 1}`, margin, y + mm(3));
                y += mm(4);
            }
            const gap = mm(2);
            const width = (contentWidth - gap * 3) / 4;
            const height = mm(13.5);
            const contact = [client.contact, client.phone].filter(Boolean).join(" · ");
            card(margin, y, width, height, "Cliente / destinatario", client.name);
            card(margin + width + gap, y, width, height, "NIT / C.C.", client.taxId);
            card(margin + (width + gap) * 2, y, width, height, "Contacto", contact);
            card(margin + (width + gap) * 3, y, width, height, "Dirección cliente", client.address);
            y += height + mm(2.5);
        });

        // Dirección de entrega resaltada en la cabecera de logística.
        pdf.setFillColor(239, 245, 253);
        pdf.setDrawColor(41, 113, 206);
        pdf.setLineWidth(0.5 * scale);
        pdf.roundedRect(margin, y, contentWidth, mm(9), mm(1.8), mm(1.8), "FD");
        font(8.1, [23, 70, 132], true);
        pdf.text(
            `DIRECCIÓN DE ENTREGA: ${form.deliveryAddress || "—"}`,
            margin + mm(3),
            y + mm(5.8),
            { maxWidth: contentWidth - mm(6) }
        );
        y += mm(12);

        // Cada orden de cliente conserva su propio bloque de tabla.
        const columnWidths = [8, 18, 18, 22, 48, 32, 18, 14, 16];
        const columnHeaders = [
            "ÍTEM",
            "ORDEN DE CLIENTE",
            "PROCESO SGA",
            "CÓDIGO TIENDA",
            "DESCRIPCIÓN",
            "TIENDA",
            "CIUDAD",
            "UNIDADES",
            "CANT. ENTREGADA",
        ];
        orders.forEach((order) => {
            font(7.2, [23, 42, 69], true);
            pdf.text(
                `ORDEN DE CLIENTE #${order.reference ?? order.id}   ·   PROCESO SGA ${order.processOwnSerial ?? "—"}`,
                margin,
                y + mm(3.2)
            );
            y += mm(4.8);

            const tableTop = y;
            const headerHeight = mm(6.4);
            pdf.setFillColor(235, 240, 245);
            pdf.rect(margin, tableTop, contentWidth, headerHeight, "F");
            pdf.setDrawColor(202, 210, 219);
            pdf.setLineWidth(0.22 * scale);
            pdf.line(margin, tableTop + headerHeight, right, tableTop + headerHeight);
            font(5.5, [67, 78, 94], true);
            let x = margin;
            columnHeaders.forEach((label, index) => {
                pdf.text(
                    pdf.splitTextToSize(label, columnWidths[index] - mm(1.4)).slice(0, 2),
                    x + mm(0.7),
                    tableTop + mm(2.5),
                    { lineHeightFactor: 1.02 }
                );
                x += columnWidths[index];
            });
            y += headerHeight;

            getRows(order).forEach((row, index) => {
                const { product } = row;
                const key = getQuantityKey(order, row);
                const ordered = getProductQuantity(product);
                const delivered = deliveredQuantities[key] ?? String(ordered);
                font(6.25, [35, 43, 53]);
                const values = [
                    String(index + 1).padStart(2, "0"),
                    String(order.reference ?? order.id),
                    String(order.processOwnSerial ?? "—"),
                    String(order.storeCode || "—"),
                    getProductName(product),
                    String(order.storeName ?? order.store ?? "—"),
                    String(order.city ?? "—"),
                    String(ordered),
                    String(delivered),
                ];
                const wrapped = values.map((value, column) =>
                    wrap(value, columnWidths[column] - mm(1.8), 3)
                );
                const lineCount = Math.max(...wrapped.map((lines) => lines.length));
                const rowHeight = Math.max(mm(6.4), mm(lineCount * 2.35 + 2.2));
                x = margin;
                wrapped.forEach((lines, column) => {
                    pdf.text(lines, x + mm(0.7), y + mm(3.1), {
                        lineHeightFactor: 1.04,
                    });
                    x += columnWidths[column];
                });
                pdf.setDrawColor(207, 213, 221);
                pdf.setLineWidth(0.2 * scale);
                pdf.line(margin, y + rowHeight, right, y + rowHeight);
                y += rowHeight;
            });
            y += mm(2.2);
        });

        // Datos del transporte en tarjetas compactas de cuatro columnas.
        const logistics = [
            ["Transportadora / vehículo", form.carrier],
            ["Placa", form.plate],
            ["Teléfono", form.phone],
            ["Bultos / cajas", form.packages],
            ["Peso aproximado", form.approximateWeight],
            ["Hora de salida", form.departureTime],
        ];
        const logisticsGap = mm(2);
        const logisticsWidth = (contentWidth - logisticsGap * 2) / 3;
        const logisticsHeight = mm(10.5);
        logistics.forEach(([label, value], index) => {
            const row = Math.floor(index / 3);
            const column = index % 3;
            card(
                margin + column * (logisticsWidth + logisticsGap),
                y + row * (logisticsHeight + logisticsGap),
                logisticsWidth,
                logisticsHeight,
                label,
                value
            );
        });
        y += 2 * (logisticsHeight + logisticsGap) + mm(1.5);

        // Estado de la entrega y verificaciones.
        const checks = [
            ["Total", form.deliveryType === "Total"],
            ["Parcial", form.deliveryType === "Parcial"],
            ["Buen estado", form.goodCondition],
            ["Identificación correcta", form.correctIdentification],
            ["Conteo verificado", form.countVerified],
            ["Novedades", form.hasNovelties],
            ["Evidencia", form.evidenceAttached || Boolean(attachment)],
        ];
        pdf.setDrawColor(211, 218, 227);
        pdf.roundedRect(margin, y, contentWidth, mm(7.2), mm(1.4), mm(1.4), "S");
        const checkWidths = [22, 24, 27, 43, 34, 25, 22];
        let checkX = margin + mm(2);
        checks.forEach(([label, checked], index) => {
            pdf.setDrawColor(103, 116, 132);
            pdf.rect(checkX, y + mm(2.15), mm(2.5), mm(2.5), "S");
            if (checked) {
                pdf.setDrawColor(0, 94, 190);
                pdf.setLineWidth(0.45 * scale);
                pdf.line(checkX + mm(0.45), y + mm(3.45), checkX + mm(1), y + mm(4));
                pdf.line(checkX + mm(1), y + mm(4), checkX + mm(2.1), y + mm(2.8));
            }
            font(5.8, [50, 59, 70]);
            pdf.text(label, checkX + mm(3.4), y + mm(4.1));
            checkX += checkWidths[index] * scale;
        });
        y += mm(9);

        const notesHeight = mm(form.notes?.trim() ? 14 : 10);
        card(
            margin,
            y,
            contentWidth,
            notesHeight,
            "Observaciones / novedades",
            form.notes?.trim() || "Sin observaciones"
        );
        y += notesHeight + mm(2);

        font(5.8, [78, 88, 101]);
        const legalText =
            "Con la firma se deja constancia de la verificación y entrega física del material relacionado. La custodia se entiende transferida a partir de la entrega efectiva.";
        const legalLines = pdf.splitTextToSize(legalText, contentWidth).slice(0, 2);
        pdf.text(legalLines, margin, y + mm(2.5), { lineHeightFactor: 1.05 });
        y += mm(legalLines.length > 1 ? 6 : 4.5);

        // Las tres firmas conservan la distribución horizontal del formulario.
        const signatureData = [
            ["ENTREGA 4K 360", delivererSignature, form.delivererName, form.delivererId],
            ["AUTORIZA SALIDA", authorizationSignature, form.authorizationName, form.authorizationId],
            ["RECIBE CLIENTE / TRANSPORTADOR", receiverSignature, form.receiverName, form.receiverId],
        ];
        const signatureGap = mm(2);
        const signatureBoxWidth = (contentWidth - signatureGap * 2) / 3;
        const signatureBoxHeight = mm(27);
        signatureData.forEach(([title, signature, name, identification], index) => {
            const signatureX = margin + index * (signatureBoxWidth + signatureGap);
            pdf.setDrawColor(199, 208, 220);
            pdf.setLineWidth(0.28 * scale);
            pdf.roundedRect(signatureX, y, signatureBoxWidth, signatureBoxHeight, mm(1.4), mm(1.4), "S");
            font(5.8, [34, 43, 56], true);
            pdf.text(
                pdf.splitTextToSize(title, signatureBoxWidth - mm(4)).slice(0, 2),
                signatureX + mm(2),
                y + mm(3.5),
                { lineHeightFactor: 1.02 }
            );
            if (signature) {
                const signatureProperties = pdf.getImageProperties(signature);
                const signatureMaxWidth = signatureBoxWidth - mm(5);
                const signatureMaxHeight = mm(10);
                const signatureScale = Math.min(
                    signatureMaxWidth / signatureProperties.width,
                    signatureMaxHeight / signatureProperties.height
                );
                const signatureImageWidth = signatureProperties.width * signatureScale;
                const signatureImageHeight = signatureProperties.height * signatureScale;
                pdf.addImage(
                    signature,
                    "PNG",
                    signatureX + (signatureBoxWidth - signatureImageWidth) / 2,
                    y + mm(5) + (signatureMaxHeight - signatureImageHeight) / 2,
                    signatureImageWidth,
                    signatureImageHeight,
                    undefined,
                    "FAST"
                );
            }
            pdf.setDrawColor(128, 137, 149);
            pdf.line(signatureX + mm(2), y + mm(16.5), signatureX + signatureBoxWidth - mm(2), y + mm(16.5));
            font(5.2, [48, 57, 69]);
            const nameLines = pdf
                .splitTextToSize(`Nombre: ${name || "—"}`, signatureBoxWidth - mm(4))
                .slice(0, 1);
            const idLines = pdf
                .splitTextToSize(`C.C.: ${identification || "—"}`, signatureBoxWidth - mm(4))
                .slice(0, 1);
            pdf.text(nameLines, signatureX + mm(2), y + mm(20));
            pdf.text(idLines, signatureX + mm(2), y + mm(23.5));
        });
        y += signatureBoxHeight + mm(2);

        if (attachment?.name) {
            font(5.8, [75, 85, 98]);
            const attachmentLabel = attachment.type?.startsWith("image/")
                ? "Evidencia fotográfica adjunta en SGA"
                : "Soporte adjunto en SGA";
            pdf.text(`${attachmentLabel}: ${attachment.name}`, margin, y + mm(2.5), {
                maxWidth: contentWidth,
            });
            y += mm(4);
        }

        if (y > pageHeight - margin - mm(5)) {
            throw new Error(
                "El contenido excede una página vertical. Reduzca órdenes, productos o texto de observaciones."
            );
        }
        font(5.2, [112, 121, 132]);
        pdf.text("Documento registrado desde SGA", pageWidth / 2, pageHeight - mm(3), {
            align: "center",
        });
        return pdf;
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (loadingProducts) return;

        if (!orders.length) {
            setError("Seleccione al menos una orden de cliente.");
            return;
        }

        if (ordersWithoutProcess.length || !parentInstanceIds.length) {
            setError("Una o más órdenes no tienen un proceso SGA asociado.");
            return;
        }

        if (unfinishedOrders.length) {
            setError(unfinishedOrdersMessage);
            return;
        }

        if (hasMixedOrderStores) {
            setError("Las órdenes seleccionadas pertenecen a sedes diferentes. Seleccione órdenes de una misma sede para registrar una sola entrega.");
            return;
        }
        if (hasMissingOrderStore || !storeId) {
            setError("No se pudo obtener la sede asociada a todas las órdenes. Recargue el informe e intente nuevamente.");
            return;
        }

        if (!form.deliveryAddress.trim()) {
            setError("Indique la dirección de entrega.");
            return;
        }

        if (!form.delivererName.trim()) {
            setError("Indique quién realiza la entrega.");
            return;
        }

        if (!form.receiverName.trim()) {
            setError("Indique quién recibe físicamente los productos.");
            return;
        }

        if (!receiverSignature) {
            setError("Falta la firma de quien recibe los productos.");
            return;
        }

        if (!appInfo?.company_id || !userInfo?.user_id) {
            setError("No se pudo identificar la empresa o el usuario activo.");
            return;
        }

        setSaving(true);

        try {
            const pdf = await buildPdf();
            const pdfBlob = pdf.output("blob");
            const fileName = `orden-entrega-${Date.now()}.pdf`;
            const pdfFile = new File([pdfBlob], fileName, {
                type: "application/pdf",
            });

            const pdfUpload = await uploadFiles([pdfFile], {
                company_id: appInfo.company_id,
                user_id: userInfo.user_id,
                store_id: storeId,
                category: "files",
            });

            const uploadedPdf = pdfUpload?.urls?.[0];
            const pdfUrl =
                typeof uploadedPdf === "string"
                    ? uploadedPdf
                    : uploadedPdf?.url;

            if (!pdfUrl) {
                throw new Error("No se pudo guardar el PDF en SGA.");
            }

            const attached = [
                ...(supportAttachment?.url
                    ? [
                          {
                              url: supportAttachment.url,
                              name: supportAttachment.name,
                          },
                      ]
                    : []),
                {
                    url: pdfUrl,
                    name: fileName,
                },
            ];

            const response = await postInfo(
                "/nexo360/registerDeliveryOrder",
                {
                    company_id: appInfo.company_id,
                    user_id: userInfo.user_id,
                    store_id: storeId,
                    attached,
                    values: {
                        ...form,
                        parentInstanceIds,
                        authorizedName: form.delivererName,
                        delivererSignature,
                        authorizationSignature,
                        receiverSignature,
                        attachmentName: attachment?.name ?? null,
                        orders: orders.map((order) => ({
                            clientOrderId:
                                order.doc_id ?? order.documentId ?? order.id,
                            clientOrderNumber: order.reference ?? order.id,
                            parentInstanceId: order.parentInstanceId,
                            thirdPartyId: order.thirdPartyId,
                            thirdPartyName: order.clientName,
                            products: getDeliveries(order).map(
                                ({ component, orderedQuantity, deliveredQuantity }) => ({
                                    productId: component.id,
                                    code:
                                        component.code ??
                                        component.productCode ??
                                        null,
                                    description: getProductName(component),
                                    orderedQuantity,
                                    deliveredQuantity,
                                })
                            ),
                        })),
                    },
                }
            );

            if (response?.status !== "OK") {
                throw new Error(
                    response?.message ??
                        "SGA no confirmó el registro de la entrega."
                );
            }

            pdf.save(fileName);
            onCancel?.();
        } catch (submitError) {
            setError(
                submitError?.message ??
                    "No fue posible registrar la entrega ni descargar el PDF."
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className="FormDeliveryOrder">
            <header className="deliveryOrderHeader">
                <h2>Nueva orden de entrega</h2>
                <p>
                    Complete los datos de despacho y recepción. El PDF se
                    descargará en este dispositivo.
                </p>
            </header>

            <form onSubmit={handleSubmit}>
                {(hasMixedOrderStores || hasMissingOrderStore) && (
                    <p className="deliveryStoreNotice" role="status">
                        {hasMixedOrderStores
                            ? "Las órdenes pertenecen a sedes distintas. Para una sola entrega, seleccione órdenes de la misma sede."
                            : "No se pudo determinar la sede SGA de las órdenes. Recargue el informe antes de continuar."}
                    </p>
                )}
                {unfinishedOrders.length > 0 && (
                    <p className="deliveryStoreNotice" role="alert">
                        {unfinishedOrdersMessage}
                    </p>
                )}
                <section
                    className="deliverySelectedOrders"
                    aria-label="Órdenes de cliente que se entregarán"
                >
                    {orders.map((order) => (
                        <article
                            className="deliverySelectedOrder"
                            key={`${order.id}-${order.parentInstanceId}`}
                        >
                            <header className="deliverySelectedOrderHeader">
                                <strong>
                                    <i className="bi bi-file-earmark-binary"/>
                                    Orden de cliente #{order.reference ?? order.id}
                                </strong>
                                <span>
                                    <i className="fa-solid fa-code-branch"/>
                                    {`${order.processCode}#${order.processOwnSerial} · ${order.processStage || "Sin etapa"}`}
                                </span>
                            </header>

                            <p className="deliverySelectedOrderClient">
                                Cliente: {order.clientName || "—"} ·
                                Tienda: {order.storeName || order.store || "—"} ·
                                Ciudad: {order.city || "—"}
                            </p>

                            <div className="deliveryOrderTableWrap">
                                <table className="deliveryOrderTable">
                                    <thead>
                                        <tr>
                                            <th>Ítem</th>
                                            <th>Orden de cliente</th>
                                            <th>Proceso SGA</th>
                                            <th>Código tienda</th>
                                            <th>Descripción</th>
                                            <th>Tienda</th>
                                            <th>Ciudad</th>
                                            <th>Unidades</th>
                                            <th>Cant. entregada</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {loadingProducts && isLoadingOrder(order) ? (
                                            <tr>
                                                <td colSpan="9" role="status">
                                                    Cargando productos…
                                                </td>
                                            </tr>
                                        ) : (order.components ?? []).length ? (
                                            getRows(order).map(
                                                (row, index) => {
                                                    const { product } = row;
                                                    const key = getQuantityKey(order, row);
                                                    const ordered =
                                                        getProductQuantity(product);

                                                    return (
                                                        <tr
                                                            key={key}
                                                        >
                                                            <td>
                                                                {String(
                                                                    index + 1
                                                                ).padStart(2, "0")}
                                                            </td>
                                                            <td>
                                                                {order.reference ?? order.id}
                                                            </td>
                                                            <td>
                                                                {order.processOwnSerial ??
                                                                    order.processCode ??
                                                                    "—"}
                                                            </td>
                                                            <td>
                                                                {order.storeCode || "—"}
                                                            </td>
                                                            <td>
                                                                {getProductName(product)}
                                                            </td>
                                                            <td>
                                                                {order.storeName ??
                                                                    order.store ??
                                                                    "—"}
                                                            </td>
                                                            <td>
                                                                {order.city ?? "—"}
                                                            </td>
                                                            <td>{ordered}</td>
                                                            <td>
                                                                <FormInput
                                                                    title=""
                                                                    type="number"
                                                                    min="0"
                                                                    step="any"
                                                                    value={
                                                                        deliveredQuantities[
                                                                            key
                                                                        ] ??
                                                                        String(
                                                                            ordered
                                                                        )
                                                                    }
                                                                    action={(value) =>
                                                                        setDeliveredQuantities(
                                                                            (current) => ({
                                                                                ...current,
                                                                                [key]: value,
                                                                            })
                                                                        )
                                                                    }
                                                                    required={false}
                                                                />
                                                            </td>
                                                        </tr>
                                                    );
                                                }
                                            )
                                        ) : (
                                            <tr>
                                                <td colSpan="9">
                                                    El informe no incluyó
                                                    productos para esta orden.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </article>
                    ))}
                </section>

                <div className="deliveryOrderGrid">
<FormInput
                        title="Fecha de emisión del documento"
                        type="date"
                        value={form.issueDate}
                        action={(value) => updateField("issueDate", value)}
                    />
                    <FormInput
                        title="Fecha de entrega"
                        type="date"
                        value={form.deliveryDate}
                        action={(value) => updateField("deliveryDate", value)}
                    />
                    <FormInput
                        title="Hora de entrega"
                        type="time"
                        value={form.deliveryTime}
                        action={(value) => updateField("deliveryTime", value)}
                        required={false}
                    />
                    <FormInput
                        title="Dirección de entrega"
                        placeholder="Dirección y ciudad donde se entregarán los productos"
                        value={form.deliveryAddress}
                        action={(value) => updateField("deliveryAddress", value)}
                    />
                    <FormInput
                        title="Transportadora"
                        placeholder="Nombre de la transportadora"
                        value={form.carrier}
                        action={(value) => updateField("carrier", value)}
                        required={false}
                    />
                    <FormInput
                        title="Placa"
                        placeholder="Placa del vehículo"
                        value={form.plate}
                        action={(value) => updateField("plate", value)}
                        required={false}
                    />
<FormInput
                        title="Teléfono"
                        type="number"
                        min="0"
                        placeholder="Teléfono de contacto"
                        value={form.phone}
                        action={(value) => updateField("phone", value)}
                        required={false}
                    />
                    <FormInput
                        title="No. de Bultos / cajas"
                        type="number"
                        min="0"
                        step="1"
                        placeholder="Cantidad de bultos o cajas"
                        value={form.packages}
                        action={(value) => updateField("packages", value)}
                        required={false}
                    />
                    <FormInput
                        title="Peso aproximado"
                        placeholder="Peso y unidad, por ejemplo 20 kg"
                        value={form.approximateWeight}
                        action={(value) =>
                            updateField("approximateWeight", value)
                        }
                        required={false}
                    />
                    <FormInput
                        title="Hora de salida"
                        type="time"
                        value={form.departureTime}
                        action={(value) =>
                            updateField("departureTime", value)
                        }
                        required={false}
                    />
                </div>

                <fieldset className="deliveryChecks">
                    <legend>Verificación de entrega</legend>
                    <SwitchOption
                        state1="Total"
                        state2="Parcial"
                        value={form.deliveryType === "Parcial"}
                        action={(isPartial) =>
                            updateField(
                                "deliveryType",
                                isPartial ? "Parcial" : "Total"
                            )
                        }
                    />
                    <CheckSquare
                        title="Buen estado"
                        checked={form.goodCondition}
                        action={(value) => updateField("goodCondition", value)}
                    />
                    <CheckSquare
                        title="Identificación correcta"
                        checked={form.correctIdentification}
                        action={(value) =>
                            updateField("correctIdentification", value)
                        }
                    />
                    <CheckSquare
                        title="Conteo verificado"
                        checked={form.countVerified}
                        action={(value) => updateField("countVerified", value)}
                    />
                    <CheckSquare
                        title="Novedades"
                        checked={form.hasNovelties}
                        action={(value) => updateField("hasNovelties", value)}
                    />
                    <CheckSquare
                        title="Evidencia"
                        checked={form.evidenceAttached}
                        action={(value) =>
                            updateField("evidenceAttached", value)
                        }
                    />
                </fieldset>

                <FormInput
                    title="Observaciones / novedades"
                    textArea
                    value={form.notes}
                    placeholder="Describa faltantes, novedades o condiciones de la entrega"
                    action={(value) => updateField("notes", value)}
                    required={false}
                />

                <section className="deliverySignatures">
                    <SignatureField
                        title="ENTREGA 4K 360"
                        name="Nombre / C.C. / cargo"
                        nameValue={form.delivererName}
                        idValue={form.delivererId}
                        onNameChange={(value) =>
                            updateField("delivererName", value)
                        }
                        onIdChange={(value) =>
                            updateField("delivererId", value)
                        }
                        signature={delivererSignature}
                        onSignatureChange={setDelivererSignature}
                    />
                    <SignatureField
                        title="AUTORIZA SALIDA"
                        name="Nombre / C.C. / cargo"
                        nameValue={form.authorizationName}
                        idValue={form.authorizationId}
                        onNameChange={(value) =>
                            updateField("authorizationName", value)
                        }
                        onIdChange={(value) =>
                            updateField("authorizationId", value)
                        }
                        signature={authorizationSignature}
                        onSignatureChange={setAuthorizationSignature}
                    />
                    <SignatureField
                        title="RECIBE CLIENTE / TRANSPORTADOR"
                        name="Nombre / C.C."
                        nameValue={form.receiverName}
                        idValue={form.receiverId}
                        onNameChange={(value) =>
                            updateField("receiverName", value)
                        }
                        onIdChange={(value) =>
                            updateField("receiverId", value)
                        }
                        signature={receiverSignature}
                        onSignatureChange={setReceiverSignature}
                    />
                </section>

                <div
                    className="deliveryAttachmentOptions"
                    role="group"
                    aria-label="Foto o documento de soporte"
                >
                    <FileInput
                        category="files"
                        accept=".pdf,image/*"
                        includeFiles
                        action={(files) => {
                            const selected = files?.[0] ?? null;

                            setAttachment(selected?.file ?? selected);
                            setSupportAttachment(
                                selected?.url
                                    ? {
                                          url: selected.url,
                                          name:
                                              selected.name ??
                                              selected.file?.name,
                                      }
                                    : null
                            );
                        }}
                        placeholder="Seleccionar archivo"
                    />
                </div>

                {error && (
                    <p className="deliveryFormError" role="alert">
                        {error}
                    </p>
                )}

                <footer className="deliveryOrderActions">
                    <FormButton
                        type="button"
                        text="Cancelar"
                        negative
                        onClick={onCancel}
                    />
                    <FormButton
                        type="submit"
                        text={
                            saving
                                ? "Registrando entrega..."
                                : "Registrar y descargar PDF"
                        }
                        disabled={
                            saving ||
                            loadingProducts ||
                            !orders.length ||
                            unfinishedOrders.length > 0 ||
                            !storeId
                        }
                    />
                </footer>
            </form>
        </section>
    );
}

