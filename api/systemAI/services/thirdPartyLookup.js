import SystemAIError from '../core/errors/SystemAIError.js';
import { matchThirdParty, normalizeIdentifier, normalizeText, thirdPartySearchTerms } from './thirdPartyMatcher.js';

const columns = `id, names, "lastNames", corporative_name, first_name, second_name,
    first_surname, second_surname, indentification_number, mail, type::text AS type`;
const source = '"Ecosystem".thirdparties';
const SMALL_COMPANY_LIMIT = 50;
const SEARCH_POOL_LIMIT = 200;
const accented = 'áàäâãåéèëêíìïîóòöôõúùüûñç';
const plain =    'aaaaaaeeeeiiiiooooouuuunc';

const readRows = async (sql, values) => {
    const { useDataBase } = await import('../../app.js');
    const result = await useDataBase(sql, values, 1);
    if (!result[0] && !Array.isArray(result[1])) {
        throw new SystemAIError('No fue posible consultar los terceros. Inténtalo nuevamente.', {
            statusCode: 502, code: 'THIRD_PARTY_LOOKUP_FAILED'
        });
    }
    return result[1] || [];
};

// El límite se aplica después de ordenar por relevancia dentro de la compañía.
// Las compañías pequeñas se pueden mostrar completas para que el usuario elija.
export const lookupThirdParties = async ({
    companyId, query = {}, limit = 5, includeSmall = false, read = readRows
}) => {
    if (!Number.isSafeInteger(Number(companyId)) || Number(companyId) <= 0) {
        throw new SystemAIError('La búsqueda requiere una compañía válida.', { statusCode: 403, code: 'COMPANY_REQUIRED' });
    }
    const clean = (value, max) => typeof value === 'string' || typeof value === 'number'
        ? String(value).trim().slice(0, max) : '';
    query = {
        name: clean(query?.name, 200),
        identification_number: clean(query?.identification_number, 60),
        email: clean(query?.email, 200),
        role: query?.role
    };
    limit = Number.isSafeInteger(limit) ? Math.min(Math.max(limit, 1), SMALL_COMPANY_LIMIT) : 5;
    const identification = normalizeIdentifier(query.identification_number);
    if (identification) {
        const exact = await read(`
            SELECT ${columns} FROM ${source}
            WHERE company_id = $1
              AND regexp_replace(lower(coalesce(indentification_number::text, '')), '[^a-z0-9]', '', 'g') = $2
            ORDER BY id LIMIT ${SMALL_COMPANY_LIMIT + 1}
        `, [Number(companyId), identification]);
        if (exact.length) return matchThirdParty(exact, query, { limit: includeSmall ? SMALL_COMPANY_LIMIT : limit });
    }

    const sample = await read(`
        SELECT ${columns} FROM ${source}
        WHERE company_id = $1 ORDER BY id LIMIT ${SMALL_COMPANY_LIMIT + 1}
    `, [Number(companyId)]);
    if (sample.length <= SMALL_COMPANY_LIMIT) {
        return matchThirdParty(sample, query, {
            limit: includeSmall ? SMALL_COMPANY_LIMIT : limit,
            includeUnmatched: includeSmall
        });
    }

    const terms = thirdPartySearchTerms(query.name);
    const domain = String(query.email ?? '').toLowerCase().match(/@([a-z0-9.-]+\.[a-z]{2,})$/)?.[1] || '';
    const name = normalizeText(query.name);
    if (!terms.length && !identification && !domain) return { match_type: 'none', candidates: [] };

    const candidates = await read(`
        WITH normalized AS (
            SELECT ${columns},
                trim(regexp_replace(translate(lower(concat_ws(' ', names, "lastNames", corporative_name,
                    first_name, second_name, first_surname, second_surname)), '${accented}', '${plain}'),
                    '[^a-z0-9]+', ' ', 'g')) AS search_name,
                regexp_replace(lower(coalesce(indentification_number::text, '')), '[^a-z0-9]', '', 'g') AS search_id,
                lower(coalesce(mail, '')) AS search_mail
            FROM ${source} WHERE company_id = $1
        ), ranked AS (
            SELECT normalized.*,
                (SELECT count(*) FROM unnest($3::text[]) AS term
                 WHERE strpos(search_name, term) > 0) AS name_hits,
                (SELECT count(*) FROM unnest($3::text[]) AS term
                 WHERE length(term) >= 5 AND strpos(search_name, left(term, 3)) > 0) AS prefix_hits,
                ($2::text <> '' AND length($2::text) >= 3 AND search_id LIKE $2::text || '%') AS id_prefix,
                ($6::text <> '' AND search_mail = $6::text) AS exact_email,
                ($4::text <> '' AND right(search_mail, length($4::text) + 1) = '@' || $4::text) AS email_match
            FROM normalized
        )
        SELECT ${columns} FROM ranked
        WHERE name_hits > 0 OR prefix_hits > 0 OR id_prefix OR email_match OR exact_email
           OR (length(search_id) >= 6 AND length($2::text) >= 6
               AND abs(length(search_id) - length($2::text)) = 1
               AND left(search_id, least(length(search_id), length($2::text))) =
                   left($2::text, least(length(search_id), length($2::text))))
        ORDER BY exact_email DESC, id_prefix DESC, email_match DESC,
                 ($5::text <> '' AND strpos(search_name, $5::text) > 0) DESC,
                 name_hits DESC, prefix_hits DESC, id
        LIMIT ${SEARCH_POOL_LIMIT}
    `, [Number(companyId), identification, terms, domain, name, String(query.email ?? '').trim().toLowerCase()]);
    return matchThirdParty(candidates, query, { limit });
};

export const thirdPartyOptions = candidates => candidates.map(candidate => ({
    value: candidate.id,
    label: candidate.name || 'Tercero sin nombre',
    description: [
        candidate.identification_number && `ID ${candidate.identification_number}`,
        candidate.score >= 0.5 ? `coincidencia ${Math.round(candidate.score * 100)} %` : null
    ].filter(Boolean).join(' · ')
}));

export const searchThirdPartyOptions = async (companyId, text) => {
    const term = String(text ?? '').trim();
    if (term.length < 2 || term.length > 200) return [];
    const query = /@/.test(term) ? { email: term }
        : /^[\d.\s-]+$/.test(term) ? { identification_number: term }
        : { name: term };
    const match = await lookupThirdParties({ companyId, query, limit: 30 });
    return thirdPartyOptions(match.candidates);
};
