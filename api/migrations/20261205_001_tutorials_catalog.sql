-- Migración aditiva: catálogo de tutoriales de SGA.
--
-- Parte de la tabla public.tutorials ya existente (creada a mano) y le agrega
-- estado, visibilidad, categorías, palabras clave y búsqueda. No elimina,
-- renombra ni cambia el tipo de nada, y no ejecuta UPDATE ni DELETE.
--
-- Nota: tutorials.created_at / updated_at son `timestamp without time zone`
-- (legacy). El servidor trabaja en UTC, así que deben leerse con
-- `AT TIME ZONE 'UTC'`. Las columnas nuevas de fecha ya son timestamptz.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- 1) Funciones de búsqueda: minúsculas y sin tildes, sin requerir extensiones.
CREATE OR REPLACE FUNCTION public.tutorials_normalize(value text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT translate(lower(coalesce(value, '')), 'áàäâéèëêíìïîóòöôúùüûñÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛÑ',
                                                 'aaaaeeeeiiiioooouuuunaaaaeeeeiiiioooouuuun')
$$;

-- plpgsql para que PostgreSQL respete IMMUTABLE en la columna generada.
-- Peso A: nombre. Peso B: palabras clave. Peso C: descripción.
CREATE OR REPLACE FUNCTION public.tutorials_search_vector(p_name text, p_keywords text[], p_description text)
RETURNS tsvector
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE
AS $$
BEGIN
    RETURN setweight(to_tsvector('pg_catalog.spanish'::regconfig, public.tutorials_normalize(p_name)), 'A')
        || setweight(to_tsvector('pg_catalog.spanish'::regconfig, public.tutorials_normalize(array_to_string(p_keywords, ' '))), 'B')
        || setweight(to_tsvector('pg_catalog.spanish'::regconfig, public.tutorials_normalize(p_description)), 'C');
END
$$;

-- 2) Columnas nuevas en tutorials.
-- status e is_visible se agregan con DEFAULT "publicado" para que los
-- tutoriales ya cargados queden activos y visibles; en el paso 3 el valor por
-- defecto pasa a borrador/oculto para los nuevos.
ALTER TABLE public.tutorials
    ADD COLUMN IF NOT EXISTS status           varchar(20)  NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS is_visible       boolean      NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS keywords         text[]       NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS format           varchar(20)  NOT NULL DEFAULT 'long',
    ADD COLUMN IF NOT EXISTS thumbnail_url    varchar(5000) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS duration_seconds integer,
    ADD COLUMN IF NOT EXISTS is_featured      boolean      NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS sort_order       integer      NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS view_count       bigint       NOT NULL DEFAULT 0;

ALTER TABLE public.tutorials
    ADD COLUMN IF NOT EXISTS search_vector tsvector
        GENERATED ALWAYS AS (public.tutorials_search_vector(name::text, keywords, description::text)) STORED;

