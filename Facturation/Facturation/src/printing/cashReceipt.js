import { text, amount, qr, barcode } from './helpers.js';

export async function cashReceipt({ company, receipt, showBarcode, logo }) {
    if (!company?.company_key || !receipt?.doc_id || !Array.isArray(receipt.paymentMethod))
        throw new Error('Faltan empresa, documento o medios de pago');
    const link = (type, id) => `https://facturation.sga360.co/preview/${type}/${encodeURIComponent(company.company_key)}/${encodeURIComponent(id)}`;
    const processId = receipt.instance_id;
    const hasProcess = processId != null && processId !== '';
    const payments = receipt.paymentMethod.map(p =>
        `<tr><td>${text(p.name)}</td><td>${amount(p.value)}</td></tr>`).join('');
    const image = logo && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(logo)
        ? `<img alt="Logo" style="max-width:36mm" src="${text(logo)}">` : '';

    return `<article class="receipt">
        <style>
            .receipt { font:12px sans-serif; width:68mm; overflow-wrap:anywhere; }
            .receipt header, .receipt footer { text-align:center; }
            .receipt h1 { font-size:16px; margin:2mm 0; }
            .receipt table { width:100%; border-block:1px dashed; padding:2mm 0; }
            .receipt td:last-child { text-align:right; white-space:nowrap; }
            .receipt footer { margin-top:5mm; border-top:1px solid; padding-top:3mm; }
        </style>
        <header>${image}<h1>${text(company.legal_name)}</h1>
            ${await qr(link('Document', receipt.doc_id))}
            <div><b>${text(receipt.doc_type || 'Recibo de caja')} #${text(receipt.ownSerial ?? receipt.doc_id)}</b></div>
        </header>
        <p>Concepto: ${text(receipt.concept ?? 'Servicio de impresión digital')}</p>
        <p>Tercero: ${text(receipt.thirdParty_name)}</p>
        <p>Fecha de generación: ${new Date().toLocaleString('es-CO')}</p>
        <table><tbody>${payments}</tbody>
            <tfoot><tr><td>TOTAL</td><td><strong>${amount(receipt.total)}</strong></td></tr></tfoot>
        </table>
        <p>Nota: ${text(receipt.description)}</p>
        <footer>
            ${hasProcess ? `${await qr(link('Process', processId))}
                <p>Orden de trabajo #${text(receipt.instanceOwnSerial ?? processId)}</p>
                <p>Consulte el estado de su proceso en tiempo real.</p>` : ''}
            ${showBarcode && hasProcess ? barcode('1026n' + processId) : `
                <img width="80" alt="SGA" src="https://cdnmain.sga360.co/static/ChatGPT_Image_7_sept_2025_16_39_37_pc79hk.webp">
                <p><b>SGA 360°</b><br>SGA Desarrollos.<br>Tel: 321 4221021<br>www.sga360.co</p>`}
        </footer>
    </article>`;
}
