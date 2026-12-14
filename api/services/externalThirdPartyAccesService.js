import { encrypt, useDataBase, withTransaction } from '../app.js';
import { createExternalAccessUserService, resolveExternalKey, verifyPassword } from './externalAccessUserService.js';
import utilsController from '../controllers/utilsController.js';
import nexo360Controller from '../controllers/custom-controllers/nexo360Controller.js';
import { createParameterDocumentService } from './parameterDocumentService.js';

const externalThirdPartyAccesService = {};

// Consulta que lanza si falla (useDataBase convierte los errores en un arreglo).
const query = (sql, params) => withTransaction(client => client.query(sql, params).then(result => result.rows));

externalThirdPartyAccesService.users = createExternalAccessUserService({ query, hashAccessPassword: encrypt });

externalThirdPartyAccesService.registerParamDoc = async info => {
    const service = createParameterDocumentService({
        withTransaction: utilsController.withTransaction,
        registerDocument: utilsController.registerDocument,
        linkDocumentInstances: utilsController.linkDocumentInstances,
        actions: { createCaralNexo360Order: nexo360Controller.createCaralNexo360Order }
    });
    return service.register(info);
};

const asTrimmedString = (value) => typeof value === 'string' ? value.trim() : '';

const normalizeCredentials = (info = {}) => {
    const mail = asTrimmedString(info.mail).toLowerCase();
    const pass = typeof info.pass === 'string' ? info.pass : '';

    if (!mail || !pass.trim()) {
        const error = new Error('Correo y contraseña son obligatorios.');
        error.statusCode = 400;
        throw error;
    }

    return { mail, pass };
};

const normalizeAccessKey = (info = {}) => {
    const companyKey = asTrimmedString(info.company_key);
    const accessKey = asTrimmedString(info.access_key || info.user_key);

    if (!companyKey || !accessKey) {
        const error = new Error('La compañía y la clave de acceso son obligatorias.');
        error.statusCode = 400;
        throw error;
    }

    return { companyKey, accessKey };
};

externalThirdPartyAccesService.logIn = async (info = {}) => {
    const { mail, pass } = normalizeCredentials(info);

    // Primero las personas del portal; si no coincide, el acceso único del tercero.
    const [person] = await query(`
        SELECT u.id, u.password_hash, u.user_key::text AS user_key, c.company_key
        FROM "Ecosystem".external_access_users u
        JOIN "Ecosystem"."externalThirdPatiesAccess" a
            ON a.id = u.access_id AND a.company_id = u.company_id
        JOIN "Ecosystem".companies c ON c.company_id = u.company_id
        WHERE LOWER(u.mail) = $1
          AND u.enabled = true
          AND a.enabled = true
          AND (a.expires_at IS NULL OR a.expires_at > CURRENT_TIMESTAMP)
        LIMIT 1;
    `, [mail]);
    if (person && await verifyPassword(pass, person.password_hash)) {
        await query(`UPDATE "Ecosystem".external_access_users SET last_login_at = now() WHERE id = $1;`, [person.id]);
        return { company_key: person.company_key, user_key: person.user_key };
    }

    const [ok, rows] = await useDataBase(`
        SELECT
            c.company_key,
            a."accesKey"::text AS user_key
        FROM "Ecosystem"."externalThirdPatiesAccess" a
        INNER JOIN "Ecosystem".companies c ON c.company_id = a.company_id
        WHERE LOWER(a.access_mail) = $1
          AND a.access_password = $2
          AND a.enabled = true
          AND (a.expires_at IS NULL OR a.expires_at > CURRENT_TIMESTAMP)
        LIMIT 1;
    `, [mail, encrypt(pass)], 1);

    return ok && rows.length > 0 ? rows[0] : null;
};

externalThirdPartyAccesService.getCompanyInfo = async (info = {}) => {
    const { companyKey, accessKey: receivedKey } = normalizeAccessKey(info);
    const { accessKey } = await resolveExternalKey(query, companyKey, receivedKey);
    const [ok, rows] = await useDataBase(`
        SELECT
            c.*,
            ap.id AS "accountPlanId",
            ap.type AS "accountPlanType",
            cs.config,
            cs.time_zone,
            COALESCE(cs."taxConfig", '{}'::jsonb) AS "taxConfig"
        FROM "Ecosystem"."externalThirdPatiesAccess" a
        INNER JOIN "Ecosystem".companies c ON c.company_id = a.company_id
        LEFT JOIN "Ecosystem".account_plans ap ON c.company_id = ap.company_id
        LEFT JOIN "Ecosystem".company_settings cs ON c.company_id = cs.company_id
        WHERE c.company_key = $1
          AND a."accesKey"::text = $2
          AND a.enabled = true
          AND (a.expires_at IS NULL OR a.expires_at > CURRENT_TIMESTAMP)
        LIMIT 1;
    `, [companyKey, accessKey], 1);

    return ok && rows.length > 0 ? rows[0] : null;
};

