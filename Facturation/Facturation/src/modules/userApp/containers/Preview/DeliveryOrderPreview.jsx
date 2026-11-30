import { useMemo } from "react";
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
    const candidate =
        specialConfig?.pdfUrl ??
        parseList(documentInfo?.attached).find((file) =>
            /\.pdf(?:$|[?#])/i.test(`${file?.name ?? ""} ${file?.url ?? ""}`)
        )?.url;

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

export function DeliveryOrderPreview({ documentInfo, specialConfig }) {
    const pdfUrl = useMemo(
        () => getPdfUrl(documentInfo, specialConfig),
        [documentInfo, specialConfig]
    );

    const details = [
        ["N.º de orden de entrega", specialConfig?.deliveryNumber || documentInfo?.ownSerial],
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
            <header className="DeliveryOrderPreview__header">
                <div>
                    <h3>Orden de entrega</h3>
                    <p>{documentInfo?.description || "Documento de entrega registrado en SGA."}</p>
                </div>
                {pdfUrl && (
                    <a href={pdfUrl} target="_blank" rel="noreferrer">
                        Abrir PDF
                    </a>
                )}
            </header>

            <dl className="DeliveryOrderPreview__details">
                {details.map(([label, value]) => (
                    <div key={label}>
                        <dt>{label}</dt>
                        <dd>{displayValue(value)}</dd>
                    </div>
                ))}
            </dl>

            {pdfUrl ? (
                <iframe
                    className="DeliveryOrderPreview__pdf"
                    src={pdfUrl}
                    title={`PDF de orden de entrega ${specialConfig?.deliveryNumber || documentInfo?.ownSerial || ""}`}
                />
            ) : (
                <p className="DeliveryOrderPreview__notice">
                    No se encontró el PDF guardado para esta orden. Se muestran los datos del documento disponibles.
                </p>
            )}
        </section>
    );
}

export default DeliveryOrderPreview;
