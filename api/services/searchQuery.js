export const AMOUNT_SEARCH_CATEGORIES = Object.freeze([
    'documents', 'electronicDocuments', 'transactions', 'processes'
]);

// Los importes llegan en formato decimal sin separadores de miles.
export const isSearchAmount = value => typeof value === 'string' && /^-?\d{1,18}(\.\d{1,6})?$/.test(value);

export const positiveSerial = value => {
    if (typeof value !== 'number' && typeof value !== 'string') return undefined;
    if (!/^\d+$/.test(String(value).trim())) return undefined;
    const serial = Number(value);
    return Number.isSafeInteger(serial) && serial > 0 ? serial : undefined;
};

export const isBusinessDate = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

// Referencias visibles como OT#7898, OT7898, OT-7898 o #7898.
export const parseVisibleReference = value => {
    if (typeof value !== 'string' || value.length > 80) return null;
    const text = value.trim();
    const serialOnly = text.match(/^#?\s*(\d+)$/);
    const withCode = text.match(/^([a-z][a-z0-9_]*?)(?:\s*#\s*|\s*-\s*|\s+|)(\d+)$/i);
    const match = serialOnly || withCode;
    const serial = positiveSerial(serialOnly ? serialOnly[1] : withCode?.[2]);
    if (!match || !serial) return null;
    return { ownSerial: serial, processCode: serialOnly ? undefined : withCode[1].toUpperCase() };
};