externalThirdPartyAccesService.getUserInfo = async (info = {}) => {
    const { companyKey, accessKey: receivedKey } = normalizeAccessKey(info);
    const { accessKey, user } = await resolveExternalKey(query, companyKey, receivedKey);
    const [ok, rows] = await useDataBase(`
        SELECT
            a."thirdParty_id" AS user_id,
            a.responsable,
            -- Rol del responsable interno: lo usan las funciones de proceso
            -- (nextProcessStep compara user_roll vs required_roll) y la delegación
            -- (auth.roleId). El tercero no tiene rol propio.
            uc.role AS role,
            rl.name AS responsable_roll,
            COALESCE(rl.config, '{}'::jsonb) AS responsable_config,
            a.company_id,
            a."accesKey"::text AS user_key,
            a.access_mail AS user_mail,
            t.names AS user_name,
            t.img AS user_img,
            'thirdParty' AS user_roll,
            1 AS user_session,
            COALESCE(a.config, '{}'::jsonb) AS config
        FROM "Ecosystem"."externalThirdPatiesAccess" a
        INNER JOIN "Ecosystem".companies c ON c.company_id = a.company_id
        INNER JOIN "Ecosystem".thirdparties t
            ON t.id = a."thirdParty_id" AND t.company_id = a.company_id
        LEFT JOIN "Ecosystem".users_config uc
            ON uc.user_id = a.responsable AND uc.company_id = a.company_id
        LEFT JOIN "Ecosystem".roles rl
            ON rl.id = uc.role AND rl.company_id = a.company_id
        WHERE c.company_key = $1
          AND a."accesKey"::text = $2
          AND a.enabled = true
          AND (a.expires_at IS NULL OR a.expires_at > CURRENT_TIMESTAMP)
        LIMIT 1;
    `, [companyKey, accessKey], 1);

    if (!ok || rows.length === 0) return null;
    // Una persona nunca recibe la llave del acceso padre, solo la suya.
    return {
        ...rows[0],
        ...(user ? { user_key: receivedKey, user_mail: user.mail } : {}),
        external_user_id: user ? Number(user.id) : null,
        person_name: user?.full_name ?? null,
    };
};

externalThirdPartyAccesService.getParamsDocs = async (info = {}) => {
    // La compañía y el tercero proceden del acceso validado, no de IDs del cliente.
    const access = await externalThirdPartyAccesService.getUserInfo(info);
    if (!access) return null;

    const [ok, rows] = await useDataBase(`
        SELECT d.id, t.name, t.description, t.config
        FROM "Custom"."parametricDocThirdPartyAccess" d
        JOIN "Custom"."docParametricTemplates" t
          ON t.id = d.template_id
         AND (t.company_id = d.company_id OR t.company_id = 0)
        WHERE (d.company_id = $1 OR d.company_id = 0)
          AND (d."thirdParty_id" = $2 OR d."thirdParty_id" IS NULL OR d."thirdParty_id" = 0)
          -- Portal externo: excluir plantillas atadas a un usuario interno (user_id);
          -- esas son de la app (Facturation), no del acceso de terceros.
          AND (d.user_id IS NULL OR d.user_id = 0)
        ORDER BY d.id;
    `, [access.company_id, access.user_id], 1);

    // useDataBase(typeConsult=1) devuelve [false, []] cuando no hay filas: eso NO es un
    // error, es "sin plantillas habilitadas". Solo es error si rows no es un arreglo.
    if (!ok && !Array.isArray(rows)) throw new Error('No fue posible consultar los documentos parametrizados.');
    return Array.isArray(rows) ? rows : [];
};

// Previsualización read-only: dado el company_key (público, presente en el link de
// preview) y el doc_id de un documento ya creado de tipo "JSON Parametrization",
// resuelve la plantilla original (títulos, orden, item-blocks) leyendo el
// paramdoc_id que quedó guardado en el propio specialConfig del documento. No
// requiere access_key porque la ruta de preview no tiene tercero autenticado; el
// alcance se limita a documentos de la compañía dueña del company_key.
externalThirdPartyAccesService.getParamDocTemplate = async (info = {}) => {
    const companyKey = asTrimmedString(info.company_key);
    const docId = asTrimmedString(info.doc_id);
    if (!companyKey || !/^[1-9]\d*$/.test(docId)) {
        const error = new Error('company_key y doc_id son obligatorios y doc_id debe ser un entero válido.');
        error.statusCode = 400;
        throw error;
    }

    const [ok, rows] = await useDataBase(`
        SELECT a.id, t.name, t.description, t.config
        FROM "Ecosystem".documents d
        JOIN "Ecosystem".companies c ON c.company_id = d.company_id
        JOIN "Custom"."parametricDocThirdPartyAccess" a
          ON a.id = COALESCE(
                NULLIF(d."specialConfig"->>'paramdoc_id', ''),
                NULLIF(d."specialConfig"->>'paramDoc_id', '')
             )::bigint
         AND (a.company_id = d.company_id OR a.company_id = 0)
        JOIN "Custom"."docParametricTemplates" t
          ON t.id = a.template_id
         AND (t.company_id = a.company_id OR t.company_id = 0)
        WHERE c.company_key = $1
          AND d.id = $2
          AND d.document_type = 'JSON Parametrization'
        LIMIT 1;
    `, [companyKey, docId], 1);

    if (!ok) return null;
    return rows[0] ?? null;
};

export default externalThirdPartyAccesService;
