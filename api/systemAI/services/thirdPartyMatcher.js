/**
 * Cruce inteligente de terceros: identificación exacta primero; si no hay,
 * parecido por nombre (razón social, nombre comercial, alias "dba") y dominio
 * del correo. Es lógica pura para poder probarla sin base de datos.
 */

const LEGAL_WORDS = new Set([
    'inc', 'llc', 'ltd', 'ltda', 'sas', 'sa', 'corp', 'corporation', 'co', 'company',
    'gmbh', 'srl', 'sl', 'plc', 'limited', 'the', 'de', 'del', 'la', 'el', 'y', 'and', 'dba'
]);

export const normalizeText = (value) => String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokensOf = (value) => normalizeText(value).split(' ').filter(token => token && !LEGAL_WORDS.has(token));

// "Render Services, Inc dba Render" => ["render services inc dba render", "render services inc", "render"]
export const nameAliases = (name) => {
    const text = String(name ?? '').trim();
    if (!text) return [];
    const aliases = new Set([text]);
    const parts = text.split(/\s+(?:dba|d\/b\/a|aka|a\/k\/a)\s+/i);
    if (parts.length > 1) parts.forEach(part => aliases.add(part));
    return [...aliases].map(alias => tokensOf(alias)).filter(tokens => tokens.length);
};

const bigrams = (text) => {
    const compact = text.replace(/\s/g, '');
    const grams = new Map();
    for (let i = 0; i < compact.length - 1; i += 1) {
        const gram = compact.slice(i, i + 2);
        grams.set(gram, (grams.get(gram) || 0) + 1);
    }
    return grams;
};

const dice = (a, b) => {
    const ga = bigrams(a);
    const gb = bigrams(b);
    let overlap = 0;
    let total = 0;
    ga.forEach(count => { total += count; });
    gb.forEach(count => { total += count; });
    if (!total) return 0;
    ga.forEach((count, gram) => { overlap += Math.min(count, gb.get(gram) || 0); });
    return (2 * overlap) / total;
};

const scoreTokens = (query, candidate) => {
    const q = query.join(' ');
    const c = candidate.join(' ');
    if (q === c) return { score: 1, reason: 'nombre igual' };
    const qSet = new Set(query);
    const cSet = new Set(candidate);
    const [small, large] = qSet.size <= cSet.size ? [qSet, cSet] : [cSet, qSet];
    const contained = [...small].every(token => large.has(token));
    if (contained) {
        // Un nombre de una sola palabra contenido en otro más largo es buena pista, no certeza.
        return { score: small.size === 1 ? 0.88 : 0.93, reason: 'el nombre contiene al otro' };
    }
    const shared = [...qSet].filter(token => cSet.has(token)).length;
    const jaccard = shared / new Set([...qSet, ...cSet]).size;
    const similarity = Math.max(jaccard, dice(q, c) * 0.9);
    return { score: similarity, reason: 'nombre parecido' };
};

const emailDomain = (email) => {
    const match = String(email ?? '').toLowerCase().match(/@([a-z0-9.-]+\.[a-z]{2,})$/);
    return match ? match[1].replace(/^(mail|email|billing|support)\./, '') : null;
};

const rootOfDomain = (domain) => (domain ? domain.split('.').slice(-2, -1)[0] : null);

const displayName = (row) => (
    row.corporative_name
    || [row.names, row.lastNames].filter(Boolean).join(' ').trim()
    || [row.first_name, row.second_name, row.first_surname, row.second_surname].filter(Boolean).join(' ').trim()
);

const compatibleRole = (role, type) => !role || !type || type === 'both' || type === role;

/**
 * @param rows  terceros de la compañía
 * @param query { identification_number?, name?, email?, role?: 'client'|'supplier' }
 * @returns {{ match_type: 'exact'|'suggested'|'none', candidates: object[] }}
 */
export const matchThirdParty = (rows, query = {}) => {
    const identification = String(query.identification_number ?? '').replace(/[\s.\-]/g, '').toLowerCase();
    if (identification) {
        const exact = rows.filter(row => String(row.indentification_number ?? '').replace(/[\s.\-]/g, '').toLowerCase() === identification);
        if (exact.length) {
            return {
                match_type: 'exact',
                candidates: exact.slice(0, 5).map(row => ({
                    id: Number(row.id), name: displayName(row), identification_number: row.indentification_number,
                    type: row.type, score: 1, reason: 'identificación exacta'
                }))
            };
        }
    }

    const queryAliases = nameAliases(query.name);
    const queryRoot = rootOfDomain(emailDomain(query.email));
    const scored = [];
    for (const row of rows) {
        let best = { score: 0, reason: '' };
        const names = [row.corporative_name, [row.names, row.lastNames].filter(Boolean).join(' '), displayName(row)]
            .filter(Boolean);
        for (const candidateName of names) {
            for (const candidate of nameAliases(candidateName)) {
                for (const queryTokens of queryAliases) {
                    const result = scoreTokens(queryTokens, candidate);
                    if (result.score > best.score) best = result;
                }
            }
        }
        const candidateRoot = rootOfDomain(emailDomain(row.mail));
        if (queryRoot && candidateRoot && queryRoot === candidateRoot && best.score < 0.85) {
            best = { score: 0.85, reason: 'mismo dominio de correo' };
        }
        if (!compatibleRole(query.role, row.type)) best = { ...best, score: best.score * 0.9, reason: `${best.reason} (tipo de tercero: ${row.type})` };
        if (best.score >= 0.5) {
            scored.push({
                id: Number(row.id), name: displayName(row), identification_number: row.indentification_number,
                type: row.type, score: Number(best.score.toFixed(2)), reason: best.reason
            });
        }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.length
        ? { match_type: 'suggested', candidates: scored.slice(0, 5) }
        : { match_type: 'none', candidates: [] };
};
