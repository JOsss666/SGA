/**
 * Cruce inteligente de terceros: identificación exacta primero; si no hay,
 * parecido por nombre (razón social, nombre comercial, alias "dba") y dominio
 * del correo. Es lógica pura para poder probarla sin base de datos.
 */

const LEGAL_WORDS = new Set([
    'inc', 'llc', 'ltd', 'ltda', 'sas', 'sa', 'corp', 'corporation', 'co', 'company',
    'gmbh', 'srl', 'sl', 'plc', 'limited', 'the', 'de', 'del', 'la', 'el', 'y', 'and', 'dba', 'pdf'
]);

export const normalizeText = (value) => String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokensOf = value => normalizeText(String(value ?? '')
    .replace(/\b\d{1,4}[-/]\d{1,2}[-/]\d{1,4}\b/g, ' '))
    .split(' ').filter(token => token && !LEGAL_WORDS.has(token) && !/^\d{6,}$/.test(token));

export const normalizeIdentifier = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const thirdPartySearchTerms = name => [...new Set(nameAliases(name).flat())]
    .filter(token => token.length >= 2 && !/^\d+$/.test(token))
    .sort((a, b) => b.length - a.length).slice(0, 12);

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
    const pairs = [];
    for (const left of qSet) {
        for (const right of cSet) {
            const prefix = Math.min(left.length, right.length) >= 2 && (left.startsWith(right) || right.startsWith(left));
            const similarity = left === right ? 1 : prefix ? 0.85
                : Math.min(left.length, right.length) >= 4 ? dice(left, right) : 0;
            if (similarity >= 0.65) pairs.push({ left, right, similarity });
        }
    }
    pairs.sort((a, b) => b.similarity - a.similarity);
    const usedLeft = new Set();
    const usedRight = new Set();
    let matched = 0;
    for (const pair of pairs) {
        if (usedLeft.has(pair.left) || usedRight.has(pair.right)) continue;
        usedLeft.add(pair.left);
        usedRight.add(pair.right);
        matched += pair.similarity;
    }
    // La cobertura de la consulta pesa más al buscar nombres parciales.
    const coverage = 0.65 * matched / qSet.size + 0.35 * matched / cSet.size;
    const similarity = Math.max(coverage, dice(q, c) * 0.9);
    return { score: similarity, reason: 'nombre parecido' };
};

const emailDomain = (email) => {
    const match = String(email ?? '').toLowerCase().match(/@([a-z0-9.-]+\.[a-z]{2,})$/);
    return match ? match[1].replace(/^(mail|email|billing|support)\./, '') : null;
};

const rootOfDomain = domain => {
    if (!domain) return null;
    const parts = domain.split('.');
    if (parts.length < 2) return null;
    const compound = parts.at(-1).length === 2 && ['com', 'org', 'net', 'gov', 'edu', 'co', 'ac'].includes(parts.at(-2));
    const root = parts.at(compound ? -3 : -2);
    return root && !['gmail', 'hotmail', 'outlook', 'yahoo', 'icloud', 'live'].includes(root) ? root : null;
};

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
export const matchThirdParty = (rows, query = {}, { limit = 5, includeUnmatched = false } = {}) => {
    const identification = normalizeIdentifier(query.identification_number);
    if (identification) {
        const exact = rows.filter(row => normalizeIdentifier(row.indentification_number) === identification);
        if (exact.length) {
            return {
                match_type: 'exact',
                candidates: exact.slice(0, limit).map(row => ({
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
        const candidateId = normalizeIdentifier(row.indentification_number);
        if (identification.length >= 3 && candidateId.startsWith(identification) && best.score < 0.85) {
            best = { score: 0.85, reason: 'identificación parcial' };
        } else if (identification.length >= 6 && candidateId.length >= 6
            && Math.abs(candidateId.length - identification.length) === 1
            && (candidateId.startsWith(identification) || identification.startsWith(candidateId)) && best.score < 0.95) {
            best = { score: 0.95, reason: 'identificación similar' };
        }
        const candidateRoot = rootOfDomain(emailDomain(row.mail));
        if (query.email && String(row.mail ?? '').trim().toLowerCase() === String(query.email).trim().toLowerCase()) {
            best = { score: 0.99, reason: 'correo igual' };
        } else if (queryRoot && candidateRoot && queryRoot === candidateRoot && best.score < 0.85) {
            best = { score: 0.85, reason: 'mismo dominio de correo' };
        }
        if (!compatibleRole(query.role, row.type)) best = { ...best, score: best.score * 0.9, reason: `${best.reason} (tipo de tercero: ${row.type})` };
        if (best.score >= 0.5 || includeUnmatched) {
            scored.push({
                id: Number(row.id), name: displayName(row), identification_number: row.indentification_number,
                type: row.type, score: Number(best.score.toFixed(2)), reason: best.reason || 'sin coincidencia clara'
            });
        }
    }
    scored.sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name)) || a.id - b.id);
    return scored.length
        ? { match_type: 'suggested', candidates: scored.slice(0, limit) }
        : { match_type: 'none', candidates: [] };
};
