import { useDataBase } from "../app.js";
import sessionRepository from '../repositories/sessionRepository.js';
import { AMOUNT_SEARCH_CATEGORIES, isSearchAmount, parseVisibleReference } from './searchQuery.js';
import { companyTimeZoneSql } from './businessTimeZoneService.js';

const RESULT_LIMIT = 5;

const normalizeTerm = (searchValue) => (searchValue ?? '').toString().trim();
const normalizePage = (page) => Math.max(1, Number.parseInt(page, 10) || 1);
const pageOffset = (page) => (normalizePage(page) - 1) * RESULT_LIMIT;
// También funciona en bases con locale C, donde lower no convierte todas las tildes.
const foldSearchSql = expression => `translate(lower(coalesce(${expression}, '')),
    'áàäâãåéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
    'aaaaaaeeeeiiiiooooouuuuncaaaaaaeeeeiiiiooooouuuunc')`;
const foldedTerm = foldSearchSql('$2::text');
const foldedRelatedParty = foldSearchSql("concat_ws(' ', nullif(t.corporative_name, ''), nullif(t.names, ''), nullif(t.\"lastNames\", ''))");

// Ejecuta un SELECT y lo normaliza al contrato {title,page,status,results}.
// useDataBase(...,1) devuelve [false, []] tanto en "sin resultados" como
// [false, err] cuando la query falla: solo el segundo caso es un error real.
const runSearch = async (title, sentence, params, page = 1) => {
    const [ok, rows] = await useDataBase(sentence, params, 1);
    if (ok || Array.isArray(rows)) {
        return { title, page: normalizePage(page), status: 'OK', results: rows };
    }
    console.error(`searchService: fallo la búsqueda "${title}":`, rows);
    return { title, page: normalizePage(page), status: 'ERROR', results: [] };
};

// ─────────────────────────────────────────────────────────────────────────────
// Permisos — Etapa "middleware": decide qué bloques de búsqueda corren según
// roles.config (mismo formato que consume el frontend en access.sections.*).
// ─────────────────────────────────────────────────────────────────────────────
export const getSearchPermissions = async (userId, companyId) => {
    if (!Number.isSafeInteger(Number(userId)) || Number(userId) <= 0) return {};
    const membership = await sessionRepository.findMembership(Number(userId), Number(companyId));
    let config = membership?.role_config;
    if (typeof config === 'string') {
        try { config = JSON.parse(config); } catch { config = null; }
    }
    const access = config?.access;
    const sections = access?.sections;
    const modules = access?.modules;
    const sectionEnabled = (key) => sections?.[key]?.overAll === true;
    const moduleEnabled = (key) => modules?.[key]?.use === true;
    const masterEnabled = sectionEnabled('search');

    return {
        thirdParties: masterEnabled && sectionEnabled('thirdparties'),
        accounts: masterEnabled && sectionEnabled('accounts'),
        transactions: masterEnabled && sectionEnabled('movements'),
        documents: masterEnabled && sectionEnabled('newDocument'),
        electronicDocuments: masterEnabled && sectionEnabled('newDocument'),
        // "procesos" no tiene sección propia en roles.config.access.sections;
        // se gatea por el módulo (mismo criterio que ServicesGrid.jsx).
        processes: masterEnabled && moduleEnabled('process'),
    };
};

// ─────────────────────────────────────────────────────────────────────────────
// Búsquedas acotadas a la compañía y limitadas a una página de resultados.
// ─────────────────────────────────────────────────────────────────────────────

