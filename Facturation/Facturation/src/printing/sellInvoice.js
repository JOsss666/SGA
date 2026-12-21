import { text, qr, barcode, ticketDate } from './helpers.js';
import { companyPrintLogo } from './documentData.js';

const frog = 'https://cdnmain.sga360.co/static/ChatGPT_Image_7_sept_2025_16_39_37_pc79hk.webp';
const styles = `
body:has(.si-ticket){box-sizing:border-box;width:72mm;max-width:100%;margin:0 auto;padding:0 2mm}
.si-ticket{width:100%;max-width:68mm;margin:0 auto;color:#111;font:400 13px/1.42 "Segoe UI",Arial,sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.si-ticket *{box-sizing:border-box}
.si-ticket header,.si-ticket .codeImage,.si-ticket footer{text-align:center;break-inside:avoid}
.si-ticket img,.si-ticket svg{display:block;margin:auto;max-width:100%}
.si-ticket .logo{width:100%;height:19mm;object-fit:contain;margin-bottom:2mm}
.si-ticket .placeholder{background:#ddd;border:1px solid #999;line-height:19mm;color:#555}
.si-ticket .pair{display:flex;justify-content:space-between;gap:1mm;align-items:baseline}
.si-ticket .date{margin:2mm 0 1mm}
.si-ticket .title,.si-ticket .notes,.si-ticket .code,.si-ticket footer{border-top:1px dashed #666}
.si-ticket .title{text-align:left;padding:1.4mm 0;border-bottom:1px dashed #666}
.si-ticket .title b{font-size:18px;font-weight:800;line-height:1.2}
.si-ticket .details{margin:2mm 0 3mm}
.si-ticket .thirdParty{border-bottom:1px dashed #666;padding:1.5mm 0}
.si-ticket table{border-collapse:collapse;table-layout:fixed;width:100%;text-align:left;font-size:inherit}
.si-ticket th,.si-ticket td{padding:.45mm .4mm;vertical-align:top;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.si-ticket th{font-size:14px;font-weight:normal;border-bottom:1px solid #555;padding-bottom:1.5mm}
.si-ticket th:first-child,.si-ticket td:first-child{text-align:left;width:17%;overflow:visible}
.si-ticket td:last-child,.si-ticket th:last-child{text-align:right;width:42%;overflow:visible}
.si-ticket tr{break-inside:avoid}
.si-ticket tbody tr:first-child td{padding-top:1.5mm}
.si-ticket tbody tr:last-child td{padding-bottom:1.5mm}
.si-ticket .sum{border-block:1px solid #555;padding:1.5mm 0;font:14px/1.8 "Segoe UI",Arial,sans-serif}
.si-ticket .total{font-size:15px;padding:2mm 0 3mm}
.si-ticket .sum .pair > b,.si-ticket .total > b:last-child{flex:0 0 auto;white-space:nowrap;overflow-wrap:normal;text-align:right}
.si-ticket .sum .pair > span{min-width:0}
.si-ticket .notes{padding:3mm 0 5mm;white-space:pre-wrap;font-size:14px}
.si-ticket .code{padding:2mm 0 5mm;break-inside:avoid}
.si-ticket .codeImage img{width:39mm;height:39mm;image-rendering:pixelated}
.si-ticket .codeImage b{display:block;margin:1.5mm auto .6mm;font-size:14px}
.si-ticket .caption{padding:0 2mm}
.si-ticket .electronicDetails{padding-top:2mm}
.si-ticket .cufe,.si-ticket .disclaimer{margin:2mm 0;white-space:pre-wrap}
.si-ticket .bars svg{height:19mm}
.si-ticket footer{padding:3mm 0 1mm;font-size:12px}
.si-ticket footer img{width:17mm;height:17mm;object-fit:contain;margin:1mm auto;filter:grayscale(1)}
.si-ticket footer b{display:block;font-size:18px}
`;

