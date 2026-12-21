import { text, amount, qr, barcode, ticketDate } from './helpers.js';
import { companyPrintLogo } from './documentData.js';

const frog = 'https://cdnmain.sga360.co/static/ChatGPT_Image_7_sept_2025_16_39_37_pc79hk.webp';
const styles = `
body:has(.receipt){box-sizing:border-box;width:72mm;max-width:100%;margin:0 auto;padding:0 2mm}
.receipt{width:100%;max-width:68mm;margin:0 auto;color:#111;font:400 13px/1.42 "Segoe UI",Arial,sans-serif;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.receipt *{box-sizing:border-box}
.receipt header,.receipt section,.receipt footer{text-align:center;break-inside:avoid}
.receipt img,.receipt svg{display:block;margin:auto;max-width:100%}
.receipt .logo{width:100%;height:19mm;object-fit:contain;margin-bottom:2mm}
.receipt .placeholder{background:#ddd;border:1px solid #999;line-height:19mm;color:#555}
.receipt .pair{display:flex;justify-content:space-between;gap:1mm;align-items:baseline}
.receipt .date{margin:2mm 0 1mm}
.receipt .title,.receipt .notes,.receipt section,.receipt footer{border-top:1px dashed #666}
.receipt .title{text-align:left;padding:1.4mm 0;border-bottom:1px dashed #666}
.receipt .title b{font-size:18px;font-weight:800;line-height:1.2}
.receipt .thirdParty{border-bottom:1px dashed #666;padding:1.5mm 0}
.receipt .details{margin:2mm 0 3mm}
.receipt table{border-collapse:collapse;table-layout:fixed;width:100%;text-align:left;font-size:inherit}
.receipt th,.receipt td{padding:.45mm .4mm;vertical-align:top;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.receipt th{font-size:14px;font-weight:normal;border-bottom:1px solid #555;padding-bottom:1.5mm}
.receipt th:first-child,.receipt td:first-child{width:66%}
.receipt td:last-child,.receipt th:last-child{text-align:right;width:34%}
.receipt tr{break-inside:avoid}
.receipt tbody tr:first-child td{padding-top:1.5mm}
.receipt tbody tr:last-child td{padding-bottom:1.5mm}
.receipt .total{border-top:1px solid #555;font-size:15px;padding:2mm 0 3mm}
.receipt .notes{padding:3mm 0 5mm;white-space:pre-wrap;font-size:14px}
.receipt section{padding:2mm 0 5mm}
.receipt section img{width:39mm;height:39mm;image-rendering:pixelated}
.receipt section b{display:block;margin:1.5mm auto .6mm;font-size:14px}
.receipt section .caption{padding:0 2mm}
.receipt section.bars{padding:3mm 0}
.receipt .bars svg{height:19mm}
.receipt footer{padding:3mm 0 1mm;font-size:12px}
.receipt footer img{width:17mm;height:17mm;object-fit:contain;margin:1mm auto;filter:grayscale(1)}
.receipt footer b{display:block;font-size:18px}
`;

export async function cashReceipt({ company, receipt, showBarcode, logo, placeholder = false }) {
    if (!company?.company_key || !receipt?.doc_id || !Array.isArray(receipt.paymentMethod))
        throw new Error('Faltan empresa, documento o medios de pago');
    const serial = text(receipt.ownSerial ?? receipt.doc_id);
    const link = (type, id) => qr(`https://facturation.sga360.co/preview/${type}/${encodeURIComponent(company.company_key)}/${encodeURIComponent(id)}`);
    const hasProcess = receipt.instance_id != null && receipt.instance_id !== '';
    const logoSource = companyPrintLogo({ logo }) || companyPrintLogo(company);
    const image = logoSource
        ? `<img class="logo" alt="Logo de empresa" src="${text(logoSource)}">`
        : placeholder ? '<div class="logo placeholder">Espacio para logo empresa</div>' : '';
    const date = ticketDate(receipt.created_at, receipt.business_time_zone ?? company.time_zone);
    const payments = receipt.paymentMethod.map(payment =>
        `<tr><td>${text(payment.name)}</td><td>${amount(payment.value)}</td></tr>`).join('');
    const processQR = hasProcess ? `<section>${await link('Process', receipt.instance_id)}
        <b>${text(receipt.processCode || 'Proceso')} #${text(receipt.instanceOwnSerial ?? receipt.instance_id)}</b>
        <div class="caption">Escanea este QR para ver el estado de tu pedido en tiempo real.</div></section>` : '';
    const documentQR = `<section>${await link('Document', receipt.doc_id)}
        <b>Recibo de caja #${serial}</b>
        <div class="caption">Escanea este QR para ver la representación digital de este documento.</div></section>`;
    return `<article class="receipt"><style>${styles}</style>
        <header>${image}${text(company.legal_name)}
        ${company.company_mail ? `<div>${text(company.company_mail)}</div>` : ''}
        ${company.phone ? `<div>Tel: ${text(company.phone)}</div>` : ''}</header>
        <div class="pair date">${date}</div>
        <div class="title"><b>RECIBO DE CAJA #${serial}</b></div>
        <div class="details"><div>Concepto: ${text(receipt.concept_name || receipt.concept || '—')}</div>
        <div class="thirdParty">Tercero: ${text(receipt.thirdParty_name)}</div></div>
        <table><thead><tr><th><b>Método de pago</b></th><th><b>Valor</b></th></tr></thead><tbody>${payments}</tbody></table>
        <div class="pair total"><b>Total:</b><b>${amount(receipt.total)}</b></div>
        ${receipt.description ? `<div class="notes"><b>Observaciones:</b> ${text(receipt.description)}</div>` : ''}
        ${processQR}${documentQR}
        ${showBarcode && hasProcess ? `<section class="bars">${barcode('1026n' + receipt.instance_id)}</section>` : ''}
        <footer>Documento emitido desde<img src="${frog}" alt="Sapo SGA"><b>SGA 360</b>
        ERP y desarrollos de software<br>Tel: +57 321 311 344<br>institutional@sga360.co</footer>
    </article>`;
}