// Terceros: nombre completo, identificación o correo.
// Normaliza acentos e identificación antes de ordenar por coincidencia.
const searchThirdParties = (term, companyId, page = 1) => {
    const normalized = term.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const terms = [...new Set(normalized.split(' '))]
        .filter(word => word.length >= 2 && !/^\d+$/.test(word)
            && !['de', 'del', 'la', 'el', 'y'].includes(word)).slice(0, 12);
    const identifier = /^[a-z0-9.\s-]+$/i.test(term) ? term.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
    return runSearch('thirdParties', `
        WITH normalized AS (
            SELECT id, names, "lastNames", corporative_name, first_name, second_name,
                   first_surname, second_surname, indentification_type, indentification_number,
                   mail, phone, type, img,
                   trim(regexp_replace(translate(lower(concat_ws(' ', corporative_name, names,
                       "lastNames", first_name, second_name, first_surname, second_surname)),
                       'áàäâãåéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
                       'aaaaaaeeeeiiiiooooouuuuncaaaaaaeeeeiiiiooooouuuunc'),
                       '[^a-z0-9]+', ' ', 'g')) AS search_name,
                   regexp_replace(lower(coalesce(indentification_number::text, '')), '[^a-z0-9]', '', 'g') AS search_id,
                   lower(coalesce(mail, '')) AS search_mail
            FROM "Ecosystem".thirdparties WHERE company_id = $1
        ), ranked AS (
            SELECT normalized.*,
                   (SELECT count(*) FROM unnest($4::text[]) AS word WHERE strpos(search_name, word) > 0) AS name_hits,
                   ($5::text <> '' AND search_id = $5) AS exact_id,
                   (lower($2::text) = search_mail AND search_mail <> '') AS exact_mail
            FROM normalized
        )
        SELECT id, names, "lastNames", corporative_name, first_name, second_name,
               first_surname, second_surname, indentification_type, indentification_number,
               mail, phone, type, img
        FROM ranked
        WHERE exact_id OR exact_mail OR name_hits > 0
           OR ($3::text <> '' AND strpos(search_name, $3) > 0)
           OR (length($5::text) >= 3 AND strpos(search_id, $5) > 0)
           OR (length($2::text) >= 3 AND strpos(search_mail, lower($2)) > 0)
        ORDER BY exact_id DESC, exact_mail DESC,
                 ($3::text <> '' AND search_name = $3) DESC,
                 ($3::text <> '' AND strpos(search_name, $3) > 0) DESC,
                 name_hits DESC, search_name, id
        LIMIT ${RESULT_LIMIT} OFFSET ${pageOffset(page)};
    `, [companyId, term, normalized, terms, identifier], page);
};

// Documentos: número propio (ownSerial), descripción o tercero relacionado.
// Usa idx_documents_company_created, idx_documents_description_trgm e
// idx_documents_company_ownserial_text. El LEFT JOIN LATERAL trae, solo a
// modo informativo, el número del documento electrónico más reciente
// asociado (un documento puede tener varios registros electrónicos, p.ej.
// reintentos) — nunca se filtra por él, solo se muestra tras el tercero.
// Usa idx_efacturation_documents_docid_created.
const searchDocuments = (term, companyId, page = 1, match = 'text') => {
    const reference = match === 'text' ? parseVisibleReference(term) : null;
    const serial = reference && !reference.processCode ? reference.ownSerial : undefined;
    return runSearch('documents', `
    SELECT d.id, d."ownSerial", d.document_type, d.status, d.total, d.created_at,
           d.description, t.names AS "thirdPartyNames", t."lastNames" AS "thirdPartyLastNames", t.corporative_name AS "thirdPartyCorporateName",
           e.number AS "electronicNumber"
    FROM "Ecosystem".documents d
    LEFT JOIN "Ecosystem".thirdparties t ON t.id = d."thirdParty_id"
    LEFT JOIN LATERAL (
        SELECT number
        FROM "ElectronicFacturation".documents ed
        WHERE ed.doc_id = d.id
        ORDER BY ed.created_at DESC
        LIMIT 1
    ) e ON true
    WHERE d.company_id = $1
      AND (${match === 'amount' ? 'd.total = $2::numeric' : serial ? 'd."ownSerial" = $2::bigint' : `
          d."ownSerial"::text LIKE $2 || '%'
          OR lower(coalesce(d.description, '')) LIKE '%' || lower($2) || '%'
          OR strpos(${foldSearchSql('d.description')}, ${foldedTerm}) > 0
          OR lower(coalesce(t.names, '') || ' ' || coalesce(t."lastNames", '')) LIKE '%' || lower($2) || '%'
          OR strpos(${foldedRelatedParty}, ${foldedTerm}) > 0
      `})
    ORDER BY ${match === 'text' && !serial ? `
        (${foldSearchSql('d.description')} = ${foldedTerm}) DESC,
        (${foldedRelatedParty} = ${foldedTerm}) DESC,` : ''}
        d.created_at DESC, d.id DESC
    LIMIT ${RESULT_LIMIT} OFFSET ${pageOffset(page)};
`, [companyId, serial ?? term], page);
};

