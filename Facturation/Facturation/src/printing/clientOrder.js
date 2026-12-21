import { text, amount, qr, barcode, ticketDate } from './helpers.js';
import { companyPrintLogo } from './documentData.js';

const frog = 'https://cdnmain.sga360.co/static/ChatGPT_Image_7_sept_2025_16_39_37_pc79hk.webp';
const styles = `
body:has(> .co-ticket){box-sizing:border-box;width:72mm;max-width:100%;margin:0;padding:0 2mm}
.co-ticket{width:100%;max-width:68mm;margin:0 auto;color:#111;font:400 13px/1.42 "Segoe UI",Arial,sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.co-ticket *{box-sizing:border-box}
.co-ticket header,.co-ticket section,.co-ticket footer{text-align:center;break-inside:avoid}
.co-ticket img,.co-ticket svg{display:block;margin:auto;max-width:100%}
.co-ticket .logo{width:100%;height:19mm;object-fit:contain;margin-bottom:2mm}
.co-ticket .placeholder{background:#ddd;border:1px solid #999;line-height:19mm;color:#555}
.co-ticket .pair{display:flex;justify-content:space-between;gap:1mm;align-items:baseline}
.co-ticket .date{margin:2mm 0 1mm}
.co-ticket .title,.co-ticket .notes,.co-ticket section,.co-ticket footer,.co-ticket .v2date{border-top:1px dashed #666}
.co-ticket .title{text-align:left;padding:1.4mm 0;border-bottom:1px dashed #666}
.co-ticket .title b{font-size:18px;font-weight:800;line-height:1.2}
.co-ticket .v2date,.co-ticket .thirdParty{border-top:0;border-bottom:1px dashed #666;padding:1.5mm 0}
.co-ticket .details{margin:2mm 0 3mm}
.co-ticket table{border-collapse:collapse;table-layout:fixed;width:100%;text-align:left;font-size:inherit}
.co-ticket th,.co-ticket td{padding:.45mm .4mm;vertical-align:top;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.co-ticket th{font-size:14px;font-weight:normal;border-bottom:1px solid #555;padding-bottom:1.5mm}
.co-ticket th:first-child,.co-ticket td:first-child{width:19%}
.co-ticket td:last-child,.co-ticket th:last-child{text-align:right;width:34%;white-space:nowrap}
.co-ticket tr{break-inside:avoid}
.co-ticket tbody tr:first-child td{padding-top:1.5mm}
.co-ticket tbody tr:last-child td{padding-bottom:1.5mm}
.co-ticket .sum{border-block:1px solid #555;padding:1.5mm 0;font:14px/1.8 "Segoe UI",Arial,sans-serif}
.co-ticket .total{font-size:15px;padding:2mm 0 3mm}
.co-ticket .notes{padding:3mm 0 5mm;white-space:pre-wrap;font-size:14px;}
.co-ticket section{padding:2mm 0 5mm}
.co-ticket section img{width:39mm;height:39mm;image-rendering:pixelated}
.co-ticket section b{display:block;margin:1.5mm auto .6mm;font-size:14px}
.co-ticket section .caption{padding:0 2mm}
.co-ticket section.top{border:0;padding:4mm 0 9mm}
.co-ticket .top .caption{margin-top:2mm}
.co-ticket section.bars{padding:3mm 0}
.co-ticket .bars svg{height:19mm}
.co-ticket footer{padding:3mm 0 1mm;font-size:12px}
.co-ticket footer img{width:17mm;height:17mm;object-fit:contain;margin:1mm auto;filter:grayscale(1)}
.co-ticket footer b{display:block;font-size:18px}

/* Copia del cliente: reservar espacio para el cierre en rollos de 297 mm. */
.co-ticket.customer{line-height:1.25}
.co-ticket.customer .logo{height:14mm;margin-bottom:1mm}
.co-ticket.customer .placeholder{line-height:14mm}
.co-ticket.customer .details,.co-ticket.customer .date{margin:1mm 0}
.co-ticket.customer .notes,.co-ticket.customer .total{padding:1.5mm 0}
.co-ticket.customer .sum{line-height:1.4;padding:1mm 0}
.co-ticket.customer section{padding:1mm 0 2mm}
.co-ticket.customer section img{width:32mm;height:32mm}
.co-ticket.customer section b,.co-ticket.customer .top .caption{margin:.5mm 0}
.co-ticket.customer .closing{break-inside:avoid;page-break-inside:avoid}
.co-ticket.customer footer{padding:2mm 0 1mm}
.co-ticket.customer footer img{width:14mm;height:14mm;margin:.5mm auto}
.co-ticket.customer footer b{font-size:16px}
`;

