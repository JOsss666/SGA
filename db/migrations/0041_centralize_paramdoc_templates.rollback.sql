-- Rollback de 0041_centralize_paramdoc_templates.
-- Solo es seguro ANTES de que el backend consuma las tablas nuevas y de que se
-- creen accesos o plantillas posteriores a la migración. Elimina únicamente lo que
-- 0041 agregó; Custom."externalDocParameters" nunca se tocó.
-- Aplicar con psql --single-transaction.

DROP INDEX IF EXISTS "Custom"."parametricDocAccess_company_idx";

ALTER TABLE "Custom"."parametricDocThirdPartyAccess"
    DROP CONSTRAINT IF EXISTS "parametricDocAccess_template_fkey",
    DROP CONSTRAINT IF EXISTS "parametricDocAccess_user_fkey",
    DROP CONSTRAINT IF EXISTS "parametricDocAccess_thirdParty_fkey";

ALTER TABLE "Custom"."parametricDocThirdPartyAccess"
    ALTER COLUMN id DROP IDENTITY IF EXISTS;

DELETE FROM "Custom"."parametricDocThirdPartyAccess" a
 USING "Custom"."externalDocParameters" o
 WHERE a.id = o.id;

DELETE FROM "Custom"."docParametricTemplates" t
 USING "Custom"."externalDocParameters" o
 WHERE o.id = 5 AND t.company_id = 7
   AND t.config = o.config AND t.name = o.name || ' (portal)';

UPDATE "Custom"."docParametricTemplates" SET company_id = 1 WHERE id IN (2, 3) AND company_id = 7;

DELETE FROM public.schema_migrations WHERE filename = '0041_centralize_paramdoc_templates.sql';
