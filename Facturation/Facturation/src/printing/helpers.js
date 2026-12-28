import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const text = value => String(value ?? '').replace(/[&<>"']/g, c => entities[c]);
export function amount(value) {
    if (value == null || !String(value).trim() || !Number.isFinite(Number(value)))
        throw new Error('Importe de impresión inválido');
    return Number(value).toLocaleString('es-CO', { maximumFractionDigits: 6 });
}

export function ticketDate(value, timeZone) {
    const date = value ? new Date(value) : new Date();
    if (!Number.isFinite(date.getTime())) throw new Error('Fecha de documento inválida');
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        ...(timeZone ? { timeZone } : {}), day: '2-digit', month: 'numeric', year: 'numeric',
        hour: 'numeric', minute: '2-digit', hour12: true
    }).formatToParts(date).map(part => [part.type, part.value]));
    const month = 'Ene Feb Mar Abr May Jun Jul Ago Sep Oct Nov Dic'.split(' ')[parts.month - 1];
    return `<span>${parts.day}-${month}-${parts.year}</span><span>${parts.hour}:${parts.minute}${parts.dayPeriod.toLowerCase()}</span>`;
}

export async function qr(value) {
    const src = await QRCode.toDataURL(String(value), { width: 320, margin: 4 });
    return `<img alt="QR" src="${src}" width="120" height="120">`;
}

export function barcode(value) {
    const result = {};
    JsBarcode(result, String(value), { format: 'CODE128' });
    const bits = result.encodings.map(part => part.data).join('');
    const bars = Array.from(bits, (bit, x) => bit === '1'
        ? `<rect x="${x + 10}" width="1" height="48"/>` : '').join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ${bits.length + 20} 48">${bars}</svg>`;
}
