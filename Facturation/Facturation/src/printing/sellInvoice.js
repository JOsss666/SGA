import { text, amount, qr, barcode } from './helpers.js';
import { companyPrintLogo } from './documentData.js';

const styles = `
.si-ticket{width:68mm;color:#111;background:#fff;font:13px/1.45 "Segoe UI",Arial,sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.si-ticket *{box-sizing:border-box}
.si-ticket header,.si-ticket .code,.si-ticket footer{text-align:center}
.si-ticket img,.si-ticket svg{display:block;max-width:100%;margin:1mm auto}
.si-ticket .logo{width:100%;height:19mm;object-fit:contain}
.si-ticket h1{font-size:16px;margin:2mm 0}
.si-ticket h2{font-size:14px;margin:1mm 0}
.si-ticket .details,.si-ticket .totals,.si-ticket .payments,.si-ticket .notes,.si-ticket .code,.si-ticket footer{border-top:1px dashed #555;padding:2mm 0}
.si-ticket table{border-collapse:collapse;width:100%;font-size:12px;table-layout:fixed}
.si-ticket th,.si-ticket td{padding:1mm .4mm;text-align:right;vertical-align:top}
.si-ticket th{border-block:1px solid #555}
.si-ticket th:first-child,.si-ticket td:first-child{text-align:left;width:39%}
.si-ticket th:nth-child(2){width:14%}
.si-ticket tr{break-inside:avoid}
.si-ticket .pair{display:flex;justify-content:space-between;gap:1mm;align-items:baseline}
.si-ticket .total{font-size:15px;font-weight:800;border-top:1px solid #555;margin-top:1mm;padding-top:1mm}
.si-ticket .notes,.si-ticket .cufe{white-space:pre-wrap}
.si-ticket .code,.si-ticket footer{break-inside:avoid}
.si-ticket .code img{width:32mm;height:32mm}
.si-ticket .cufe,.si-ticket .disclaimer,.si-ticket footer{font-size:11px}
.si-ticket .bars svg{width:50mm;height:12mm}
.si-ticket footer img{width:17mm;height:17mm;object-fit:contain;filter:grayscale(1)}
`;

// Adaptador de las llamadas existentes de creación y reimpresión.
export function sellInvoiceData(info, company, showBarcode) {
    const doc = info?.docInfo ?? {};
    return {
        company,
        invoice: {
            ...doc,
            instance_id: doc.instance_id?.id ?? doc.instance_id,
            instanceOwnSerial: doc.instanceOwnSerial ?? doc.instance_id?.ownSerial,
            thirdParty_name: info?.thirdPartyInfo?.names ?? doc.thirdParty_name,
            items: info?.attachedItems,
            taxes: info?.taxes,
            baseValue: info?.baseValue,
            paymentMethods: info?.paymentMethods ?? doc.paymentMethod,
            electronInfo: info?.electronInfo
        },
        showBarcode: Boolean(showBarcode)
    };
}

function previewLink(companyKey, type, id) {
    return `https://facturation.sga360.co/preview/${type}/${encodeURIComponent(companyKey)}/${encodeURIComponent(id)}`;
}

function dateLabel(invoice, company) {
    const date = invoice.created_at ? new Date(invoice.created_at) : new Date();
    if (!Number.isFinite(date.getTime())) return '';
    const timeZone = invoice.business_time_zone ?? company.time_zone;
    return new Intl.DateTimeFormat('es-CO', {
        dateStyle: 'medium', timeStyle: 'short', ...(timeZone ? { timeZone } : {})
    }).format(date);
}

export async function sellInvoice({ company, invoice, showBarcode }) {
    if (!company?.company_key || !invoice?.doc_id || !Array.isArray(invoice.items))
        throw new Error('Factura de venta incompleta');
    const { instance_id: processId, electronInfo } = invoice;
    const hasProcess = processId != null && processId !== '';
    const logoSource = companyPrintLogo(company);
    const logo = logoSource
        ? `<img class="logo" src="${text(logoSource)}" alt="Logo de empresa">` : '';
    const rows = invoice.items.map(item => {
        const units = item.units ?? 1;
        const price = item.unit_value ?? (Number(units) ? Number(item.total ?? 0) / Number(units) : 0);
        const total = Number(units) * Number(price);
        return `<tr><td>${text(item.service_name ?? item.name ?? '--')}</td><td>${text(units)}</td>
            <td>${amount(price)}</td><td>${amount(total)}</td></tr>`;
    }).join('');
    const taxes = (invoice.taxes ?? []).map(t =>
        `<div class="pair"><span>${text(t.name)} (${text(t.rate)}%)</span><b>${amount(t.total)}</b></div>`).join('');
    const payments = (invoice.paymentMethods ?? []).map(p =>
        `<div class="pair"><span>${text(p.name)}</span><b>${amount(p.value)}</b></div>`).join('');
    const process = hasProcess ? `<div class="code">${await qr(previewLink(company.company_key, 'Process', processId))}
        <h2>Orden de trabajo #${text(invoice.instanceOwnSerial ?? processId)}</h2>
        <div>Consulta el estado de tu proceso en tiempo real.</div></div>` : '';
    const electronic = electronInfo?.id != null ? `<div class="code">
        ${/^https?:\/\//i.test(electronInfo.url || '') ? await qr(electronInfo.url) : ''}
        ${electronInfo.code ? `<div class="cufe">CUFE: ${text(electronInfo.code)}</div>` : ''}
        <p class="disclaimer">Este comprobante de pago no reemplaza la factura electrónica.
        Consulta la factura con el QR o el CUFE en el portal de la DIAN.</p></div>` : '';
    return `<article class="si-ticket"><style>${styles}</style>
        <header>${logo}<h1>${text(company.legal_name)}</h1>
        <div class="code">${await qr(previewLink(company.company_key, 'Document', invoice.doc_id))}</div>
        <h2>Factura de venta #${text(invoice.ownSerial ?? invoice.doc_id)}</h2></header>
        <div class="details"><div>Concepto: ${text(invoice.concept ?? 'Servicio de impresión digital')}</div>
        <div>Tercero: ${text(invoice.thirdParty_name)}</div>
        <div>${invoice.created_at ? 'Fecha del documento' : 'Fecha de generación'}: ${text(dateLabel(invoice, company))}</div></div>
        <table><thead><tr><th>Ítem</th><th>Und.</th><th>Precio</th><th>Total</th></tr></thead>
        <tbody>${rows}</tbody></table>
        <div class="totals"><div class="pair"><span>Valor venta</span><b>${amount(invoice.total)}</b></div>
        ${invoice.baseValue != null ? `<div class="pair"><span>Base impuestos</span><b>${amount(invoice.baseValue)}</b></div>` : ''}
        ${taxes}<div class="pair total"><span>TOTAL</span><span>${amount(invoice.total)}</span></div></div>
        ${payments ? `<div class="payments">${payments}</div>` : ''}
        ${invoice.description ? `<div class="notes">Nota: ${text(invoice.description)}</div>` : ''}
        ${process}${electronic}
        ${showBarcode && hasProcess ? `<div class="code bars">${barcode('1026n' + processId)}</div>`
            : `<footer><img alt="Sapo SGA" src="https://cdnmain.sga360.co/static/ChatGPT_Image_7_sept_2025_16_39_37_pc79hk.webp">
                <strong>SGA 360°</strong><br>SGA Desarrollos<br>Tel: 321 4221021<br>www.sga360.co</footer>`}
    </article>`;
}
