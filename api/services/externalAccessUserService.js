// Personas que entran a los portales externos con su propia credencial, colgando del
// acceso del tercero. No importa app.js: cada llamador entrega cómo consultar.
// `query(sql, params)` debe devolver un arreglo de filas y lanzar si la consulta falla.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { companyTimeZoneSql } from './businessTimeZoneService.js';

const scryptAsync = promisify(scrypt);
const MIN_PASSWORD_LENGTH = 8;

const fail = (message, statusCode) => { throw Object.assign(new Error(message), { statusCode }); };

export async function hashPassword(password) {
    const salt = randomBytes(16);
    const hash = await scryptAsync(password, salt, 64);
    return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
    const [algorithm, salt, hash] = String(stored ?? '').split('$');
    if (algorithm !== 'scrypt' || !salt || !hash) return false;
    const expected = Buffer.from(hash, 'hex');
    const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), expected.length);
    return timingSafeEqual(actual, expected);
}

// Si la llave es de una persona activa, devuelve la llave del acceso padre para que las
// validaciones existentes (vigencia, compañía, responsable) sigan aplicando. Cualquier
// otra llave se devuelve igual: la de una persona desactivada no coincide con ningún acceso.
export async function resolveExternalKey(query, companyKey, key) {
    const rows = await query(`
        SELECT u.id, u.full_name, u.mail, a."accesKey"::text AS access_key
        FROM "Ecosystem".external_access_users u
        JOIN "Ecosystem"."externalThirdPatiesAccess" a
            ON a.id = u.access_id AND a.company_id = u.company_id
        JOIN "Ecosystem".companies c ON c.company_id = u.company_id
        WHERE c.company_key = $1 AND u.user_key::text = $2 AND u.enabled = true
        LIMIT 1;
    `, [companyKey, key]);
    const user = rows[0];
    return user ? { accessKey: user.access_key, user } : { accessKey: key, user: null };
}

// Registra quién hizo una acción. Recibe la llave tal como llegó del portal.
export async function recordExternalAudit(query, { companyKey, key, action, entityType, entityId = null }) {
    await query(`
        INSERT INTO "Ecosystem".external_access_audit
            (company_id, access_id, external_user_id, action, entity_type, entity_id)
        SELECT a.company_id, a.id, u.id, $3, $4, $5::bigint
        FROM "Ecosystem"."externalThirdPatiesAccess" a
        JOIN "Ecosystem".companies c ON c.company_id = a.company_id
        LEFT JOIN "Ecosystem".external_access_users u
            ON u.access_id = a.id AND u.company_id = a.company_id AND u.user_key::text = $2
        WHERE c.company_key = $1 AND (a."accesKey"::text = $2 OR u.id IS NOT NULL)
        LIMIT 1;
    `, [companyKey, key, action, entityType, entityId]);
}

const positiveId = (value, message) => {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number <= 0) fail(message, 400);
    return number;
};

