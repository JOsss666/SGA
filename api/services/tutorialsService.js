import { companyTimeZoneSql } from './businessTimeZoneService.js';

// Reglas del catálogo de tutoriales. Cada función recibe `client` (cualquier objeto
// con `.query`). Las escrituras deben llamarse dentro de una transacción abierta.
// Los tutoriales no se eliminan: se retiran con status 'inactive' o 'archived'.

export const TUTORIAL_STATUSES = Object.freeze(['draft', 'active', 'inactive', 'archived']);
export const TUTORIAL_FORMATS = Object.freeze(['long', 'short', 'document']);

const ORDERS = Object.freeze({
    manual: 't.is_featured DESC, t.sort_order, t.created_at DESC, t.id DESC',
    recent: 't.created_at DESC, t.id DESC',
    popular: 't.view_count DESC, t.sort_order, t.id DESC'
});

function fail(message, statusCode = 400) {
    throw Object.assign(new Error(message), { statusCode });
}

function id(value, field) {
    const valid = (typeof value === 'string' || Number.isSafeInteger(value))
        && /^[1-9]\d{0,17}$/.test(String(value));
    if (!valid) fail(`${field} no es válido.`);
    return String(value);
}

function text(value, field, { max, required = false }) {
    if (typeof value !== 'string') fail(`${field} debe ser texto.`);
    const clean = value.trim();
    if (required && !clean) fail(`${field} es obligatorio.`);
    if (clean.length > max) fail(`${field} no puede superar ${max} caracteres.`);
    return clean;
}

function bool(value, field) {
    if (typeof value !== 'boolean') fail(`${field} debe ser verdadero o falso.`);
    return value;
}

function oneOf(value, allowed, field) {
    if (!allowed.includes(value)) fail(`${field} debe ser uno de: ${allowed.join(', ')}.`);
    return value;
}

function integer(value, field, { min = 0, max = 2147483647 } = {}) {
    if (!Number.isInteger(value) || value < min || value > max) fail(`${field} no es válido.`);
    return value;
}

// Solo http(s): la URL se abre en el navegador de otros usuarios.
function webUrl(value, field) {
    const clean = text(value, field, { max: 5000 });
    if (!clean) return '';
    let parsed;
    try { parsed = new URL(clean); } catch { fail(`${field} no es una URL válida.`); }
    if (!['http:', 'https:'].includes(parsed.protocol)) fail(`${field} debe iniciar con http o https.`);
    return clean;
}

export function normalizeKeywords(value) {
    if (!Array.isArray(value)) fail('keywords debe ser una lista.');
    const keywords = [...new Set(value
        .map(item => text(item, 'keywords', { max: 60 }).toLowerCase().replace(/\s+/g, ' '))
        .filter(Boolean))];
    if (keywords.length > 30) fail('keywords admite máximo 30 palabras.');
    return keywords;
}

export function slugify(value) {
    return String(value).normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function categoryIds(value) {
    if (!Array.isArray(value)) fail('category_ids debe ser una lista.');
    const ids = [...new Set(value.map(item => id(item, 'category_ids')))];
    if (ids.length > 20) fail('category_ids admite máximo 20 categorías.');
    return ids;
}

const FIELDS = {
    name: value => text(value, 'name', { max: 500, required: true }),
    description: value => text(value, 'description', { max: 2000, required: true }),
    url: value => webUrl(value, 'url'),
    thumbnail_url: value => webUrl(value, 'thumbnail_url'),
    company_id: value => (value === null ? null : id(value, 'company_id')),
    exclusive: value => bool(value, 'exclusive'),
    status: value => oneOf(value, TUTORIAL_STATUSES, 'status'),
    is_visible: value => bool(value, 'is_visible'),
    keywords: normalizeKeywords,
    format: value => oneOf(value, TUTORIAL_FORMATS, 'format'),
    duration_seconds: value => (value === null ? null : integer(value, 'duration_seconds')),
    is_featured: value => bool(value, 'is_featured'),
    sort_order: value => integer(value, 'sort_order', { min: -2147483648 })
};

const DEFAULTS = {
    url: '', thumbnail_url: '', company_id: null, exclusive: false, status: 'draft',
    is_visible: false, keywords: [], format: 'long', duration_seconds: null,
    is_featured: false, sort_order: 0
};

// Solo toma las columnas conocidas; view_count y fechas no son editables.
function readFields(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) fail('Faltan los datos del tutorial.');
    const result = {};
    for (const [field, parse] of Object.entries(FIELDS)) {
        if (data[field] !== undefined) result[field] = parse(data[field]);
    }
    return result;
}