export async function clientOrder({ company, order, showBarcode, placeholder = false }, version) {
    if (!company?.company_key || !order?.doc_id || !Array.isArray(order.services))
        throw new Error('Orden de cliente incompleta');
    const v2 = version === 'v2';
    const serial = text(order.ownSerial ?? order.doc_id);
    const concept = order.concept_name || '—';
    const link = (type,id) => qr(`https://facturation.sga360.co/preview/${type}/${encodeURIComponent(company.company_key)}/${encodeURIComponent(id)}`);
    const hasProcess = order.instance_id != null && order.instance_id !== '';
    const date = ticketDate(order.created_at, order.business_time_zone ?? company.time_zone);
    const logoSource = companyPrintLogo(company);
    const logo = logoSource
        ? `<img class="logo" src="${text(logoSource)}" alt="Logo de empresa">`
        : placeholder ? '<div class="logo placeholder">Espacio para logo empresa</div>' : '';
    const documentQR = `<section class="${v2 ? 'top' : 'document'}">
        ${await link('Document',order.doc_id)}
        ${v2 ? '' : `<b>Orden de cliente #${serial}</b>`}
        <div class="caption">Escanea este QR para ver la representación digital de este documento.</div></section>`;
    const processQR = hasProcess ? `<section>${await link('Process',order.instance_id)}
        <b>${text(order.processCode || 'Proceso')} #${text(order.instanceOwnSerial ?? order.instance_id)}</b>
        <div class="caption">Escanea este QR para ver el estado de tu pedido en tiempo real.</div></section>` : '';
    const rows = order.services.map(item => {
        const unitValue = item.unit_value ?? item.value;
        const total = unitValue != null ? Number(item.units) * Number(unitValue) : item.total;
        return `<tr><td>${text(item.units)}</td><td>${text(item.name ?? item.service_name)}</td><td>${amount(total)}</td></tr>`;
    }).join('');
    const totals = (order.subtotal != null ? `<div class="pair"><span>SubTotal</span><b>${amount(order.subtotal)}</b></div>` : '') +
        (order.taxBases || []).map(t => `<div class="pair"><span>Base IVA ${text(t.rate)}%</span><b>${amount(t.base)}</b></div>`).join('');
    return `<article class="co-ticket${showBarcode ? '' : ' customer'}"><style>${styles}</style>
        <header>${logo}${text(company.legal_name)}
        ${company.company_mail ? `<div><span>${text(company.company_mail)}</span></div>` : ''}
        ${company.phone ? `<div>Tel: ${text(company.phone)}</div>` : ''}</header>
        ${v2 ? documentQR : `<div class="pair date">${date}</div>`}
        <div class="title"><b>ORDEN DE CLIENTE #${serial}</b></div>
        ${v2 ? `<div class="pair v2date">${date}</div>` : ''}
        <div class="details"><div>Concepto: ${text(concept)}</div>
        <div class="thirdParty">Tercero: ${text(order.thirdParty_name)}</div></div>
        <table><thead><tr><th><b>Cant</b></th><th><b>Desc</b></th><th><b>Valor</b></th></tr></thead><tbody>${rows}</tbody></table>
        ${totals ? `<div class="sum">${totals}</div>` : ''}
        <div class="pair total"><b>Total:</b><b>${amount(order.total)}</b></div>
        ${order.description ? `<div class="notes"><b>Observaciones:</b> ${text(order.description)}</div>` : ''}
        ${v2 ? '' : processQR}
        ${showBarcode ? '' : '<div class="closing">'}
        ${v2 ? processQR : documentQR}
        ${showBarcode && hasProcess ? `<section class="bars">${barcode('1026n'+order.instance_id)}</section>` : ''}
        <footer>Documento emitido desde<img src="${frog}" alt="Sapo SGA"><b>SGA 360</b>
        ERP y desarrollos de software<br>Tel: +57 321 311 344<br>institutional@sga360.co</footer>
        ${showBarcode ? '' : '</div>'}
    </article>`;
}

