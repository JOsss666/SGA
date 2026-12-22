import { useDataBase } from "../app.js";
import { appendBusinessDateRange, companyTimeZoneSql } from "../services/businessTimeZoneService.js";
import processController from "./processController.js";
import sellInvoiceService from "../services/sellInvoiceService.js";
import cashReceiptService from "../services/cashReceiptService.js";
import purchaseService from "../services/purchaseService.js";
import utilsController from "./utilsController.js";
import { createFacturationOrderService } from "../services/facturationOrderService.js";
import { createPurchaseOrderService } from "../services/purchaseOrderService.js";
const facturationController = {};
const facturationOrderService = createFacturationOrderService({ withTransaction: utilsController.withTransaction });
const purchaseOrderService = createPurchaseOrderService({ withTransaction: utilsController.withTransaction });


facturationController.newClientOrder = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk    })
    req.on('end',async()=>{
        let info = JSON.parse(data)
        console.log(info)
        let docCreation = `
            INSERT INTO "Ecosystem".documents(
                company_id,
                store_id, 
                "thirdParty_id", 
                document_type,
                status, 
                "subTotal", 
                total, 
                created_by,  
                description, 
                attached, 
                instance_id,
                step_instance)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id, "ownSerial";
    `;
        let consulta = await useDataBase(docCreation,[
            info.company_id,
            info.store_id,
            info.thirdParty_id,
            info.doc_type,
            info.status,
            info.subTotal,
            info.total,
            info.created_by,
            info.description,
            JSON.stringify(info.attached),
            info.instance_id != "" && info.instance_id != undefined? info.instance_id:undefined,
            info.instance_id != "" && info.instance_id != undefined? info.step_id:undefined
        ],3);
        if(info.instance_id != undefined && consulta.id != undefined){
            await processController.relatedoc_instances(consulta.id,info.instances)
        }
        if(info.productsServices != undefined && consulta.id != undefined){
            for(const element of info.productsServices){
                let insertMovSen = `
                    INSERT INTO "Inventory".services_movement(
                        company_id,
                        store_id,
                        "thirdParty_id",
                        service_id,
                        units,
                        unit_value,
                        total,
                        description,
                        instance_id,
                        doc_id)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);
                `
                let inserServMovement = await useDataBase(insertMovSen,[
                    info.company_id,
                    info.store_id,
                    info.thirdParty_id,
                    element.id || element.product_id,
                    element.units,
                    element.unit_value,
                    element.total,
                    element.description,
                    info.instance_id != "" && info.instance_id != undefined? info.instance_id:undefined,
                    consulta.id
                ],2);
                console.log(inserServMovement)
            }
        }
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


facturationController.newFacturationOrder = (req,res)=>{
    utilsController.readJsonBody(req)
        .then(async(info)=>{
            const result = await facturationOrderService.register(info);
            res.writeHead(200, {'Content-Type':'application/json'});
            res.end(JSON.stringify(result));
        })
        .catch((err)=>{
            console.error("Error al crear la orden de facturación:", err);
            const statusCode = err.statusCode ?? 500;
            res.writeHead(statusCode, {'Content-Type':'application/json'});
            res.end(JSON.stringify({
                status: "Error",
                message: statusCode < 500 ? err.message : "No se pudo crear la orden de facturación."
            }));
        });
}

facturationController.newPurchaseOrder = (req,res)=>{
    utilsController.readJsonBody(req)
        .then(async(info)=>{
            const result = await purchaseOrderService.register(info);
            res.writeHead(200, {'Content-Type':'application/json'});
            res.end(JSON.stringify(result));
        })
        .catch((err)=>{
            console.error("Error al crear la orden de compra:", err);
            const statusCode = err.statusCode ?? 500;
            res.writeHead(statusCode, {'Content-Type':'application/json'});
            res.end(JSON.stringify({
                status: "Error",
                message: statusCode < 500 ? err.message : "No se pudo crear la orden de compra."
            }));
        });
}

facturationController.updateThirdPartyPortfolio = async()=>{
    let consulta = await useDataBase('REFRESH MATERIALIZED VIEW CONCURRENTLY "Ecosystem".mv_thirdparty_account_balances;',[],2);
    console.log(consulta);
}


facturationController.newCashRecipt = (req,res)=>{
    utilsController.readJsonBody(req)
        .then(async(info)=>{
            const result = await cashReceiptService.register(info);
            res.writeHead(result.status === "OK" ? 200 : 400, {'Content-Type':'application/json'});
            res.end(JSON.stringify(result));
        })
        .catch((err)=>{
            console.error("Error al crear recibo de caja:", err);
            res.writeHead(err.statusCode ?? 500, {'Content-Type':'application/json'});
            res.end(JSON.stringify({
                status: "Error",
                message: err.message
            }));
        });
}

facturationController.newSellInvoice = (req,res)=>{
    utilsController.readJsonBody(req)
        .then(async(info)=>{
            const result = await sellInvoiceService.register(info);
            res.writeHead(result.status === "OK" ? 200 : 400, {'Content-Type':'application/json'});
            res.end(JSON.stringify(result));
        })
        .catch((err)=>{
            console.error("Error al crear factura de venta:", err);
            res.writeHead(err.statusCode ?? 500, {'Content-Type':'application/json'});
            res.end(JSON.stringify({
                status: "Error",
                message: err.message
            }));
        });
}

facturationController.deleteInvoice = (req, res) => {
    utilsController.readJsonBody(req)
        .then(async (info) => {
            const response = await sellInvoiceService.delete(info);
            console.log(`Resultado de eliminar factura ${info.document_id ?? info.doc_id ?? info.id}:`, response);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(response));
        })
        .catch((error) => {
            const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
            console.error("Error al eliminar factura de venta:", error);
            res.writeHead(statusCode, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                status: "Error",
                code: error.code ?? "SELL_INVOICE_DELETE_FAILED",
                message: error.message
            }));
        });
}

