-- Migration: 0042_repoint_step_doc_paramdoc_fk
-- Fecha:     2026-11-28
-- Motivo:    step_doc_realtion.paramdoc_id identifica ahora un acceso de
--            Custom."parametricDocThirdPartyAccess" (conserva los ids antiguos).
-- Regla:     NO es puramente aditiva: reemplaza la llave foránea creada en 0028.
--            No modifica datos ni tablas. Requiere autorización explícita.
-- Rollback:  0042_repoint_step_doc_paramdoc_fk.rollback.sql
-- Aplicar con psql -v ON_ERROR_STOP=1 --single-transaction.

SET LOCAL lock_timeout = '5s';

ALTER TABLE "Process".step_doc_realtion
    DROP CONSTRAINT step_doc_realtion_paramdoc_id_fkey,
    ADD CONSTRAINT step_doc_realtion_paramdoc_id_fkey
        FOREIGN KEY (paramdoc_id) REFERENCES "Custom"."parametricDocThirdPartyAccess"(id);

COMMENT ON COLUMN "Process".step_doc_realtion.paramdoc_id IS
    'Acceso a documento parametrizado (Custom."parametricDocThirdPartyAccess".id) asociado a este documento del paso. NULL para documentos nativos, que se resuelven por docType.';

INSERT INTO public.schema_migrations (filename)
VALUES ('0042_repoint_step_doc_paramdoc_fk.sql') ON CONFLICT DO NOTHING;