function assertConsistent(tutorial) {
    if (tutorial.exclusive && !tutorial.company_id) fail('Un tutorial exclusivo requiere company_id.');
    if (tutorial.status === 'active' && !tutorial.url) fail('Un tutorial activo requiere url.');
}

// created_at/updated_at de tutorials son columnas legacy sin zona con valores UTC.
function selectTutorials(zonePlaceholder) {
    const zone = companyTimeZoneSql(zonePlaceholder);
    return `
        SELECT t.id, t.name, t.description, t.url, t.thumbnail_url, t.company_id, t.exclusive,
               t.status, t.is_visible, t.keywords, t.format, t.duration_seconds, t.is_featured,
               t.sort_order, t.view_count,
               t.created_at AT TIME ZONE 'UTC' AS created_at,
               t.updated_at AT TIME ZONE 'UTC' AS updated_at,
               to_char((t.created_at AT TIME ZONE 'UTC') AT TIME ZONE (${zone}), 'YYYY-MM-DD"T"HH24:MI:SS') AS created_at_local,
               to_char((t.created_at AT TIME ZONE 'UTC') AT TIME ZONE (${zone}), 'YYYY-MM-DD') AS business_date,
               ${zone} AS business_time_zone,
               COALESCE((
                   SELECT json_agg(json_build_object('id', c.id, 'name', c.name, 'slug', c.slug)
                                   ORDER BY c.sort_order, c.name)
                   FROM public.tutorial_category_links l
                   JOIN public.tutorial_categories c ON c.id = l.category_id
                   WHERE l.tutorial_id = t.id
               ), '[]'::json) AS categories`;
}

// Regla única de visibilidad para usuarios finales.
const visibleTo = placeholder =>
    `t.status = 'active' AND t.is_visible AND (NOT t.exclusive OR t.company_id = ${placeholder})`;

async function list(client, companyId, filters, { admin }) {
    const values = [companyId];
    const where = [];
    const add = value => `$${values.push(value)}`;
    let rank = '';

    if (!admin) {
        where.push(visibleTo('$1'));
    } else {
        if (filters.status !== undefined) where.push(`t.status = ${add(oneOf(filters.status, TUTORIAL_STATUSES, 'status'))}`);
        if (filters.is_visible !== undefined) where.push(`t.is_visible = ${add(bool(filters.is_visible, 'is_visible'))}`);
    }
    if (filters.format !== undefined) where.push(`t.format = ${add(oneOf(filters.format, TUTORIAL_FORMATS, 'format'))}`);
    if (filters.featured !== undefined) where.push(`t.is_featured = ${add(bool(filters.featured, 'featured'))}`);

    if (filters.category_ids !== undefined) {
        const ids = categoryIds(filters.category_ids);
        if (ids.length) {
            where.push(`EXISTS (
                SELECT 1 FROM public.tutorial_category_links l
                JOIN public.tutorial_categories c ON c.id = l.category_id
                WHERE l.tutorial_id = t.id AND l.category_id = ANY(${add(ids)}::bigint[])
                ${admin ? '' : 'AND c.is_active'})`);
        }
    }

    if (filters.keywords !== undefined) {
        const keywords = normalizeKeywords(filters.keywords);
        if (keywords.length) {
            // Coincide con cualquiera de las palabras clave elegidas, sin importar tildes.
            where.push(`EXISTS (
                SELECT 1 FROM unnest(t.keywords) AS k
                WHERE public.tutorials_normalize(k) IN (
                    SELECT public.tutorials_normalize(w) FROM unnest(${add(keywords)}::text[]) AS w))`);
        }
    }

    const search = filters.search === undefined ? '' : text(filters.search, 'search', { max: 200 });
    if (search) {
        const words = slugify(search).split('-').filter(Boolean).slice(0, 10);
        if (!words.length) return { tutorials: [], total: 0 };
        const query = `websearch_to_tsquery('pg_catalog.spanish', public.tutorials_normalize(${add(search)}))`;
        const patterns = add(words.map(word => `%${word}%`));
        // Texto completo (variantes de la palabra) o fragmentos mientras se escribe,
        // en nombre, palabras clave y temática.
        where.push(`(t.search_vector @@ ${query}
            OR public.tutorials_normalize(t.name || ' ' || array_to_string(t.keywords, ' ') || ' ' || COALESCE((
                SELECT string_agg(c.name, ' ') FROM public.tutorial_category_links l
                JOIN public.tutorial_categories c ON c.id = l.category_id
                WHERE l.tutorial_id = t.id AND c.is_active), '')) LIKE ALL(${patterns}::text[]))`);
        rank = `ts_rank(t.search_vector, ${query}) DESC, `;
    }

    const order = filters.order === undefined ? null : oneOf(filters.order, Object.keys(ORDERS), 'order');
    const limit = filters.limit === undefined ? 24 : integer(filters.limit, 'limit', { min: 1, max: 100 });
    const offset = filters.offset === undefined ? 0 : integer(filters.offset, 'offset');
    const orderBy = order ? ORDERS[order] : `${rank}${ORDERS.manual}`;

    const result = await client.query(`
        ${selectTutorials('$1')}, count(*) OVER () AS total_count
        FROM public.tutorials t
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY ${orderBy}
        LIMIT ${add(limit)} OFFSET ${add(offset)}`, values);

    const total = Number(result.rows[0]?.total_count ?? 0);
    return { tutorials: result.rows.map(({ total_count, ...row }) => row), total };
}