// Documentos electrónicos: tipo, número/referencia propios, el documento
// (tipo + ownSerial) y el tercero del "Ecosystem".documents relacionado. La
// FK doc_id tiene ON DELETE CASCADE, así que el documento relacionado
// siempre existe (el tercero es opcional, de ahí el LEFT JOIN). Usa
// idx_efacturation_documents_company_created e
// idx_efacturation_documents_company_number_text.
const searchElectronicDocuments = (term, companyId, page = 1, match = 'text') => runSearch('electronicDocuments', `
    SELECT e.id, e.doc_id, e.type, e.number, e.reference, e.created_at,
           d.document_type, d."ownSerial", d.total,
           t.names AS "thirdPartyNames", t."lastNames" AS "thirdPartyLastNames", t.corporative_name AS "thirdPartyCorporateName"
    FROM "ElectronicFacturation".documents e
    JOIN "Ecosystem".documents d ON d.id = e.doc_id AND d.company_id = e.company_id
    LEFT JOIN "Ecosystem".thirdparties t ON t.id = d."thirdParty_id"
    WHERE e.company_id = $1
      AND (${match === 'amount' ? 'd.total = $2::numeric' : `
          e.number LIKE $2 || '%'
          OR lower(coalesce(e.reference, '')) LIKE '%' || lower($2) || '%'
          OR strpos(${foldSearchSql('e.reference')}, ${foldedTerm}) > 0
          OR d."ownSerial"::text LIKE $2 || '%'
          OR lower(coalesce(t.names, '') || ' ' || coalesce(t."lastNames", '')) LIKE '%' || lower($2) || '%'
          OR strpos(${foldedRelatedParty}, ${foldedTerm}) > 0
      `})
    ORDER BY ${match === 'text' ? `
        (lower(coalesce(e.number::text, '')) = lower($2::text)) DESC,
        (${foldSearchSql('e.reference')} = ${foldedTerm}) DESC,` : ''}
        e.created_at DESC, e.id DESC
    LIMIT ${RESULT_LIMIT} OFFSET ${pageOffset(page)};
`, [companyId, term], page);

// Transacciones: número propio (ownSerial), concepto o tercero relacionado.
// Usa idx_transactions_company_created e idx_transactions_company_ownserial_text.
const searchTransactions = (term, companyId, page = 1, match = 'text') => runSearch('transactions', `
    SELECT tr.id, tr."ownSerial", tr.doc_type, tr.status, tr.total, tr.doc_date, tr.created_at,
           c.name AS "conceptName", t.names AS "thirdPartyNames", t."lastNames" AS "thirdPartyLastNames", t.corporative_name AS "thirdPartyCorporateName"
    FROM "Ecosystem".transactions tr
    JOIN "Ecosystem".concepts c ON c.id = tr.concept_id
    LEFT JOIN "Ecosystem".thirdparties t ON t.id = tr."thirdParty_id"
    WHERE tr.company_id = $1
      AND (${match === 'amount' ? 'tr.total = $2::numeric' : `
          tr."ownSerial"::text LIKE $2 || '%'
          OR lower(c.name) LIKE '%' || lower($2) || '%'
          OR strpos(${foldSearchSql('c.name')}, ${foldedTerm}) > 0
          OR lower(coalesce(t.names, '') || ' ' || coalesce(t."lastNames", '')) LIKE '%' || lower($2) || '%'
          OR strpos(${foldedRelatedParty}, ${foldedTerm}) > 0
      `})
    ORDER BY ${match === 'text' ? `
        (${foldSearchSql('c.name')} = ${foldedTerm}) DESC,` : ''}
        tr.created_at DESC, tr.id DESC
    LIMIT ${RESULT_LIMIT} OFFSET ${pageOffset(page)};
`, [companyId, term], page);

// Cuentas del plan contable: código (prefijo, idx_accounts_code) o nombre
// (idx_contable_accounts_name_trgm). company_id = 0 es el PUC compartido:
// las compañías que no clonan su propio plan postean directamente contra
// esas cuentas globales (mismo criterio que contabilityController.getBalance).
// Como esto mezcla el plan propio con ~2900 cuentas plantilla genéricas,
// las que la compañía ya usa (tienen movimientos en transaction_detail) se
// ordenan primero — si no, el ruido del PUC compartido tapa la cuenta real
// dentro del límite de resultados. Usa idx_td_account_company.
const searchAccounts = (term, companyId, page = 1) => runSearch('accounts', `
    SELECT a.id, a.code, a.name, a.level, a.type, a.state, a.type_account
    FROM "Ecosystem".contable_accounts a
    WHERE a.company_id IN ($1, 0)
      AND (
          a.code LIKE $2 || '%'
          OR lower(a.name) LIKE '%' || lower($2) || '%'
          OR strpos(${foldSearchSql('a.name')}, ${foldedTerm}) > 0
      )
    ORDER BY
        (lower(a.code) = lower($2::text)) DESC,
        (${foldSearchSql('a.name')} = ${foldedTerm}) DESC,
        EXISTS (
            SELECT 1 FROM "Ecosystem".transaction_detail td
            WHERE td.account_id = a.id AND td.company_id = $1
        ) DESC,
        a.code, a.id
    LIMIT ${RESULT_LIMIT} OFFSET ${pageOffset(page)};
`, [companyId, term], page);

