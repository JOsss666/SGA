-- Rollback de 0043. Aborta si ya hay datos, para no perder agrupaciones.
-- Aplicar con psql -v ON_ERROR_STOP=1 --single-transaction.

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "Inventory".preset_movements) THEN
        RAISE EXCEPTION 'preset_movements tiene datos; rollback abortado';
    END IF;
END $$;

DROP TABLE "Inventory".preset_movement_lines;
DROP TABLE "Inventory".preset_movements;

DELETE FROM public.schema_migrations WHERE filename = '0043_create_preset_movements.sql';