facturationController.newPurchase = (req,res)=>{
    utilsController.readJsonBody(req)
        .then(async(info)=>{
            const result = await purchaseService.register(info);
            res.writeHead(result.status === "OK" ? 200 : 400, {'Content-Type':'application/json'});
            res.end(JSON.stringify(result));
        })
        .catch((err)=>{
            console.error("Error al crear la compra:", err);
            res.writeHead(500, {'Content-Type':'application/json'});
            res.end(JSON.stringify({
                status: "Error",
                message: err.message
            }));
        });
}

facturationController.newNote = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk    })
    req.on('end',async()=>{
        let info = JSON.parse(data)
        console.log(info)
        let docCreation = `
            INSERT INTO "Ecosystem".documents(
	            company_id,
                store_id, 
                "thirdParty_id", 
                document_type, 
                status, 
                "subTotal", 
                total, 
                created_by,  
                description, 
                attached, 
                instance_id,
                step_instance)
	    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id, "ownSerial";
    `;
        let consulta = await useDataBase(docCreation,[
            info.company_id,
            info.store_id,
            info.thirdParty_id,
            info.type,
            info.status,
            info.subTotal,
            info.total,
            info.created_by,
            info.description,
            JSON.stringify(info.attached),
            info.instance_id != "" && info.instance_id != undefined? info.instance_id:undefined,
            info.instance_id != "" && info.instance_id != undefined? info.step_id:undefined
        ],3);
        //facturationController.updateThirdPartyPortfolio();
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


// opening_time se guarda en hora local de la compañía; closing_time y updated_at en UTC.
// En turnos cerrados antes de registrar la hora de cierre, closing_time quedó igual a
// created_at: se usa updated_at como aproximación y se marca como estimada.
const shiftLocalTimeColumns = (timeZone) => `
                to_char("Facturation".register_shifts.opening_time, 'YYYY-MM-DD"T"HH24:MI:SS') AS opening_time_local,
                CASE WHEN "Facturation".register_shifts.status = 'closed' THEN to_char(
                    (CASE WHEN "Facturation".register_shifts.closing_time > "Facturation".register_shifts.created_at
                        THEN "Facturation".register_shifts.closing_time
                        ELSE "Facturation".register_shifts.updated_at
                    END AT TIME ZONE 'UTC') AT TIME ZONE (${timeZone}),
                    'YYYY-MM-DD"T"HH24:MI:SS') END AS closing_time_local,
                COALESCE("Facturation".register_shifts.status = 'closed'
                    AND "Facturation".register_shifts.closing_time <= "Facturation".register_shifts.created_at, false) AS closing_time_estimated`;

facturationController.getCashBoxes = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];

        whereClauses.push(`"Treasury".cash_boxes.company_id = $1`);
        values.push(info.company_id);

        if (info.user_id != undefined) {
            whereClauses.push(`$${values.length + 1} = ANY("Treasury".cash_boxes.allowedUsers)`);
            values.push(info.user_id);
        }

        if (info.store_id != undefined) {
            whereClauses.push(`$${values.length + 1} = ANY("Treasury".cash_boxes.allowedStores)`);
            values.push(info.store_id);
        }

        if(info.id != undefined){
            whereClauses.push(`"Treasury".cash_boxes.id = $${values.length +1}`);
            values.push(info.id)
        }

        if(info.allowedCashBoxes != undefined){
            whereClauses.push(`"Treasury".cash_boxes.id = ANY($${values.length +1})`);
            values.push(info.allowedCashBoxes);
        }

        if(info.status != undefined){
            whereClauses.push(`"Treasury".cash_boxes.status = $${values.length +1}`);
            values.push(info.status);
        }

        const whereQuery = whereClauses.length > 0
            ? `WHERE ${whereClauses.join(" AND ")}`
            : "";

        const timeZone = companyTimeZoneSql('$1');
        let sentence = `
            SELECT DISTINCT ON ("Treasury".cash_boxes.id)
                "Treasury".cash_boxes.*,
                "Facturation".register_shifts.id AS shift_id,
                "Facturation".register_shifts.status AS shift_status,
                "Facturation".register_shifts.opening_time,
                ${shiftLocalTimeColumns(timeZone)},
                ${timeZone} AS business_time_zone,
                "Facturation".register_shifts."initialBalance",
                "Facturation".register_shifts."expectedBalance",
                "Facturation".register_shifts.actual_balance,
                "Facturation".register_shifts.diference,
                "Facturation".register_shifts."expectedBalance" - "Facturation".register_shifts."initialBalance" AS collected_value,
                shift_user.user_name AS responsable,
                shift_user.img AS user_img,
                (SELECT NULLIF(COUNT(*), 0) FROM "Facturation".register_shifts history
                    WHERE history.company_id = $1 AND history."cashBox_id" = "Treasury".cash_boxes.id) AS shift_number
            FROM 
                "Treasury".cash_boxes
            LEFT JOIN
                "Facturation".register_shifts
            ON
                "Facturation".register_shifts."cashBox_id" = "Treasury".cash_boxes.id
                AND "Facturation".register_shifts.company_id = "Treasury".cash_boxes.company_id
            LEFT JOIN LATERAL (
                SELECT u.user_name, u.img
                FROM "Ecosystem".users u
                WHERE u.user_id = "Facturation".register_shifts.user_id
                ORDER BY (u.company_id = "Facturation".register_shifts.company_id) DESC
                LIMIT 1
            ) shift_user ON TRUE
            ${whereQuery}
            ORDER BY 
                "Treasury".cash_boxes.id, 
                "Facturation".register_shifts.id DESC; -- Trae el ID más alto (el último)
        `;

        let consulta = await useDataBase(sentence,values,1);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


facturationController.getRegisterShift = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];

        whereClauses.push(`"Facturation".register_shifts.company_id = $1`);
        values.push(info.company_id);

        if(info.id != undefined){
            whereClauses.push(`"Facturation".register_shifts.id = $${values.length + 1}`);
            values.push(info.id);
        }

        if(info.cashBox_id != undefined){
            whereClauses.push(`"Facturation".register_shifts."cashBox_id" = $${values.length + 1}`);
            values.push(info.cashBox_id);
        }

        const whereQuery = whereClauses.length > 0
            ? `WHERE ${whereClauses.join(" AND ")}`
            : "";

        let sentence = `
            SELECT
                "Facturation".register_shifts.user_id,
                "Facturation".register_shifts.id, 
                "Facturation".register_shifts."initialBalance", 
                "Facturation".register_shifts."expectedBalance", 
                "Facturation".register_shifts.actual_balance, 
                "Facturation".register_shifts.diference, 
                "Facturation".register_shifts.status, 
                "Facturation".register_shifts.opening_time, 
                "Facturation".register_shifts.closing_time, 
                (SELECT COUNT(*) FROM "Facturation".register_shifts history
                    WHERE history.company_id = "Facturation".register_shifts.company_id
                        AND history."cashBox_id" = "Facturation".register_shifts."cashBox_id"
                        AND history.id <= "Facturation".register_shifts.id) AS shift_number,
                ${shiftLocalTimeColumns(companyTimeZoneSql('$1'))},
                to_char("Facturation".register_shifts.opening_time, 'YYYY-MM-DD') AS business_date,
                ${companyTimeZoneSql('$1')} AS business_time_zone,
                "Facturation".register_shifts.created_at,
                "Facturation".register_shifts.updated_at, 
                "Facturation".register_shifts."cashBox_id",
                "Treasury".cash_boxes.name AS "cashBox_name",
                "Ecosystem".users.user_name AS responsable,
                "Ecosystem".users.img AS user_img
	        FROM 
                "Facturation".register_shifts
            LEFT JOIN
                "Ecosystem".users
            ON
                "Facturation".register_shifts.user_id = "Ecosystem".users.user_id
            LEFT JOIN
                "Treasury".cash_boxes
            ON
                "Facturation".register_shifts."cashBox_id" = "Treasury".cash_boxes.id
            ${whereQuery}
            ORDER BY "Facturation".register_shifts.created_at DESC
            ${info.limit != undefined? 'LIMIT 1':''}
            ;
        `;

        let consulta = await useDataBase(sentence,values,1);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