async function getOne(client, companyId, tutorialId, { admin }) {
    const values = [companyId, id(tutorialId, 'id')];
    const result = await client.query(`
        ${selectTutorials('$1')}
        FROM public.tutorials t
        WHERE t.id = $2 ${admin ? '' : `AND ${visibleTo('$1')}`}`, values);
    if (!result.rows[0]) fail('El tutorial no existe o no está disponible.', 404);
    return result.rows[0];
}

async function replaceCategories(client, tutorialId, ids) {
    if (ids.length) {
        const found = await client.query(
            'SELECT id FROM public.tutorial_categories WHERE id = ANY($1::bigint[])', [ids]);
        if (found.rows.length !== ids.length) fail('Alguna categoría no existe.');
    }
    await client.query(
        'DELETE FROM public.tutorial_category_links WHERE tutorial_id = $1 AND NOT (category_id = ANY($2::bigint[]))',
        [tutorialId, ids]);
    if (ids.length) {
        await client.query(`
            INSERT INTO public.tutorial_category_links (tutorial_id, category_id)
            SELECT $1, unnest($2::bigint[])
            ON CONFLICT DO NOTHING`, [tutorialId, ids]);
    }
}

function translateDbError(error) {
    if (error?.code === '23503' && error.constraint === 'tutorials_company_fk') fail('La compañía indicada no existe.');
    if (error?.code === '23505' && error.constraint === 'tutorial_categories_slug_key') fail('Ya existe una categoría con ese nombre.', 409);
    throw error;
}