// Procesos: código del proceso, ownSerial, código+ownSerial concatenado
// (p.ej. "OT240" para el proceso OT #240), descripción (del proceso, la
// instancia no tiene una propia), tercero relacionado y el valor total del
// proceso (suma de los documentos adjuntos vía "Ecosystem".docs_instances,
// la misma tabla que usa processController.getAttachedDocuments — más
// completa que documents.instance_id, que puede quedar corto). Usa
// idx_process_instance_company_created,
// idx_process_instance_company_ownserial_text e idx_docs_instances_instance_id.
const processTotal = `(
    SELECT coalesce(sum(d.total), 0)
    FROM "Ecosystem".docs_instances di
    JOIN "Ecosystem".documents d ON d.id = di.doc_id AND d.company_id = pi.company_id
    WHERE di.instance_id = pi.id AND pi.status = 'active'
)`;

const searchProcesses = (term, companyId, page = 1, match = 'text') => {
    const reference = match === 'text' ? parseVisibleReference(term) : null;
    const codedReference = reference?.processCode ? reference : null;
    const serialReference = reference && !reference.processCode ? reference : null;
    const exactReference = codedReference || serialReference;
    return runSearch('processes', `
    SELECT pi.id, pi."ownSerial", pi.created_at AT TIME ZONE 'UTC' AS created_at,
           (pi.created_at AT TIME ZONE 'UTC') AT TIME ZONE (${companyTimeZoneSql('$1')}) AS created_at_local,
           ((pi.created_at AT TIME ZONE 'UTC') AT TIME ZONE (${companyTimeZoneSql('$1')}))::date AS business_date,
           ${companyTimeZoneSql('$1')} AS business_time_zone, pi.status,
           p.code AS "processCode", p.name AS "processName", p.description AS "processDescription",
           t.names AS "thirdPartyNames", t."lastNames" AS "thirdPartyLastNames", t.corporative_name AS "thirdPartyCorporateName",
           ${processTotal} AS "totalValue"
    FROM "Process".process_instance pi
    JOIN "Process".processes p ON p.id = pi.process_id
    LEFT JOIN "Ecosystem".thirdparties t ON t.id = pi."thirdParty_id"
    WHERE pi.company_id = $1
      AND (${exactReference ? `pi."ownSerial" = $2${codedReference ? ' AND lower(p.code) = lower($3)' : ''}` : match === 'amount' ? `pi.status = 'active' AND ${processTotal} = $2::numeric` : `
          pi."ownSerial"::text LIKE $2 || '%'
          OR lower(p.code) LIKE '%' || lower($2) || '%'
          OR lower(p.code || pi."ownSerial"::text) LIKE lower($2) || '%'
          OR lower(p.name) LIKE '%' || lower($2) || '%'
          OR lower(coalesce(p.description, '')) LIKE '%' || lower($2) || '%'
          OR strpos(${foldSearchSql('p.name')}, ${foldedTerm}) > 0
          OR strpos(${foldSearchSql('p.description')}, ${foldedTerm}) > 0
          OR lower(coalesce(t.names, '') || ' ' || coalesce(t."lastNames", '')) LIKE '%' || lower($2) || '%'
          OR strpos(${foldedRelatedParty}, ${foldedTerm}) > 0
      `})
    ORDER BY ${match === 'text' && !exactReference ? `
        (${foldSearchSql('p.name')} = ${foldedTerm}) DESC,
        (lower(p.code) = lower($2::text)) DESC,` : ''}
        pi.created_at DESC, pi.id DESC
    LIMIT ${RESULT_LIMIT} OFFSET ${pageOffset(page)};
`, codedReference ? [companyId, codedReference.ownSerial, codedReference.processCode]
        : serialReference ? [companyId, serialReference.ownSerial] : [companyId, term], page);
};

// ─────────────────────────────────────────────────────────────────────────────
// Entrada pública — recibe el texto del input de búsqueda y el contexto de
// sesión (company_id, user_id). Corre en paralelo solo los bloques que el rol
// del usuario tiene habilitados.
// ─────────────────────────────────────────────────────────────────────────────
const searchInApp = async (searchValue, { company_id, user_id, category, page = 1, match = 'text' } = {}) => {
    const term = normalizeTerm(searchValue);
    if (!term || !Number.isSafeInteger(Number(company_id)) || Number(company_id) <= 0) return [];
    if (!['text', 'amount'].includes(match) || (match === 'amount' && !isSearchAmount(term))) return [];

    const permissions = await getSearchPermissions(user_id, company_id);

    const searchers = {
        thirdParties: searchThirdParties,
        accounts: searchAccounts,
        transactions: searchTransactions,
        documents: searchDocuments,
        electronicDocuments: searchElectronicDocuments,
        processes: searchProcesses,
    };

    const requestedCategories = (category ? [category] : Object.keys(searchers))
        .filter(title => match !== 'amount' || AMOUNT_SEARCH_CATEGORIES.includes(title));
    const tasks = requestedCategories
        .filter(title => Object.hasOwn(searchers, title) && permissions[title] === true)
        .map(title => searchers[title](term, company_id, page, match));

    return Promise.all(tasks);
};

export default searchInApp;
