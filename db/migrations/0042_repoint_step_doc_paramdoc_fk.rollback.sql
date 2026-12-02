-- Rollback de 0042. Falla (sin cambios) si algún paso ya referencia un acceso
-- que no existe en Custom."externalDocParameters".
-- Aplicar con psql -v ON_ERROR_STOP=1 --single-transaction.

SET LOCAL lock_timeout = '5s';

ALTER TABLE "Process".step_doc_realtion
    DROP CONSTRAINT step_doc_realtion_paramdoc_id_fkey,
    ADD CONSTRAINT step_doc_realtion_paramdoc_id_fkey
        FOREIGN KEY (paramdoc_id) REFERENCES "Custom"."externalDocParameters"(id);

COMMENT ON COLUMN "Process".step_doc_realtion.paramdoc_id IS
    'Plantilla de documento parametrizado (Custom."externalDocParameters".id) asociada a este documento del paso. NULL para documentos nativos, que se resuelven por docType.';

DELETE FROM public.schema_migrations WHERE filename = '0042_repoint_step_doc_paramdoc_fk.sql';