export const tutorialsService = {
    list: (client, { companyId, filters = {} }) =>
        list(client, id(companyId, 'company_id'), filters, { admin: false }),

    adminList: (client, { companyId, filters = {} }) =>
        list(client, id(companyId, 'company_id'), filters, { admin: true }),

    get: (client, { companyId, tutorialId }) =>
        getOne(client, id(companyId, 'company_id'), tutorialId, { admin: false }),

    async registerView(client, { companyId, tutorialId }) {
        const result = await client.query(`
            UPDATE public.tutorials t SET view_count = view_count + 1
            WHERE t.id = $2 AND ${visibleTo('$1')}
            RETURNING t.id, t.view_count`,
        [id(companyId, 'company_id'), id(tutorialId, 'id')]);
        if (!result.rows[0]) fail('El tutorial no existe o no está disponible.', 404);
        return result.rows[0];
    },

    async listCategories(client, { includeInactive = false } = {}) {
        const result = await client.query(`
            SELECT id, name, slug, description, sort_order, is_active
            FROM public.tutorial_categories
            ${includeInactive ? '' : 'WHERE is_active'}
            ORDER BY sort_order, name`);
        return result.rows;
    },

    // Palabras clave de los tutoriales que la compañía puede ver, más usadas primero.
    async listKeywords(client, { companyId }) {
        const result = await client.query(`
            SELECT k AS keyword, count(*)::int AS total
            FROM public.tutorials t CROSS JOIN LATERAL unnest(t.keywords) AS k
            WHERE ${visibleTo('$1')}
            GROUP BY k
            ORDER BY total DESC, k
            LIMIT 100`, [id(companyId, 'company_id')]);
        return result.rows;
    },

    async create(client, { companyId, data }) {
        const actorCompanyId = id(companyId, 'company_id');
        const fields = readFields(data);
        if (fields.name === undefined) fail('name es obligatorio.');
        if (fields.description === undefined) fail('description es obligatorio.');
        const tutorial = { ...DEFAULTS, ...fields };
        assertConsistent(tutorial);
        const ids = data.category_ids === undefined ? [] : categoryIds(data.category_ids);

        const columns = Object.keys(tutorial);
        const result = await client.query(`
            INSERT INTO public.tutorials (${columns.join(', ')})
            VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')})
            RETURNING id`, columns.map(column => tutorial[column])).catch(translateDbError);
        const tutorialId = result.rows[0].id;
        await replaceCategories(client, tutorialId, ids);
        return getOne(client, actorCompanyId, tutorialId, { admin: true });
    },

    // Actualización parcial: solo cambian los campos enviados.
    async update(client, { companyId, tutorialId, data }) {
        const actorCompanyId = id(companyId, 'company_id');
        const targetId = id(tutorialId, 'id');
        const fields = readFields(data);
        const ids = data.category_ids === undefined ? null : categoryIds(data.category_ids);
        const columns = Object.keys(fields);
        if (!columns.length && ids === null) fail('No se enviaron cambios.');

        const current = await client.query('SELECT * FROM public.tutorials WHERE id = $1 FOR UPDATE', [targetId]);
        if (!current.rows[0]) fail('El tutorial no existe.', 404);
        assertConsistent({ ...current.rows[0], ...fields });

        if (columns.length) {
            await client.query(`
                UPDATE public.tutorials
                SET ${columns.map((column, index) => `${column} = $${index + 2}`).join(', ')}
                WHERE id = $1`, [targetId, ...columns.map(column => fields[column])]).catch(translateDbError);
        }
        if (ids !== null) {
            await replaceCategories(client, targetId, ids);
            // Cambiar temáticas también es una edición del tutorial.
            await client.query(
                `UPDATE public.tutorials SET updated_at = now() AT TIME ZONE 'UTC' WHERE id = $1`, [targetId]);
        }
        return getOne(client, actorCompanyId, targetId, { admin: true });
    },

    async createCategory(client, { data }) {
        const name = text(data?.name, 'name', { max: 120, required: true });
        const slug = slugify(name);
        if (!slug) fail('name debe incluir letras o números.');
        const description = data.description === undefined ? '' : text(data.description, 'description', { max: 500 });
        const sortOrder = data.sort_order === undefined ? 0 : integer(data.sort_order, 'sort_order');
        const result = await client.query(`
            INSERT INTO public.tutorial_categories (name, slug, description, sort_order)
            VALUES ($1, $2, $3, $4)
            RETURNING id, name, slug, description, sort_order, is_active`,
        [name, slug, description, sortOrder]).catch(translateDbError);
        return result.rows[0];
    },

    // El slug no cambia al renombrar, para no romper enlaces o filtros guardados.
    async updateCategory(client, { categoryId, data }) {
        const targetId = id(categoryId, 'id');
        const parsers = {
            name: value => text(value, 'name', { max: 120, required: true }),
            description: value => text(value, 'description', { max: 500 }),
            sort_order: value => integer(value, 'sort_order'),
            is_active: value => bool(value, 'is_active')
        };
        const columns = Object.keys(parsers).filter(column => data?.[column] !== undefined);
        if (!columns.length) fail('No se enviaron cambios.');
        const result = await client.query(`
            UPDATE public.tutorial_categories
            SET ${columns.map((column, index) => `${column} = $${index + 2}`).join(', ')}, updated_at = now()
            WHERE id = $1
            RETURNING id, name, slug, description, sort_order, is_active`,
        [targetId, ...columns.map(column => parsers[column](data[column]))]);
        if (!result.rows[0]) fail('La categoría no existe.', 404);
        return result.rows[0];
    }
};
