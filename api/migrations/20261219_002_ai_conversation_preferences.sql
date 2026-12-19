-- Preferencias y eliminación lógica de conversaciones.
-- Requiere ai.conversations. Aplicar con respaldo y en el entorno previsto.
-- La eliminación lógica conserva mensajes y ejecuciones para auditoría.
-- Reversión antes de COMMIT: ROLLBACK. Después, deshabilitar la función y
-- conservar las columnas hasta definir una reversión autorizada.

BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE ai.conversations
    ADD COLUMN IF NOT EXISTS pinned_at timestamptz,
    ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS conversations_owner_pinned_idx
    ON ai.conversations (company_id, user_id, status, pinned_at DESC NULLS LAST, last_message_at DESC NULLS LAST, id DESC)
    WHERE deleted_at IS NULL;

COMMIT;
