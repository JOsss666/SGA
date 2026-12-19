const ACCUMULATED_USAGE_FIELDS = ['prompt_tokens', 'completion_tokens', 'total_tokens', 'cost'];

// Cada paso del agente reporta su propio consumo. Sumarlos evita que los
// tokens gastados en los pasos intermedios desaparezcan del total.
export const mergeUsage = (accumulated, usage) => {
    if (!usage) return accumulated;
    const merged = { ...(accumulated || {}), ...usage };
    for (const field of ACCUMULATED_USAGE_FIELDS) {
        const previous = Number(accumulated?.[field] ?? 0);
        const current = Number(usage?.[field] ?? 0);
        if (Number.isFinite(previous) && Number.isFinite(current) && (previous || current)) {
            merged[field] = previous + current;
        }
    }
    return merged;
};