facturationController.openCashRegister = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        // Verification of status in last shift
            let senV1 = `
                SELECT
                    status
                FROM
                    "Facturation".register_shifts
                WHERE
                    company_id = $1 AND "cashBox_id" = $2
                ORDER BY id DESC LIMIT 1 ;
            `;
            // Solo cuenta el ultimo turno de la caja: turnos antiguos sin cerrar
            // (legacy) no deben bloquear una nueva apertura.
            let v1 = await useDataBase(senV1,[
                info.company_id,
                info.cashBox_id
            ],1)
            if(v1[0] && v1[1]?.[0]?.status === 'open'){
                 res.writeHead(200,{'Content-Type':'text/plain'})
                res.end(JSON.stringify({
                    status:false,
                    message:'La caja ya esta abierta y en uso.'
                }));
                return;
            }
        const rowCount = await utilsController.withTransaction(async (client) => {
            const inserted = await client.query(`
                INSERT INTO "Facturation".register_shifts(
                    company_id,
                    user_id,
                    "initialBalance",
                    "expectedBalance",
                    actual_balance,
                    diference,
                    status,
                    opening_time,
                    "cashBox_id")
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);
            `,[
                info.company_id,
                info.user_id,
                0,
                0,
                0,
                0,
                'open',
                info.opening_time,
                info.cashBox_id
            ]);
            await client.query(`
                UPDATE "Treasury".cash_boxes
                SET status = 'open'
                WHERE id = $1 AND company_id = $2;
            `,[info.cashBox_id, info.company_id]);
            return inserted.rowCount;
        });
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify({
            status:true,
            message:rowCount
        }));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