function invoiceAmount(value) {
    if (value == null || !String(value).trim() || !Number.isFinite(Number(value)))
        throw new Error('Importe de impresión inválido');
    const rounded = Number(Number(value).toFixed(2)) || 0;
    return rounded.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function invoiceConfig(document) {
    const config = document?.specialConfig;
    if (typeof config === 'string') {
        try { return JSON.parse(config) ?? {}; } catch { return {}; }
    }
    return config ?? {};
}

// Los precios del formulario incluyen el impuesto de cada línea.
export function invoiceTotals(items, total, suppliedTaxes) {
    const groups = new Map();
    const taxKey = (id, name, rate) => id != null ? `id:${id}` : `name:${name ?? ''}:${rate}`;
    for (const item of items) {
        const rate = Number(item.tax_rate ?? 0);
        if (!item.tax_id && !item.tax_name && !rate) continue;
        const gross = item.unit_value != null
            ? Number(item.units ?? 1) * Number(item.unit_value) : Number(item.total ?? 0);
        const base = gross / (1 + rate / 100);
        const key = taxKey(item.tax_id, item.tax_name, rate);
        const group = groups.get(key) ?? { id: item.tax_id, name: item.tax_name || 'IVA', rate, base: 0, total: 0 };
        group.base += base;
        group.total += gross - base;
        groups.set(key, group);
    }
    const taxes = suppliedTaxes?.length ? suppliedTaxes.map(tax => {
        const rate = Number(tax.rate ?? 0);
        const group = groups.get(taxKey(tax.id, tax.name, rate));
        return { ...tax, rate, base: tax.base ?? group?.base ?? (rate ? Number(tax.total) / (rate / 100) : 0) };
    }) : [...groups.values()];
    const taxTotal = taxes.reduce((sum, tax) => sum + Number(tax.total), 0);
    return { subtotal: Number(total) - taxTotal, taxes };
}

// Adaptador de las llamadas existentes de creación y reimpresión.
export function sellInvoiceData(info, company, showBarcode) {
    const doc = info?.docInfo ?? {};
    const config = invoiceConfig(doc);
    return {
        company,
        invoice: {
            ...doc,
            instance_id: doc.instance_id?.id ?? doc.instance_id,
            instanceOwnSerial: doc.instanceOwnSerial ?? doc.instance_id?.ownSerial,
            thirdParty_name: info?.thirdPartyInfo?.names ?? info?.thirdPartyInfo?.thirdParty_name ?? doc.thirdParty_name,
            customerDescription: doc.customerDescription ?? config.invoice_customer_description ?? doc.e_invoiceDescription,
            items: info?.attachedItems,
            taxes: info?.taxes,
            paymentMethods: info?.paymentMethods ?? doc.paymentMethod,
            electronInfo: info?.electronInfo
        },
        showBarcode: Boolean(showBarcode)
    };
}

function previewLink(companyKey, type, id) {
    return `https://facturation.sga360.co/preview/${type}/${encodeURIComponent(companyKey)}/${encodeURIComponent(id)}`;
}

async function electronicQR(info) {
    const image = info.qr_image || (/^data:image\//i.test(info.qr || '') ? info.qr : '');
    if (typeof image === 'string') {
        const encoded = image.replace(/^data:image\/(png|jpeg);base64,/i, '');
        if (/^[a-z0-9+/]+={0,2}$/i.test(encoded) && encoded.length >= 16) {
            const mime = /^data:image\/jpeg;/i.test(image) ? 'jpeg' : 'png';
            return `<img alt="QR de factura electrónica" src="data:image/${mime};base64,${encoded}">`;
        }
    }
    const payload = (!/^data:/i.test(info.qr || '') && info.qr)
        || (/^https?:\/\//i.test(info.url || '') ? info.url : '');
    return typeof payload === 'string' && payload ? qr(payload) : '';
}

export async function sellInvoice({ company, invoice, showBarcode, placeholder = false }) {
    if (!company?.company_key || !invoice?.doc_id || !Array.isArray(invoice.items))
        throw new Error('Factura de venta incompleta');
    const { instance_id: processId, electronInfo } = invoice;
    const hasProcess = processId != null && processId !== '';
    const hasElectronic = Boolean(electronInfo && (electronInfo.id != null || electronInfo.code || electronInfo.url || electronInfo.qr || electronInfo.qr_image));
    const logoSource = companyPrintLogo(company);
    const logo = logoSource ? `<img class="logo" src="${text(logoSource)}" alt="Logo de empresa">`
        : placeholder ? '<div class="logo placeholder">Espacio para logo empresa</div>' : '';
    const rows = invoice.items.map(item => {
        const units = item.units ?? 1;
        const total = item.unit_value != null ? Number(units) * Number(item.unit_value) : item.total;
        const quantity = invoiceAmount(units).replace(/,00$/, '');
        return `<tr><td>${quantity}</td><td>${text(item.service_name ?? item.name ?? '—')}</td><td>${invoiceAmount(total)}</td></tr>`;
    }).join('');
    const { subtotal, taxes } = invoiceTotals(invoice.items, invoice.total, invoice.taxes);
    const sums = taxes.map(tax => `
        <div class="pair"><span>Base ${text(tax.name)} ${text(tax.rate)}%</span><b>${invoiceAmount(tax.base)}</b></div>
        <div class="pair"><span>${text(tax.name)} ${text(tax.rate)}%</span><b>${invoiceAmount(tax.total)}</b></div>`).join('');
    const electronicCode = hasElectronic ? await electronicQR(electronInfo) : '';
    const electronic = hasElectronic ? `<div class="code">
        <div class="codeImage">${electronicCode}
        <b>${text(electronInfo.number ?? invoice.ownSerial ?? invoice.doc_id)}</b></div>
        ${electronInfo.code ? `<div class="cufe"><b>CUFE:</b> ${text(electronInfo.code)}</div>` : ''}
        <div class="disclaimer"><b>Nota:</b> Este documento es una representación gráfica y no reemplaza la factura electrónica de venta. Para poder consultarla revise su correo electrónico${electronicCode ? ' o escanee este código QR' : ''}.</div></div>`
        : `<div class="code"><div class="codeImage">${await qr(previewLink(company.company_key, 'Document', invoice.doc_id))}
        <b>Factura de venta #${text(invoice.ownSerial ?? invoice.doc_id)}</b></div>
        <div class="caption">Escanea este QR para ver la representación digital de este documento.</div></div>`;
    const process = hasProcess ? `<div class="code"><div class="codeImage">
        ${await qr(previewLink(company.company_key, 'Process', processId))}
        <b>${text(invoice.processCode || 'Proceso')} #${text(invoice.instanceOwnSerial ?? processId)}</b></div>
        <div class="caption">Escanea este QR para ver el estado de tu pedido en tiempo real.</div></div>` : '';
    return `<article class="si-ticket"><style>${styles}</style>
        <header>${logo}${text(company.legal_name)}
        ${company.company_mail ? `<div>${text(company.company_mail)}</div>` : ''}
        ${company.phone ? `<div>Tel: ${text(company.phone)}</div>` : ''}</header>
        <div class="pair date">${ticketDate(invoice.created_at, invoice.business_time_zone ?? company.time_zone)}</div>
        <div class="title"><b>FACTURA DE VENTA #${text(invoice.ownSerial ?? invoice.doc_id)}</b></div>
        <div class="details"><div>Concepto: ${text(invoice.concept_name || '—')}</div>
        <div class="thirdParty">Tercero: ${text(invoice.thirdParty_name)}</div></div>
        <table><thead><tr><th><b>Cant</b></th><th><b>Desc</b></th><th><b>Valor</b></th></tr></thead><tbody>${rows}</tbody></table>
        <div class="sum"><div class="pair"><span>SubTotal</span><b>${invoiceAmount(subtotal)}</b></div>${sums}</div>
        <div class="pair total"><b>Total:</b><b>${invoiceAmount(invoice.total)}</b></div>
        ${invoice.customerDescription ? `<div class="notes"><b>Observaciones:</b> ${text(invoice.customerDescription)}</div>` : ''}
        ${electronic}${process}
        ${showBarcode && hasProcess ? `<div class="code bars">${barcode('1026n' + processId)}</div>` : ''}
        <footer>Documento emitido desde<img alt="Sapo SGA" src="${frog}"><b>SGA 360</b>
        ERP y desarrollos de software<br>Tel: +57 321 311 344<br>institutional@sga360.co</footer>
    </article>`;
}
