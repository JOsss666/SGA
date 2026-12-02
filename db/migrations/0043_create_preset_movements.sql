-- Migration: 0043_create_preset_movements
-- Fecha:     2026-11-30
-- Motivo:    conservar a qué línea de preset pertenece cada ítem de un documento,
--            para facturar/entregar por preset.
-- Regla:     solo aditiva; no altera services_movement, documents ni presets.
-- Rollback:  0043_create_preset_movements.rollback.sql (solo con las tablas vacías)
-- Fórmula:   services_movement.units = component_units * quantity * factor
--            (calc_basis = 'fixed' no se multiplica por quantity).
-- Aplicar con psql -v ON_ERROR_STOP=1 --single-transaction.

SET LOCAL lock_timeout = '5s';

CREATE TABLE "Inventory".preset_movements (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    company_id   bigint NOT NULL REFERENCES "Ecosystem".companies(company_id) ON DELETE CASCADE,
    -- CASCADE: los flujos actuales que eliminan documentos no deben quedar bloqueados.
    doc_id       bigint NOT NULL REFERENCES "Ecosystem".documents(id) ON DELETE CASCADE,
    -- Si el preset se elimina, el histórico conserva preset_name.
    preset_id    bigint REFERENCES "Inventory".presets(id) ON DELETE SET NULL,
    preset_name  text NOT NULL,
    quantity     numeric NOT NULL CHECK (quantity > 0),
    parameters   jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(parameters) = 'object'),
    description  text,
    source_preset_movement_id bigint REFERENCES "Inventory".preset_movements(id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX preset_movements_company_doc_idx
    ON "Inventory".preset_movements (company_id, doc_id);
CREATE INDEX preset_movements_doc_idx
    ON "Inventory".preset_movements (doc_id);
CREATE INDEX preset_movements_source_idx
    ON "Inventory".preset_movements (source_preset_movement_id)
    WHERE source_preset_movement_id IS NOT NULL;

CREATE TABLE "Inventory".preset_movement_lines (
    preset_movement_id  bigint NOT NULL
        REFERENCES "Inventory".preset_movements(id) ON DELETE CASCADE,
    -- CASCADE: la reemisión de facturas elimina filas de services_movement.
    service_movement_id bigint NOT NULL UNIQUE
        REFERENCES "Inventory".services_movement(id) ON DELETE CASCADE,
    component_units     numeric NOT NULL CHECK (component_units > 0),
    calc_basis          text NOT NULL
        CHECK (calc_basis IN ('unit', 'area', 'length', 'volume', 'weight', 'time', 'fixed')),
    factor              numeric NOT NULL DEFAULT 1 CHECK (factor > 0),
    PRIMARY KEY (preset_movement_id, service_movement_id)
);

INSERT INTO public.schema_migrations (filename)
VALUES ('0043_create_preset_movements.sql') ON CONFLICT DO NOTHING;
