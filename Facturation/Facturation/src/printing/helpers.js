import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const text = value => String(value ?? '').replace(/[&<>"']/g, c => entities[c]);
export function amount(value) {
    if (value == null || !String(value).trim() || !Number.isFinite(Number(value)))
        throw new Error('Importe de impresión inválido');
    return Number(value).toLocaleString('es-CO', { maximumFractionDigits: 6 });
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