const validPassword = (password) => {
    if (typeof password !== 'string' || password.trim().length < MIN_PASSWORD_LENGTH) {
        fail(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`, 400);
    }
    return password;
};

const PUBLIC_COLUMNS = 'id, full_name, mail, enabled, created_at, last_login_at';

// Administración desde la aplicación interna. companyId siempre viene de la sesión.
export function createExternalAccessUserService({ query, hashAccessPassword }) {
    const findAccess = async (companyId, thirdPartyId) => (await query(`
        SELECT id, access_mail, enabled,
            (expires_at IS NOT NULL AND expires_at <= CURRENT_TIMESTAMP) AS expired
        FROM "Ecosystem"."externalThirdPatiesAccess"
        WHERE company_id = $1 AND "thirdParty_id" = $2
        LIMIT 1;
    `, [companyId, positiveId(thirdPartyId, 'El tercero no es válido.')]))[0] ?? null;

    const updated = (rows) => rows[0] ?? fail('El usuario no existe en esta compañía.', 404);

    // Usuarios internos que pueden quedar como responsables de un acceso.
    const listResponsibles = (companyId) => query(`
        SELECT user_id AS id, user_name AS name
        FROM "Ecosystem".users
        WHERE company_id = $1 AND status = 'active'
        ORDER BY lower(user_name), user_id;
    `, [companyId]);

    return {
        // Administrar el portal exige el mismo permiso que editar terceros.
        async assertCanEdit({ companyId, actorId, roleId }) {
            // El rol de la sesión en esta compañía (user_company_memberships).
            const rows = await query(`
                SELECT 1
                FROM "Ecosystem".roles r
                WHERE r.company_id = $2
                  AND r.id = COALESCE($3::bigint,
                      (SELECT uc.role FROM "Ecosystem".users_config uc WHERE uc.user_id = $1 LIMIT 1))
                  AND r.config->'access'->'sections'->'thirdparties'->>'can_edit' = 'true'
                LIMIT 1;
            `, [actorId, companyId, roleId ?? null]);
            if (!rows[0]) fail('No tienes permiso para administrar el portal de este tercero.', 403);
        },

        // Acceso general del tercero. Nunca reemplaza uno existente.
        async createAccess({ companyId, thirdPartyId, mail, password, responsibleId, expiresOn }) {
            const thirdParty = positiveId(thirdPartyId, 'El tercero no es válido.');
            const responsible = positiveId(responsibleId, 'Elige un responsable.');
            const email = typeof mail === 'string' ? mail.trim().toLowerCase() : '';
            if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Escribe un correo válido.', 400);
            validPassword(password);
            const date = new Date(`${expiresOn}T00:00:00Z`);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn ?? '') || Number.isNaN(date.getTime())
                || date.toISOString().slice(0, 10) !== expiresOn) fail('Elige la fecha de vencimiento.', 400);

            const [party] = await query(`
                SELECT type FROM "Ecosystem".thirdparties WHERE id = $1 AND company_id = $2 LIMIT 1;
            `, [thirdParty, companyId]);
            if (!party) fail('El tercero no pertenece a la compañía.', 404);
            if (!['client', 'supplier', 'both'].includes(party.type)) {
                fail('Solo los clientes y proveedores pueden tener acceso a un portal.', 422);
            }
            if (!(await listResponsibles(companyId)).some(user => Number(user.id) === responsible)) {
                fail('El responsable debe ser un usuario activo de la compañía.', 422);
            }

            // Permisos: el rol Proveedor o Cliente de la compañía; si no existe, los
            // del último acceso entregado.
            const [template] = await query(`
                SELECT config FROM (
                    SELECT config, 1 AS priority, 0::bigint AS recent
                    FROM "Ecosystem".roles WHERE company_id = $1 AND name = $2
                    UNION ALL
                    SELECT config, 2, id FROM "Ecosystem"."externalThirdPatiesAccess"
                    WHERE company_id = $1 AND config ? 'access'
                ) options
                WHERE config ? 'access'
                ORDER BY priority, recent DESC
                LIMIT 1;
            `, [companyId, party.type === 'supplier' ? 'Proveedor' : 'Cliente']);
            if (!template) fail('Crea primero un rol "Cliente" o "Proveedor" con los permisos del portal.', 422);

            try {
                // El acceso vence al terminar ese día en la zona de la compañía.
                const [created] = await query(`
                    WITH limits AS (
                        SELECT ((($6::date + 1)::timestamp) AT TIME ZONE (${companyTimeZoneSql('$1')})) AS expires
                    )
                    INSERT INTO "Ecosystem"."externalThirdPatiesAccess"
                        (company_id, "thirdParty_id", responsable, access_mail, access_password, expires_at, config)
                    SELECT $1, $2, $3, $4, $5, limits.expires AT TIME ZONE 'UTC', $7::jsonb
                    FROM limits
                    WHERE limits.expires > CURRENT_TIMESTAMP
                    ON CONFLICT (company_id, "thirdParty_id") DO NOTHING
                    RETURNING id, access_mail, enabled;
                `, [companyId, thirdParty, responsible, email, hashAccessPassword(password), expiresOn,
                    JSON.stringify(template.config)]);
                if (!created) {
                    if (await findAccess(companyId, thirdParty)) fail('Este tercero ya tiene acceso al portal.', 409);
                    fail('La fecha de vencimiento debe ser hoy o posterior.', 400);
                }
                return created;
            } catch (error) {
                if (error.code === '23505') fail('Ese correo y contraseña ya pertenecen a otro acceso.', 409);
                throw error;
            }
        },

        async list({ companyId, thirdPartyId, actorId }) {
            const access = await findAccess(companyId, thirdPartyId);
            const responsibles = await listResponsibles(companyId);
            const base = { responsibles, currentUserId: actorId ?? null };
            if (!access) return { ...base, access: null, users: [] };
            const users = await query(`
                SELECT ${PUBLIC_COLUMNS}
                FROM "Ecosystem".external_access_users
                WHERE company_id = $1 AND access_id = $2
                ORDER BY lower(full_name), id;
            `, [companyId, access.id]);
            return { ...base, access, users };
        },

        async create({ companyId, thirdPartyId, fullName, mail, password, actorId }) {
            const name = typeof fullName === 'string' ? fullName.trim() : '';
            const email = typeof mail === 'string' ? mail.trim().toLowerCase() : '';
            if (!name) fail('Escribe el nombre de la persona.', 400);
            if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Escribe un correo válido.', 400);
            validPassword(password);

            const access = await findAccess(companyId, thirdPartyId);
            if (!access) fail('Este tercero todavía no tiene acceso al portal.', 404);

            try {
                return (await query(`
                    INSERT INTO "Ecosystem".external_access_users
                        (company_id, access_id, full_name, mail, password_hash, created_by)
                    VALUES ($1, $2, $3, $4, $5, $6)
                    RETURNING ${PUBLIC_COLUMNS};
                `, [companyId, access.id, name, email, await hashPassword(password), actorId ?? null]))[0];
            } catch (error) {
                if (error.code === '23505') fail('Ese correo ya está registrado en el portal.', 409);
                throw error;
            }
        },

        // Cambiar el estado renueva la llave: los enlaces entregados antes dejan de servir.
        async setEnabled({ companyId, userId, enabled }) {
            if (typeof enabled !== 'boolean') fail('El estado no es válido.', 400);
            return updated(await query(`
                UPDATE "Ecosystem".external_access_users
                SET enabled = $3, user_key = gen_random_uuid(), updated_at = now()
                WHERE company_id = $1 AND id = $2
                RETURNING ${PUBLIC_COLUMNS};
            `, [companyId, positiveId(userId, 'El usuario no es válido.'), enabled]));
        },

        async resetPassword({ companyId, userId, password }) {
            const id = positiveId(userId, 'El usuario no es válido.');
            const hash = await hashPassword(validPassword(password));
            return updated(await query(`
                UPDATE "Ecosystem".external_access_users
                SET password_hash = $3, user_key = gen_random_uuid(), updated_at = now()
                WHERE company_id = $1 AND id = $2
                RETURNING ${PUBLIC_COLUMNS};
            `, [companyId, id, hash]));
        },

        // Eliminación definitiva pedida desde la interfaz. El historial de auditoría
        // no tiene llave foránea y se conserva con el id de la persona.
        async remove({ companyId, userId }) {
            return updated(await query(`
                DELETE FROM "Ecosystem".external_access_users
                WHERE company_id = $1 AND id = $2
                RETURNING ${PUBLIC_COLUMNS};
            `, [companyId, positiveId(userId, 'El usuario no es válido.')]));
        }
    };
}
