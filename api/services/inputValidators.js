// Validadores de entrada compartidos por los servicios de órdenes y presets.
export function fail(message, statusCode = 400) {
    throw Object.assign(new Error(message), { statusCode });
}

export function id(value, field) {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) fail(`${field} no es válido.`);
    if (!/^[1-9]\d*$/.test(String(value)) || BigInt(value) > 9223372036854775807n) fail(`${field} no es válido.`);
    return String(value);
}

export function decimal(value, field, positive = false) {
    if (!['number', 'string'].includes(typeof value) || String(value).trim() === '') fail(`${field} es requerido.`);
    const number = Number(value);
    if (!Number.isFinite(number) || (positive ? number <= 0 : number < 0)) {
        fail(`${field} debe ser un número ${positive ? 'positivo' : 'no negativo'}.`);
    }
    return number;
}

export function money(value) {
    if (!Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER / 1000000) fail('El importe supera la precisión admitida.');
    return Number(value.toFixed(6));
}
