-- Índices para consultas exactas por consecutivo y compañía.
-- Antes de aplicar, verificar respaldo, índices equivalentes y ventana de mantenimiento.
-- CREATE INDEX puede bloquear escrituras durante la creación en tablas grandes.
-- Esta migración no modifica registros. Un fallo antes de COMMIT revierte los índices.
-- Después de COMMIT se pueden conservar los índices aunque se deshabilite la búsqueda.

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS process_instance_company_ownserial_lookup_idx
    ON "Process".process_instance (company_id, "ownSerial");

CREATE INDEX IF NOT EXISTS documents_company_ownserial_lookup_idx
    ON "Ecosystem".documents (company_id, "ownSerial");

COMMIT;
