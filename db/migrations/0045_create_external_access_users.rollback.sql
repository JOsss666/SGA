-- Rollback de 0045_create_external_access_users.
-- Solo si las dos tablas están vacías; si tienen datos, conservarlas y dejar de usarlas
-- desde la aplicación. No se ejecuta automáticamente.
-- Aplicar con psql -v ON_ERROR_STOP=1 --single-transaction.

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "Ecosystem".external_access_users)
       OR EXISTS (SELECT 1 FROM "Ecosystem".external_access_audit) THEN
        RAISE EXCEPTION 'Las tablas tienen datos; no se eliminan.';
    END IF;
END $$;

DROP TABLE "Ecosystem".external_access_audit;
DROP TABLE "Ecosystem".external_access_users;
DELETE FROM public.schema_migrations WHERE filename = '0045_create_external_access_users.sql';
