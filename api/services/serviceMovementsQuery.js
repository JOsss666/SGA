// Consulta única de los ítems de documentos (services_movement) con producto,
// impuesto, conceptos y preset. whereQuery usa el alias sm y parámetros $n.
export const serviceMovementsQuery = whereQuery => `
            SELECT
                sm.*,

                ps.name AS service_name,
                ps.img AS service_img,
                ps.units AS service_units,
                ps.type,

                ps.tax_id,
                t.rate AS tax_rate,
                t.account_id AS tax_account,
                t.base AS tax_base,
                ac.name AS tax_name,

                c_exit.account_id AS exit_account,
                c_entry.account_id AS entry_account,

                -- Preset al que pertenece el ítem; NULL en ítems sueltos.
                pm.id AS preset_movement_id,
                pm.preset_id,
                pm.preset_name,
                pm.quantity AS preset_quantity,
                pm.parameters AS preset_parameters,
                pm.description AS preset_description,
                pm.source_preset_movement_id,
                pml.component_units,
                pml.calc_basis,
                pml.factor AS calc_factor

            FROM
                "Inventory".services_movement AS sm

            LEFT JOIN
                "Inventory"."products&services" AS ps
            ON
                sm.service_id = ps.id

            LEFT JOIN
                "Ecosystem".taxes AS t
            ON
                ps.tax_id = t.id

            LEFT JOIN
                "Ecosystem".contable_accounts AS ac
            ON
                t.account_id = ac.id

            LEFT JOIN
                "Ecosystem".concepts AS c_exit
            ON
                ps.exit_concept = c_exit.id

            LEFT JOIN
                "Ecosystem".concepts AS c_entry
            ON
                ps.entry_concept = c_entry.id

            -- service_movement_id es único: estos JOIN no duplican ítems.
            LEFT JOIN
                "Inventory".preset_movement_lines AS pml
            ON
                pml.service_movement_id = sm.id

            LEFT JOIN
                "Inventory".preset_movements AS pm
            ON
                pm.id = pml.preset_movement_id
                AND pm.company_id = sm.company_id

            ${whereQuery}

            ORDER BY
                ps.order_index ASC,
                ps.name ASC;
`;