-- 3) Los tutoriales nuevos nacen como borrador y ocultos.
ALTER TABLE public.tutorials
    ALTER COLUMN status SET DEFAULT 'draft',
    ALTER COLUMN is_visible SET DEFAULT false;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tutorials'::regclass AND conname = 'tutorials_status_check') THEN
        ALTER TABLE public.tutorials ADD CONSTRAINT tutorials_status_check
            CHECK (status IN ('draft', 'active', 'inactive', 'archived'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tutorials'::regclass AND conname = 'tutorials_format_check') THEN
        ALTER TABLE public.tutorials ADD CONSTRAINT tutorials_format_check
            CHECK (format IN ('long', 'short', 'document'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tutorials'::regclass AND conname = 'tutorials_counters_check') THEN
        ALTER TABLE public.tutorials ADD CONSTRAINT tutorials_counters_check
            CHECK (view_count >= 0 AND (duration_seconds IS NULL OR duration_seconds >= 0));
    END IF;
    -- Un tutorial exclusivo necesita saber de qué compañía es.
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tutorials'::regclass AND conname = 'tutorials_exclusive_company_check') THEN
        ALTER TABLE public.tutorials ADD CONSTRAINT tutorials_exclusive_company_check
            CHECK (NOT exclusive OR company_id IS NOT NULL);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tutorials'::regclass AND conname = 'tutorials_company_fk') THEN
        ALTER TABLE public.tutorials ADD CONSTRAINT tutorials_company_fk
            FOREIGN KEY (company_id) REFERENCES "Ecosystem".companies (company_id);
    END IF;
END
$$;

-- 4) updated_at automático (en UTC, igual que los valores existentes).
CREATE OR REPLACE FUNCTION public.tutorials_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    -- Sumar una reproducción no cuenta como edición del tutorial.
    IF (to_jsonb(NEW) - 'view_count' - 'search_vector' - 'updated_at')
       IS DISTINCT FROM (to_jsonb(OLD) - 'view_count' - 'search_vector' - 'updated_at') THEN
        NEW.updated_at := now() AT TIME ZONE 'UTC';
    END IF;
    RETURN NEW;
END
$$;

CREATE OR REPLACE TRIGGER trg_tutorials_updated_at
    BEFORE UPDATE ON public.tutorials
    FOR EACH ROW EXECUTE FUNCTION public.tutorials_touch_updated_at();

-- 5) Categorías (temáticas) y relación muchos a muchos.
CREATE TABLE IF NOT EXISTS public.tutorial_categories (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        varchar(120)  NOT NULL,
    slug        varchar(140)  NOT NULL,
    description varchar(500)  NOT NULL DEFAULT '',
    sort_order  integer       NOT NULL DEFAULT 0,
    is_active   boolean       NOT NULL DEFAULT true,
    created_at  timestamptz   NOT NULL DEFAULT now(),
    updated_at  timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT tutorial_categories_slug_key UNIQUE (slug)
);

CREATE TABLE IF NOT EXISTS public.tutorial_category_links (
    tutorial_id bigint NOT NULL REFERENCES public.tutorials (id) ON DELETE CASCADE,
    category_id bigint NOT NULL REFERENCES public.tutorial_categories (id),
    CONSTRAINT tutorial_category_links_pkey PRIMARY KEY (tutorial_id, category_id)
);

INSERT INTO public.tutorial_categories (name, slug, description, sort_order) VALUES
    ('Primeros pasos',           'primeros-pasos',           'Introducción y configuración inicial de SGA 360', 10),
    ('Facturación',              'facturacion',              'Ventas, documentos, caja y facturación electrónica', 20),
    ('Inventario',               'inventario',               'Productos, bodegas y movimientos', 30),
    ('Contabilidad',             'contabilidad',             'Plan de cuentas, comprobantes y reportes', 40),
    ('Tesorería',                'tesoreria',                'Cajas, bancos, cartera y pagos', 50),
    ('Compras',                  'compras',                  'Proveedores, compras y retenciones', 60),
    ('Procesos',                 'procesos',                 'Flujos de trabajo y seguimiento', 70),
    ('Administración',           'administracion',           'Usuarios, permisos y configuración de la compañía', 80)
ON CONFLICT (slug) DO NOTHING;

-- 6) Índices para listar, filtrar por temática y buscar.
CREATE INDEX IF NOT EXISTS tutorials_published_idx
    ON public.tutorials (sort_order, id) WHERE status = 'active' AND is_visible;
CREATE INDEX IF NOT EXISTS tutorials_company_idx
    ON public.tutorials (company_id) WHERE company_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS tutorials_keywords_idx
    ON public.tutorials USING gin (keywords);
CREATE INDEX IF NOT EXISTS tutorials_search_idx
    ON public.tutorials USING gin (search_vector);
CREATE INDEX IF NOT EXISTS tutorial_category_links_category_idx
    ON public.tutorial_category_links (category_id);

COMMIT;

-- Reversión: no se incluye ejecutable porque implica DROP. Como el cambio es
-- aditivo, los consumidores anteriores siguen funcionando sin revertirlo.
