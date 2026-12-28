// Ayudas para que ningún valor del cliente termine escrito dentro del texto SQL.

// LIMIT parametrizado. Un valor que no sea un entero >= 0 se ignora.
export const limitClause = (value, values) => {
    if (value === undefined || value === null || value === '') return '';
    const limit = Number(value);
    if (!Number.isSafeInteger(limit) || limit < 0) return '';
    values.push(limit);
    return `LIMIT $${values.length}`;
};

// Agrega el valor a la lista y devuelve su marcador ($1, $2...).
export const bindValue = (value, values) => {
    values.push(value);
    return `$${values.length}`;
};

// Los nombres de columna o tabla no admiten parámetros: solo se acepta una lista cerrada.
export const allowedIdentifier = (value, allowed) => (allowed.includes(value) ? value : null);