facturationController.closeCashRegister = (req,res)=>{
    let data = '';
    req.on('data',chunk =>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        const rowCount = await utilsController.withTransaction(async (client) => {
            const closed = await client.query(`
                UPDATE
                    "Facturation".register_shifts
                SET
                    closing_time = CASE WHEN status = 'open'
                        THEN (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') ELSE closing_time END,
                    status = 'closed'
                WHERE
                    company_id = $1 AND id = $2
                RETURNING "cashBox_id";
            `,[
                info.company_id,
                info.id
            ]);
            for (const row of closed.rows) {
                await client.query(`
                    UPDATE "Treasury".cash_boxes
                    SET status = 'closed'
                    WHERE id = $1 AND company_id = $2;
                `,[row.cashBox_id, info.company_id]);
            }
            return closed.rowCount;
        });
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify({
            status:[true,rowCount],
            message:'Caja cerrada exitosamente'
        }));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify({
            status:false,
            message:err
        }));
    })
}


facturationController.getCashRegisterReport = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            SELECT 
                "Facturation".mv_shift_payment_summaries."paymentMethod_id", 
                "Facturation".mv_shift_payment_summaries.total_db, 
                "Facturation".mv_shift_payment_summaries.total_cr, 
                "Facturation".mv_shift_payment_summaries.net_balance,
                "Ecosystem".payment_methods.name AS "paymentMethod_name",
                "Ecosystem".payment_methods.type AS "paymentMethod_type"
            FROM 
                "Facturation".mv_shift_payment_summaries 
            LEFT JOIN
                "Ecosystem".payment_methods
            ON
                "Facturation".mv_shift_payment_summaries."paymentMethod_id" = "Ecosystem".payment_methods.id
            WHERE "Facturation".mv_shift_payment_summaries.shift_id = $1
        `;
        let consulta = await useDataBase(sentence,[
            info.shift_id
        ],1);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

facturationController.getTransactionsOfCashRecord = (req, res) => {
    let data = '';

    req.on('data', chunk => {
        data += chunk;
    });

    req.on('end', async () => {
        try {
            const info = JSON.parse(data);

            let values = [];
            let whereClauses = [];

            if (info.shift_id != undefined) {
                whereClauses.push(`"Facturation".shift_settlement_details.shift_id = $${values.length + 1}`);
                values.push(info.shift_id);
            }

            if (info.paymentMethod_id != undefined) {
                whereClauses.push(`"Ecosystem".transaction_detail."paymentMethod_id" = $${values.length + 1}`);
                values.push(info.paymentMethod_id);
            }

            if (info.doc_id != undefined) {
                whereClauses.push(`"Ecosystem".transactions.doc_id = $${values.length + 1}`);
                values.push(info.doc_id);
            }

            const whereQuery = whereClauses.length > 0
                ? `WHERE ${whereClauses.join(" AND ")}`
                : "";

            let sentence = `
                SELECT
                    "Facturation".shift_settlement_details.id AS shift_settlement_id,
                    "Ecosystem".transaction_detail.*,
                    "Ecosystem".concepts.name AS concept_name,
                    "Ecosystem".contable_accounts.code AS account_code,
                    "Ecosystem".transactions.doc_type,
                    "Ecosystem".transactions.doc_id,
                    "Process".process_instance.id AS instance_id,
                    "Ecosystem".documents."ownSerial",
                    "Process".process_instance."ownSerial" AS instance_serial,
                    "Process".processes.code AS process_code,
                    "Ecosystem".payment_methods.name AS payment_name,
                    "Ecosystem".thirdparties.names AS thirdParty_name,
                    "ElectronicFacturation".documents.number AS e_doc_number,
                    "ElectronicFacturation".documents.url AS e_doc_url,
                    "Ecosystem".thirdparties.img AS thirdParty_img
                FROM
                    "Facturation".shift_settlement_details
                LEFT JOIN
                    "Ecosystem".transaction_detail
                LEFT JOIN
                    "Ecosystem".transactions
                ON
                    "Ecosystem".transaction_detail.transaction_id = "Ecosystem".transactions.id
                ON
                    "Facturation".shift_settlement_details."transactionDetail_id" = "Ecosystem".transaction_detail.id
                LEFT JOIN
                    "Ecosystem".concepts
                ON 
                    "Ecosystem".transactions.concept_id = "Ecosystem".concepts.id
                LEFT JOIN
                    "Ecosystem".contable_accounts
                ON
                    "Ecosystem".concepts.account_id = "Ecosystem".contable_accounts.id
                LEFT JOIN
                    "Ecosystem".payment_methods
                ON 
                    "Ecosystem".transaction_detail."paymentMethod_id" = "Ecosystem".payment_methods.id
                LEFT JOIN
                    "Ecosystem".thirdparties
                ON
                    "Ecosystem".transaction_detail."thirdParty_id" = "Ecosystem".thirdparties.id
                LEFT JOIN
                    "Ecosystem".documents
                ON
                    "Ecosystem".transactions.doc_id = "Ecosystem".documents.id
                LEFT JOIN
                    "ElectronicFacturation".documents
                ON
                    "Ecosystem".transactions.doc_id = "ElectronicFacturation".documents.doc_id
                LEFT JOIN
                    "Ecosystem".docs_instances
                ON
                    "Ecosystem".transactions.doc_id = "Ecosystem".docs_instances.doc_id
                LEFT JOIN
                    "Process".process_instance
                ON
                    "Ecosystem".docs_instances.instance_id = "Process".process_instance.id
                LEFT JOIN
                    "Process".processes
                ON
                    "Process".process_instance.process_id = "Process".processes.id
                ${whereQuery}
                ORDER BY "Ecosystem".transaction_detail.created_at DESC;
            `;

            const consulta = await useDataBase(sentence, values, 1);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(consulta));

        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });

    req.on('error', err => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(err));
    });
};


// Informe de liquidaciones de caja por periodo (ej. mensual).
// Devuelve TODOS los transaction_detail liquidados en caja dentro del rango,
// en filas planas (el frontend las agrupa/anida por paymentMethod_code).
// Cada fila incluye las mismas columnas del informe de cierre + el
// "responsable de cierre" (usuario dueño de ese shift_settlement).
facturationController.getSettlementReportByPeriod = (req, res) => {
    let data = '';

    req.on('data', chunk => {
        data += chunk;
    });

    req.on('end', async () => {
        try {
            const info = JSON.parse(data);

            let values = [];
            let whereClauses = [];

            whereClauses.push(`"Facturation".shift_settlement_details.company_id = $${values.length + 1}`);
            values.push(info.company_id);

            appendBusinessDateRange({
                whereClauses,
                values,
                // Columna legacy `timestamp without time zone`: sus valores fueron
                // generados con CURRENT_TIMESTAMP bajo una sesión PostgreSQL UTC.
                column: '("Facturation".shift_settlement_details.crated_at AT TIME ZONE \'UTC\')',
                start: info.start_date,
                end: info.end_date,
                companyPlaceholder: '$1'
            });

            if (info.cash_box_id != undefined) {
                whereClauses.push(`"Facturation".shift_settlement_details."cashBox_id" = $${values.length + 1}`);
                values.push(info.cash_box_id);
            }

            if (info.store_id != undefined) {
                whereClauses.push(`"Ecosystem".transactions.store_id = $${values.length + 1}`);
                values.push(info.store_id);
            }

            const whereQuery = whereClauses.length > 0
                ? `WHERE ${whereClauses.join(" AND ")}`
                : "";

            let sentence = `
                SELECT
                    "Facturation".shift_settlement_details.id AS shift_settlement_id,
                    "Facturation".shift_settlement_details.crated_at AS settlement_date,
                    ("Facturation".shift_settlement_details.crated_at AT TIME ZONE 'UTC')
                        AT TIME ZONE (${companyTimeZoneSql('$1')}) AS settlement_date_local,
                    (("Facturation".shift_settlement_details.crated_at AT TIME ZONE 'UTC')
                        AT TIME ZONE (${companyTimeZoneSql('$1')}))::date AS business_date,
                    ${companyTimeZoneSql('$1')} AS business_time_zone,
                    "Facturation".shift_settlement_details."cashBox_id",
                    "Ecosystem".transaction_detail.*,
                    "Ecosystem".concepts.name AS concept_name,
                    "Ecosystem".contable_accounts.code AS account_code,
                    "Ecosystem".transactions.doc_type,
                    "Ecosystem".transactions.doc_id,
                    "Ecosystem".transactions.store_id,
                    "Ecosystem".documents.instance_id,
                    "Ecosystem".documents."ownSerial",
                    "Process".process_instance."ownSerial" AS instance_serial,
                    "Process".processes.code AS process_code,
                    "Ecosystem".payment_methods.name AS payment_name,
                    "Ecosystem".payment_methods.code AS "paymentMethod_code",
                    "Ecosystem".payment_methods.type AS "paymentMethod_type",
                    "Ecosystem".thirdparties.names AS thirdParty_name,
                    "ElectronicFacturation".documents.number AS e_doc_number,
                    "ElectronicFacturation".documents.url AS e_doc_url,
                    "Ecosystem".thirdparties.img AS thirdParty_img,
                    "Ecosystem".users.user_name AS settlement_responsible,
                    "Ecosystem".users.img AS settlement_responsible_img
                FROM
                    "Facturation".shift_settlement_details
                LEFT JOIN
                    "Ecosystem".transaction_detail
                LEFT JOIN
                    "Ecosystem".transactions
                ON
                    "Ecosystem".transaction_detail.transaction_id = "Ecosystem".transactions.id
                ON
                    "Facturation".shift_settlement_details."transactionDetail_id" = "Ecosystem".transaction_detail.id
                LEFT JOIN
                    "Ecosystem".concepts
                ON
                    "Ecosystem".transactions.concept_id = "Ecosystem".concepts.id
                LEFT JOIN
                    "Ecosystem".contable_accounts
                ON
                    "Ecosystem".concepts.account_id = "Ecosystem".contable_accounts.id
                LEFT JOIN
                    "Ecosystem".payment_methods
                ON
                    "Ecosystem".transaction_detail."paymentMethod_id" = "Ecosystem".payment_methods.id
                LEFT JOIN
                    "Ecosystem".thirdparties
                ON
                    "Ecosystem".transaction_detail."thirdParty_id" = "Ecosystem".thirdparties.id
                LEFT JOIN
                    "Ecosystem".documents
                ON
                    "Ecosystem".transactions.doc_id = "Ecosystem".documents.id
                LEFT JOIN
                    "ElectronicFacturation".documents
                ON
                    "Ecosystem".transactions.doc_id = "ElectronicFacturation".documents.doc_id
                LEFT JOIN
                    "Ecosystem".docs_instances
                ON
                    "Ecosystem".transactions.doc_id = "Ecosystem".docs_instances.doc_id
                LEFT JOIN
                    "Process".process_instance
                ON
                    "Ecosystem".docs_instances.instance_id = "Process".process_instance.id
                LEFT JOIN
                    "Process".processes
                ON
                    "Process".process_instance.process_id = "Process".processes.id
                LEFT JOIN
                    "Ecosystem".users
                ON
                    "Facturation".shift_settlement_details.user_id = "Ecosystem".users.user_id
                ${whereQuery}
                ORDER BY "Ecosystem".payment_methods.code ASC, "Facturation".shift_settlement_details.crated_at DESC;
            `;

            const consulta = await useDataBase(sentence, values, 1);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(consulta));

        } catch (error) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });

    req.on('error', err => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(err));
    });
};

const isValidBusinessDate = (value) => (
    typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value
);

facturationController.getMonthlySalesReport = async (req, res) => {
    const companyId = Number(req.body?.company_id);
    const { start_date: startDate, end_date: endDate } = req.body ?? {};

    if (!Number.isSafeInteger(companyId) || companyId <= 0) {
        return res.status(400).json({ error: 'Se requiere una compañía válida.' });
    }

    if (!isValidBusinessDate(startDate) || !isValidBusinessDate(endDate) || startDate > endDate) {
        return res.status(400).json({ error: 'El periodo del informe no es válido.' });
    }

    const values = [companyId];
    const whereClauses = [
        'invoice.company_id = $1',
        `invoice.document_type IN ('Sell Invoice', 'Institutional Sell Invoice')`,
        `invoice.status = 'active'`
    ];
    appendBusinessDateRange({
        whereClauses,
        values,
        column: 'invoice.created_at',
        start: startDate,
        end: endDate,
        companyPlaceholder: '$1'
    });
    const businessTimeZone = companyTimeZoneSql('$1');

    try {
        const result = await useDataBase(`
            SELECT
                invoice.id,
                invoice.document_type,
                invoice."ownSerial",
                invoice.description,
                invoice.total,
                invoice.status,
                invoice.created_at,
                invoice.created_at AT TIME ZONE (${businessTimeZone}) AS created_at_local,
                TO_CHAR(invoice.created_at AT TIME ZONE (${businessTimeZone}), 'YYYY-MM-DD') AS business_date,
                ${businessTimeZone} AS business_time_zone,
                thirdparty.names AS thirdparty_name,
                store.name AS store_name,
                invoice_user.user_name,
                related_process.instance_id,
                related_process.process_code,
                related_process.instance_ownSerial,
                CASE
                    WHEN related_process.process_code IS NOT NULL AND related_process.instance_ownSerial IS NOT NULL
                    THEN related_process.process_code || '#' || related_process.instance_ownSerial::text
                END AS process_label,
                cost_center.name AS cost_center_name,
                electronic.number AS electronic_invoice_number
            FROM "Ecosystem".documents invoice
            LEFT JOIN "Ecosystem".thirdparties thirdparty
                ON thirdparty.id = invoice."thirdParty_id"
                AND thirdparty.company_id = invoice.company_id
            LEFT JOIN "Ecosystem".stores store
                ON store.id = invoice.store_id
                AND store.company_id = invoice.company_id
            LEFT JOIN "Ecosystem".users invoice_user
                ON invoice_user.user_id = invoice.created_by
            LEFT JOIN LATERAL (
                SELECT
                    process_type.code AS process_code,
                    process_instance.id AS instance_id,
                    process_instance."ownSerial" AS instance_ownSerial
                FROM (
                    SELECT linked_instance.instance_id, 1 AS priority
                    FROM "Ecosystem".docs_instances linked_instance
                    WHERE linked_instance.doc_id = invoice.id
                    UNION ALL
                    SELECT invoice.instance_id, 2 AS priority
                    WHERE invoice.instance_id IS NOT NULL
                ) related_instance
                JOIN "Process".process_instance
                    ON process_instance.id = related_instance.instance_id
                    AND process_instance.company_id = invoice.company_id
                JOIN "Process".processes process_type
                    ON process_type.id = process_instance.process_id
                    AND process_type.company_id = invoice.company_id
                ORDER BY related_instance.priority, process_instance.id DESC
                LIMIT 1
            ) related_process ON TRUE
            LEFT JOIN LATERAL (
                SELECT center.name
                FROM "Ecosystem".transactions invoice_transaction
                LEFT JOIN "Ecosystem"."costCenters" center
                    ON center.id = invoice_transaction."costCenter_id"
                    AND center.company_id = invoice.company_id
                WHERE invoice_transaction.company_id = invoice.company_id
                    AND invoice_transaction.doc_id = invoice.id
                ORDER BY (invoice_transaction."costCenter_id" IS NULL), invoice_transaction.id DESC
                LIMIT 1
            ) cost_center ON TRUE
            LEFT JOIN LATERAL (
                SELECT electronic_document.number
                FROM "ElectronicFacturation".documents electronic_document
                WHERE electronic_document.doc_id = invoice.id
                    AND electronic_document.company_id = invoice.company_id
                    AND electronic_document.type = 'electronic invoice'
                ORDER BY electronic_document.id DESC
                LIMIT 1
            ) electronic ON TRUE
            WHERE ${whereClauses.join(' AND ')}
            ORDER BY invoice.created_at DESC, invoice.id DESC;
        `, values, 1);

        if (result?.[0] === false && Array.isArray(result[1])) return res.status(200).json([true, []]);
        if (result?.[0] === false) throw new Error('No fue posible consultar las facturas.');
        return res.status(200).json(result);
    } catch (error) {
        console.error('Error al cargar el informe mensual de ventas:', error);
        return res.status(500).json({ error: 'No fue posible cargar el informe de ventas.' });
    }
};


facturationController.getBriefcaseBills = (req, res) => {
    let data = "";

    req.on("data", (chunk) => {
        data += chunk;
    });

    req.on("end", async () => {
        try {
            const info = JSON.parse(data);

            const sentence = `
                SELECT
                    ar.*,
                    "Ecosystem".docs_instances.instance_id,
                    "Ecosystem".docs_instances.doc_id,
                    "Process".process_instance.process_id,
                    "Process".processes.code AS process_code,
                    COALESCE(receipt_allocation.paid_value, 0) AS receipt_paid_value,
                    COALESCE(ar.pending_amount, 0)
                        + COALESCE(receipt_allocation.paid_value, 0)
                        AS editable_pending_amount
                FROM "Treasury".accounts_receivable ar
                LEFT JOIN "Ecosystem".docs_instances
                  ON ar.document_id = "Ecosystem".docs_instances.doc_id
                LEFT JOIN "Process".process_instance
                  ON "Ecosystem".docs_instances.instance_id =
                     "Process".process_instance.id
                LEFT JOIN "Process".processes
                  ON "Process".process_instance.process_id =
                     "Process".processes.id
                LEFT JOIN LATERAL (
                    SELECT SUM((allocation.value->>'paid_value')::numeric) AS paid_value
                    FROM "Ecosystem".documents receipt
                    CROSS JOIN LATERAL jsonb_array_elements(
                        COALESCE(
                            receipt."specialConfig"->'portfolio_allocations',
                            '[]'::jsonb
                        )
                    ) AS allocation(value)
                    WHERE receipt.company_id = ar.company_id
                      AND receipt.id = $3
                      AND allocation.value->>'receivable_id' = ar.id::text
                ) receipt_allocation ON TRUE
                WHERE ar.company_id = $1
                  AND ar."thirdParty_id" = $2
                  AND (
                      ar.pending_amount > 0
                      OR COALESCE(receipt_allocation.paid_value, 0) > 0
                  )
                ORDER BY ar.created_at DESC;
            `;

            const consulta = await useDataBase(
                sentence,
                [
                    info.company_id,
                    info.thirdParty_id,
                    info.creation_document_id ?? null,
                ],
                1
            );

            res.writeHead(200, { "Content-Type": "text/plain" });
            res.end(JSON.stringify(consulta));
        } catch (error) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: error.message }));
        }
    });

    req.on("error", (error) => {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: error.message }));
    });
};


facturationController.updatePaymentDocument = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        console.log(info)
        let sentence = `
            UPDATE "Ecosystem".documents
            SET paid_amount = paid_amount + $2
            WHERE id = $1;
        `;
        let consulta = await useDataBase(sentence,[
            info.id,
            info.paid_amount,
        ],2)
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}



export default facturationController;
