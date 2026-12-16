import { useEffect, useState } from "react";
import { postInfo } from "../../../../utils/functions";
import "./DeliveryOrderPreview.css";

const parseList = (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value !== "string") return [];

    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const getPdfUrl = (documentInfo, specialConfig) => {
    const attachedPdf = parseList(documentInfo?.attached).find((file) =>
        /\.pdf(?:$|[?#])/i.test(`${file?.name ?? ""} ${file?.url ?? ""}`)
    );

    const candidate = specialConfig?.pdfUrl ?? attachedPdf?.url;

    if (typeof candidate !== "string" || !candidate.trim()) return "";

    try {
        const url = new URL(candidate, window.location.origin);
        return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch {
        return "";
    }
};

const displayValue = (value) =>
    value === null || value === undefined || String(value).trim() === ""
        ? "—"
        : String(value);

export function DeliveryOrderPreview({
    documentInfo,
    specialConfig,
    companyId,
}) {
    const [orders, setOrders] = useState([]);
    const [loadingOrders, setLoadingOrders] = useState(false);
    const [ordersError, setOrdersError] = useState("");

    const pdfUrl = getPdfUrl(documentInfo, specialConfig);

    // La cadena evita repetir la consulta si PreviewDocument vuelve a crear
    // el objeto specialConfig durante un render.
    const parentIdsKey = Array.isArray(specialConfig?.parentInstanceIds)
        ? specialConfig.parentInstanceIds.map(String).join(",")
        : "";

    useEffect(() => {
        if (!companyId || !parentIdsKey) {
            setOrders([]);
            setLoadingOrders(false);
            return;
        }

        let cancelled = false;
        const parentIds = new Set(parentIdsKey.split(","));

        const loadOrders = async () => {
            setLoadingOrders(true);
            setOrdersError("");

            try {
                const response = await postInfo(
                    "/nexo360/getProcessAdministrationReport",
                    { company_id: companyId }
                );

                if (
                    !Array.isArray(response) ||
                    response[0] !== true ||
                    !Array.isArray(response[1])
                ) {
                    throw new Error("No se recibió el informe de procesos.");
                }

                const linkedOrders = response[1].filter((order) =>
                    parentIds.has(String(order.parentInstanceId))
                );

                if (!cancelled) setOrders(linkedOrders);
            } catch {
                if (!cancelled) {
                    setOrdersError(
                        "No se pudieron cargar los productos de las órdenes vinculadas."
                    );
                }
            } finally {
                if (!cancelled) setLoadingOrders(false);
            }
        };

        loadOrders();

        return () => {
            cancelled = true;
        };
    }, [companyId, parentIdsKey]);

    const deliveredOverrides = Object.fromEntries(
        Array.isArray(specialConfig?.deliveryQuantityOverrides)
            ? specialConfig.deliveryQuantityOverrides
            : []
    );

    const details = [
        [
            "N.º de orden de entrega",
            specialConfig?.deliveryNumber || documentInfo?.ownSerial,
        ],
        ["Fecha de emisión", specialConfig?.issueDate],
        ["Fecha de entrega", specialConfig?.deliveryDate],
        ["Hora de entrega", specialConfig?.deliveryTime],
        ["Dirección de entrega", specialConfig?.deliveryAddress],
        ["Transportadora", specialConfig?.carrier],
        ["Placa", specialConfig?.plate],
        ["Teléfono", specialConfig?.phone],
        ["Persona que entrega", specialConfig?.delivererName],
        ["Persona que recibe", specialConfig?.receiverName],
    ];

    return (
        <section className="DeliveryOrderPreview">
            <dl className="DeliveryOrderPreview__details">
                {details.map(([label, value]) => (
                    <div key={label}>
                        <dt>{label}</dt>
                        <dd>{displayValue(value)}</dd>
                    </div>
                ))}
            </dl>

            <section className="DeliveryOrderPreview__orders">
                <h4>Órdenes y productos entregados</h4>

                {loadingOrders && (
                    <p className="DeliveryOrderPreview__notice">
                        Cargando productos…
                    </p>
                )}

                {ordersError && (
                    <p className="DeliveryOrderPreview__notice" role="alert">
                        {ordersError}
                    </p>
                )}

                {!loadingOrders &&
                    !ordersError &&
                    orders.map((order) => (
                        <article
                            className="DeliveryOrderPreview__order"
                            key={order.parentInstanceId}
                        >
                            <div className="DeliveryOrderPreview__orderHeading">
                                <strong>
                                    Orden de cliente #
                                    {displayValue(order.reference)}
                                </strong>
                                <span>
                                    Proceso SGA #
                                    {displayValue(order.processOwnSerial)}
                                </span>
                            </div>

                            <p className="DeliveryOrderPreview__customer">
                                Cliente / tercero:{" "}
                                {displayValue(order.clientName)}
                                {" · "}Tienda:{" "}
                                {displayValue(order.storeName ?? order.store)}
                                {" · "}Ciudad: {displayValue(order.city)}
                            </p>

                            <div className="DeliveryOrderPreview__tableWrap">
                                <table className="DeliveryOrderPreview__table">
                                    <thead>
                                        <tr>
                                            <th>Ítem</th>
                                            <th>Proceso SGA</th>
                                            <th>Código</th>
                                            <th>Descripción</th>
                                            <th>Tienda</th>
                                            <th>Ciudad</th>
                                            <th>Unidades</th>
                                            <th>Cant. entregada</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {(order.components ?? []).map(
                                            (product, index) => (
                                                <tr key={product.id ?? index}>
                                                    <td>
                                                        {String(index + 1).padStart(
                                                            2,
                                                            "0"
                                                        )}
                                                    </td>
                                                    <td>
                                                        {displayValue(
                                                            order.processOwnSerial
                                                        )}
                                                    </td>
                                                    <td>
                                                        {displayValue(
                                                            product.code ??
                                                                product.productCode
                                                        )}
                                                    </td>
                                                    <td>
                                                        {displayValue(
                                                            product.name
                                                        )}
                                                    </td>
                                                    <td>
                                                        {displayValue(
                                                            order.storeName ??
                                                                order.store
                                                        )}
                                                    </td>
                                                    <td>
                                                        {displayValue(order.city)}
                                                    </td>
                                                    <td>
                                                        {displayValue(product.units)}
                                                    </td>
                                                    <td>
                                                        {displayValue(
                                                            deliveredOverrides[
                                                                String(product.id)
                                                            ] ?? product.units
                                                        )}
                                                    </td>
                                                </tr>
                                            )
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </article>
                    ))}

                {!loadingOrders &&
                    !ordersError &&
                    orders.length === 0 && (
                        <p className="DeliveryOrderPreview__notice">
                            No se encontraron órdenes vinculadas a esta entrega.
                        </p>
                    )}
            </section>

            {pdfUrl ? (
                <iframe
                    className="DeliveryOrderPreview__pdf"
                    src={pdfUrl}
                    title={`PDF de orden de entrega ${
                        specialConfig?.deliveryNumber ||
                        documentInfo?.ownSerial ||
                        ""
                    }`}
                />
            ) : (
                <p className="DeliveryOrderPreview__notice">
                    No se encontró el PDF guardado para esta orden.
                </p>
            )}
        </section>
    );
}

export default DeliveryOrderPreview;