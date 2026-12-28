export function displayChatValue(value) {
    if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) return String(value);
    if (typeof value === 'boolean') return value ? 'Sí' : 'No';
    return '—';
}

export function chatObjectItems(value, limit) {
    return Array.isArray(value)
        ? value.slice(0, limit).filter(item => item && typeof item === 'object' && !Array.isArray(item))
        : [];
}
