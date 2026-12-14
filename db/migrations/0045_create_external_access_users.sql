-- Migration: 0045_create_external_access_users
-- Fecha:     2026-12-12
-- Motivo:    varios usuarios por tercero en los portales de clientes y proveedores,
--            y registro de qué persona hizo cada acción.
-- Regla:     solo aditiva; crea dos tablas nuevas y no escribe ni altera filas existentes.
-- Rollback:  0045_create_external_access_users.rollback.sql (solo con las tablas vacías)
-- Aplicar con psql -v ON_ERROR_STOP=1 --single-transaction.

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE IF NOT EXISTS "Ecosystem".external_access_users (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    company_id     bigint NOT NULL,
    -- Acceso del tercero del que cuelga la persona (vigencia, permisos y responsable).
    access_id      bigint NOT NULL REFERENCES "Ecosystem"."externalThirdPatiesAccess" (id) ON DELETE CASCADE,
    full_name      text NOT NULL CHECK (btrim(full_name) <> ''),
    mail           character varying(254) NOT NULL CHECK (btrim(mail) <> ''),
    password_hash  text NOT NULL,
    user_key       uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    enabled        boolean NOT NULL DEFAULT true,
    created_by     bigint,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    last_login_at  timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS external_access_users_mail_uidx
    ON "Ecosystem".external_access_users (lower(mail));
CREATE INDEX IF NOT EXISTS external_access_users_access_idx
    ON "Ecosystem".external_access_users (company_id, access_id);

-- Histórico de acciones hechas desde los portales. Sin llaves foráneas para que
-- el registro sobreviva aunque cambie o desaparezca el acceso.
CREATE TABLE IF NOT EXISTS "Ecosystem".external_access_audit (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    company_id        bigint NOT NULL,
    access_id         bigint NOT NULL,
    -- NULL: la acción se hizo con el acceso antiguo del tercero.
    external_user_id  bigint,
    action            text NOT NULL,
    entity_type       text NOT NULL,
    entity_id         bigint,
    created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS external_access_audit_entity_idx
    ON "Ecosystem".external_access_audit (company_id, entity_type, entity_id);
CREATE INDEX IF NOT EXISTS external_access_audit_access_idx
    ON "Ecosystem".external_access_audit (company_id, access_id, created_at DESC);

INSERT INTO public.schema_migrations (filename)
VALUES ('0045_create_external_access_users.sql') ON CONFLICT DO NOTHING;
