import { useDataBase } from "../app.js";
import productsServicesService from "../services/productsServicesService.js";
const inventoryController = {};

const readJsonBody = (req) => new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
        data += chunk;
    });
    req.on('end', () => {
        try {
            resolve(data ? JSON.parse(data) : {});
        } catch (err) {
            reject(err);
        }
    });
    req.on('error', reject);
});

const sendJson = (res, statusCode, payload) => {
    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
};

const runThirdPartyProductUpdate = async (req, res, serviceMethod, label) => {
    try {
        const info = req.body;
        if (!info || typeof info !== 'object' || Array.isArray(info)) {
            return res.status(400).json({ status: 'Error', code: 'INVALID_REQUEST_BODY', message: 'El cuerpo debe ser un objeto JSON.' });
        }

        const companyId = Number(info.company_id);
        if (!Number.isSafeInteger(companyId) || companyId <= 0) {
            return res.status(400).json({ status: 'Error', code: 'INVALID_COMPANY_ID', message: 'Se requiere un company_id válido.' });
        }

        const result = await serviceMethod({
            ...info,
            company_id: companyId,
            performed_by: 'api'
        });
        return res.status(200).json(result);
    } catch (error) {
        const statusCode = Number(error?.statusCode) || (error?.code === '23505' ? 409 : 500);
        if (statusCode >= 500) console.error(`Error en ${label}:`, error);
        return res.status(statusCode).json({
            status: 'Error',
            code: error?.code || `${label.toUpperCase()}_FAILED`,
            message: statusCode >= 500 ? 'No fue posible guardar la asociación del producto.' : error.message
        });
    }
};

inventoryController.getSubCategories = (req,res)=>{
    let data = ''
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data)
        let sentence = `SELECT * FROM "Inventory".categories WHERE company_id = ? ORDER BY category_code ASC ;`;
        let consulta = await useDataBase(sentence,[info],1);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
        req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


inventoryController.createCatetory = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk    })
    req.on('end',async()=>{
        let info = JSON.parse(data)
        let sentence = `
            INSERT INTO "Inventory".categories(
                company_id, name, slug, parent_id, path, description, status, img)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8);
        `;
        let consulta = await useDataBase(sentence,[
            info.company_id,
            info.name,
            info.slug,
            info.parent_id != ''? info.parent_id:0,
            info.path,
            info.description,
            info.status,
            info.photo
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}



inventoryController.getProducts = async (req, res, next) => {
    try {
        const info = req.body || {};
        const companyId = Number(info.company_id);
        if (!Number.isSafeInteger(companyId) || companyId <= 0) {
            return res.status(400).json([
                false,
                { message: 'Se requiere un company_id válido.' }
            ]);
        }
        const values = [];
        let whereClauses = [];

        whereClauses.push(`ps.company_id = $1`);
        values.push(companyId);

        if (info.category_id != null) {
            whereClauses.push(`c.id = $${values.length +1}`);
            values.push(info.category_id);
        }
        
        if(info.type != undefined){
            whereClauses.push(`ps.type = $${values.length +1}`)
            values.push(info.type)
        }

        const requestedProductId = info.product_id ?? info.id;
        if(requestedProductId !== undefined && requestedProductId !== null){
            const productId = Number(requestedProductId);
            if(!Number.isSafeInteger(productId) || productId <= 0){
                return res.status(400).json([false,{message:'Se requiere un product_id válido.'}]);
            }
            values.push(productId);
            whereClauses.push(`ps.id = $${values.length}`);
        }

        whereClauses.push(`ps.status = 'active'`);

        const whereQuery = whereClauses.length > 0
        ? `WHERE ${whereClauses.join(" AND ")}`
        : "";

        const sentence = `
            SELECT
                ps.*,
                ac.name AS tax_name,
                t.base AS tax_base,
                t.id AS tax_id,
                t.rate AS tax_rate,
                c_exit.account_id AS exit_account,
                c_entry.account_id AS entry_account,
                array_remove(array_agg(DISTINCT c.name), NULL) AS categories,
                array_remove(array_agg(DISTINCT pc.category_id), NULL) AS category_ids
            FROM
                "Inventory"."products&services" AS ps
            LEFT JOIN 
                "Ecosystem".taxes AS t
                ON ps.tax_id = t.id
            LEFT JOIN 
                "Ecosystem".contable_accounts AS ac
                ON t.account_id = ac.id
            LEFT JOIN
                "Inventory".product_categories AS pc
                ON pc.product_id = ps.id
            LEFT JOIN
                "Inventory".categories AS c
                ON pc.category_id = c.id
            LEFT JOIN 
                "Ecosystem".concepts AS c_exit
            ON 
                ps.exit_concept = c_exit.id
            LEFT JOIN 
                "Ecosystem".concepts AS c_entry
            ON 
                ps.entry_concept = c_entry.id
            ${whereQuery}
            GROUP BY
                ps.id,
                c_entry.account_id,
                ac.name,
                t.base,
                t.rate,
                t.id,
                c_exit.account_id
            ORDER BY
                ps.order_index ASC, ps.name ASC
        `;

        const consulta = await useDataBase(sentence, values, 1);
        return res.status(200).json(consulta);
    } catch (error) {
        next(error);
    }
};


inventoryController.getComercialProducts = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        console.log('Recibido: PPPPP : ',info)
        let values = [info.company_id];
        let whereClauses = [`ps.company_id = $1`];

        if(info.list_id != undefined){
            values.push(info.list_id)
            whereClauses.push(`pi."priceList_id" = $${values.length}`)
        }

        if(info.id != undefined){
            values.push(info.id);
            whereClauses.push(`ps.id = $${values.length}`);
        }

        if(info.allowedItems != undefined){
            values.push(info.allowedItems);
            whereClauses.push(`ps.id = ANY($${values.length})`);
        }

        // Filter by control valid date in pricesListitems
        whereClauses.push(`(pi."valid_from" <= CURRENT_DATE OR pi."valid_from" IS NULL)`);
        whereClauses.push(`(pi."valid_to" >= CURRENT_DATE OR pi."valid_to" IS NULL)`);

        const whereQuery = whereClauses.length > 0
        ? `WHERE ${whereClauses.join(" AND ")}`
        : "";

        let sentence = `
            SELECT 
                ps.id AS product_id,
                ps.img,
                ps.name,
                ps.code,
                ps.units AS unit_measure,
                ac.name AS tax_name,
                t.base AS tax_base,
                t.rate AS tax_rate,
                t.account_id AS tax_account,
                t.id AS tax_id,
                c_exit.account_id AS exit_account,
                c_entry.account_id AS entry_account,
                array_remove(array_agg(DISTINCT c.name), NULL) AS categories,
                jsonb_agg(DISTINCT jsonb_build_object(
                    'min_qty', pi."tier_min_quantity",
                    'price', pi.unit_price,
                    'discount', pi."discount_percent"
                )) AS price_tiers
            FROM 
                "Inventory"."products&services" ps
            INNER JOIN 
                "Inventory"."priceList_items" pi 
            ON 
                ps.id = pi."product&service_id"
            LEFT JOIN 
                "Ecosystem".taxes AS t
                ON ps.tax_id = t.id
            LEFT JOIN 
                "Ecosystem".contable_accounts AS ac
                ON t.account_id = ac.id
            LEFT JOIN
                "Inventory".product_categories AS pc
                ON pc.product_id = ps.id
            LEFT JOIN
                "Inventory".categories AS c
                ON pc.category_id = c.id
            LEFT JOIN 
                "Ecosystem".concepts AS c_exit
            ON 
                ps.exit_concept = c_exit.id
            LEFT JOIN 
                "Ecosystem".concepts AS c_entry
            ON 
                ps.entry_concept = c_entry.id
            ${whereQuery}
            GROUP BY 
                ps.id, 
                ps.img,      -- <--- ESTA FALTABA
                ps.name, 
                ps.code, 
                ps.units,
                ac.name, 
                t.base, 
                t.rate,
                t.account_id,
                t.id, 
                c_exit.account_id, 
                c_entry.account_id
            ORDER BY ps.name ASC, ps.code ASC;
        `
        let consulta = await useDataBase(sentence,values,1);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

// Catálogo de presets (agrupaciones de productos) en un shape compatible con
// getComercialProducts, para poder seleccionarlos como un item más en el front.
// No expande el preset a sus productos (eso lo hace getInternalPresets); aquí solo
// se devuelve el preset como opción seleccionable, con sus componentes adjuntos.
inventoryController.getPresets = async (req,res)=>{
    try {
        const info = await readJsonBody(req);

        if(info.company_id == undefined){
            sendJson(res, 400, { status: 'Error', message: 'company_id es obligatorio.' });
            return;
        }

        const consulta = await useDataBase(`
            SELECT
                p.id AS product_id,
                p.id AS id,
                p.id AS preset_id,
                p.name,
                p.description,
                NULL::text AS img,
                ''::text AS code,
                true AS is_preset,
                0::numeric AS unit_price,
                0::numeric AS unit_value,
                '[]'::jsonb AS price_tiers,
                COALESCE(
                    jsonb_agg(
                        jsonb_build_object(
                            'product_id', r.product_id,
                            'units', r.units,
                            'name', component.name,
                            'unit_measure', component.units
                        )
                    ) FILTER (WHERE r.product_id IS NOT NULL),
                    '[]'::jsonb
                ) AS components
            FROM "Inventory".presets p
            LEFT JOIN "Inventory"."presetsProductRelations" r
                ON r.preset_id = p.id
            LEFT JOIN "Inventory"."products&services" component
                ON component.id = r.product_id AND component.company_id = p.company_id
            WHERE p.company_id = $1
              AND p.is_active = true
            GROUP BY p.id, p.name, p.description
            ORDER BY p.name ASC;
        `, [info.company_id], 1);

        sendJson(res, 200, consulta);
    } catch (err) {
        console.error('Error en getPresets:', err);
        sendJson(res, 500, { status: 'Error', message: err.message });
    }
}

inventoryController.createProduct = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.register(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en createProduct:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.updateProduct = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.update(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en updateProduct:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.disableProduct = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.disable(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en disableProduct:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.deleteProduct = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.delete(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en deleteProduct:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.getProductTaxRelations = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.getTaxRelations(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en getProductTaxRelations:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.getProductPurchaseRelations = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.getPurchaseRelations(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en getProductPurchaseRelations:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.createThirdPartyProductTaxRelation = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.registerThirdPartyProductTaxRelation(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en createThirdPartyProductTaxRelation:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.updateThirdPartyProductTaxRelation = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.updateThirdPartyProductTaxRelation(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en updateThirdPartyProductTaxRelation:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.disableThirdPartyProductTaxRelation = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.disableThirdPartyProductTaxRelation(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en disableThirdPartyProductTaxRelation:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.deleteThirdPartyProductTaxRelation = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.deleteThirdPartyProductTaxRelation(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en deleteThirdPartyProductTaxRelation:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.getThirdPartyProductTaxRelations = async (req,res)=>{
    try {
        const info = await readJsonBody(req);
        const result = await productsServicesService.getThirdPartyProductTaxRelations(info);
        sendJson(res, 200, result);
    } catch (err) {
        console.error('Error en getThirdPartyProductTaxRelations:', err);
        sendJson(res, 500, {
            status: 'Error',
            message: err.message
        });
    }
}

inventoryController.updateThirdPartyProductAssociation = async (req, res) => (
    runThirdPartyProductUpdate(
        req,
        res,
        productsServicesService.updateThirdPartyProductAssociation,
        'updateThirdPartyProductAssociation'
    )
);

inventoryController.getThirdPartyProductAssociations = async (req, res) => {
    try {
        const info = req.body;
        if (!info || typeof info !== 'object' || Array.isArray(info)) {
            return res.status(400).json({ status: 'Error', code: 'INVALID_REQUEST_BODY', message: 'El cuerpo debe ser un objeto JSON.' });
        }

        const companyId = Number(info.company_id);
        if (!Number.isSafeInteger(companyId) || companyId <= 0) {
            return res.status(400).json({ status: 'Error', code: 'INVALID_COMPANY_ID', message: 'Se requiere un company_id válido.' });
        }

        const result = await productsServicesService.getThirdPartyProductAssociations({
            ...info,
            company_id: companyId
        });
        return res.status(200).json(result);
    } catch (error) {
        const statusCode = Number(error?.statusCode) || 500;
        if (statusCode >= 500) console.error('Error en getThirdPartyProductAssociations:', error);
        return res.status(statusCode).json({
            status: 'Error',
            code: error?.code || 'GET_THIRD_PARTY_PRODUCT_ASSOCIATIONS_FAILED',
            message: statusCode >= 500 ? 'No fue posible cargar los productos asociados.' : error.message
        });
    }
};

// Catálogo para ÓRDENES DE COMPRA: el precio es el `cost` pactado, no el precio de venta.
//  - Con `list_id`: solo el costo de esa lista (la del proveedor).
//  - Sin `list_id`: el costo de la lista más reciente que tenga costo para el producto.
//  - Los productos sin costo en ninguna lista también salen (price_tiers vacío) para poder digitarlo a mano.
inventoryController.getPurchaseProducts = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        try{
            const info = JSON.parse(data);
            const isId = value => /^[1-9][0-9]*$/.test(String(value ?? ''));
            if(!isId(info.company_id)){
                res.writeHead(400,{'Content-Type':'application/json'});
                return res.end(JSON.stringify([false,{message:'Se requiere un company_id válido.'}]));
            }
            if(info.list_id != null && info.list_id !== '' && !isId(info.list_id)){
                res.writeHead(400,{'Content-Type':'application/json'});
                return res.end(JSON.stringify([false,{message:'La lista de precios no es válida.'}]));
            }
            const values = [info.company_id, info.list_id || null];
            const whereClauses = [`ps.company_id = $1`, `ps.status = 'active'`];

            if(Array.isArray(info.allowedItems) && info.allowedItems.length > 0){
                values.push(info.allowedItems);
                whereClauses.push(`ps.id = ANY($${values.length}::bigint[])`);
            }

            const sentence = `
                SELECT
                    ps.id AS product_id,
                    ps.img,
                    ps.name,
                    ps.code,
                    ps.type,
                    ps.units AS unit_measure,
                    ac.name AS tax_name,
                    t.base AS tax_base,
                    t.rate AS tax_rate,
                    t.account_id AS tax_account,
                    t.id AS tax_id,
                    c_exit.account_id AS exit_account,
                    c_entry.account_id AS entry_account,
                    pl."priceList_id" AS price_list_id,
                    COALESCE(pl.tiers, '[]'::jsonb) AS price_tiers
                FROM "Inventory"."products&services" ps
                LEFT JOIN "Ecosystem".taxes AS t ON ps.tax_id = t.id
                LEFT JOIN "Ecosystem".contable_accounts AS ac ON t.account_id = ac.id
                LEFT JOIN "Ecosystem".concepts AS c_exit ON ps.exit_concept = c_exit.id
                LEFT JOIN "Ecosystem".concepts AS c_entry ON ps.entry_concept = c_entry.id
                LEFT JOIN LATERAL (
                    SELECT
                        pi."priceList_id",
                        jsonb_agg(jsonb_build_object(
                            'min_qty', pi.tier_min_quantity,
                            'price', pi.cost,
                            'discount', pi.discount_percent
                        ) ORDER BY pi.tier_min_quantity) AS tiers
                    FROM "Inventory"."priceList_items" pi
                    WHERE pi.company_id = ps.company_id
                        AND pi."product&service_id" = ps.id
                        AND pi.cost IS NOT NULL
                        AND (pi.valid_from <= CURRENT_DATE OR pi.valid_from IS NULL)
                        AND (pi.valid_to >= CURRENT_DATE OR pi.valid_to IS NULL)
                        AND ($2::bigint IS NULL OR pi."priceList_id" = $2::bigint)
                    GROUP BY pi."priceList_id"
                    ORDER BY pi."priceList_id" DESC
                    LIMIT 1
                ) pl ON TRUE
                WHERE ${whereClauses.join(' AND ')}
                ORDER BY ps.name ASC, ps.code ASC;
            `;
            const consulta = await useDataBase(sentence,values,1);
            res.writeHead(200,{'Content-Type':'application/json'});
            res.end(JSON.stringify(consulta));
        }catch(error){
            console.error('Error en getPurchaseProducts:',error);
            res.writeHead(500,{'Content-Type':'application/json'});
            res.end(JSON.stringify([false,{message:'No se pudieron consultar los productos de compra.'}]));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

inventoryController.getThirdPartyPricesList = async(req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            SELECT
                "priceList_id"
            FROM 
                "Inventory"."thirdparties_pricesList"        
            WHERE
                company_id = $1 AND "thirdParty_id" = $2 ;
        `;
        let results = await useDataBase(sentence,[
            info.company_id,
            info.thirdParty_id
        ],1);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(results));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

inventoryController.updateThirdPartyProductTaxRelations = async (req, res) => (
    runThirdPartyProductUpdate(
        req,
        res,
        productsServicesService.updateThirdPartyProductTaxRelations,
        'updateThirdPartyProductTaxRelations'
    )
);

inventoryController.getPricesListItems = (req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    
    req.on('end', async () => {
        try {
            const info = JSON.parse(data);
            let values = [info.company_id];
            let whereClauses = [`pi.company_id = $1`];

            if (info.id !== undefined) {
                values.push(info.id);
                whereClauses.push(`pi.id = $${values.length}`);
            }

            if (info.list_id !== undefined) {
                values.push(info.list_id);
                whereClauses.push(`pi."priceList_id" = $${values.length}`);
            }

            if (info.product_id !== undefined) {
                values.push(info.product_id);
                whereClauses.push(`pi."product&service_id" = $${values.length}`);
            }

            const whereQuery = `WHERE ${whereClauses.join(" AND ")}`;
            
            let sentence = `
                SELECT 
                    pi."priceList_id",
                    pi."product&service_id" AS product_id,
                    pi.id,
                    pi.cost,
                    pi."tier_min_quantity" as min_units,
                    pi.unit_price AS value,
                    pi."discount_percent" AS discount, 
                    pi."valid_from" AS start_date,
                    pi."valid_to" AS end_date,
                    ps.name,
                    ps.code,
                    ps.description,
                    ps.img
                FROM
                    "Inventory"."priceList_items" pi
                LEFT JOIN
                    "Inventory"."products&services" ps
                ON
                    pi."product&service_id" = ps.id
                ${whereQuery} 
                GROUP BY 
                    pi."priceList_id", 
                    pi."product&service_id", 
                    pi.id, 
                    pi.cost, 
                    pi."tier_min_quantity", 
                    pi.unit_price, 
                    pi."discount_percent", 
                    pi."valid_from", 
                    pi."valid_to", 
                    ps.name, 
                    ps.code, 
                    ps.description, 
                    ps.img
                ORDER BY ps.name ASC
            `;

            // Pasamos el arreglo 'values' completo
            let consulta = await useDataBase(sentence, values, 1);
            
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(consulta));

        } catch (error) {
            console.error("Error en getPricesListItems:", error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: error.message }));
        }
    });
};


inventoryController.createCellar = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            INSERT into "Inventory".cellars(
                company_id,
                store_id,
                name,
                address
            ) VALUES($1,$2,$3,$4);`
        let consulta = await useDataBase(sentence,[
            info.company_id,
            info.store_id,
            info.name,
            info.address],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

inventoryController.getCellars = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];
        console.log(info)
        whereClauses.push(`company_id = $${values.length +1}`)
        values.push(info.company_id)
        const storeIdParsed = Number(info.store_id);

        if(Number.isInteger(storeIdParsed)) {
            whereClauses.push(`store_id = $${values.length + 1}`);
            values.push(storeIdParsed);
        }
        const whereQuery = whereClauses.length > 0
            ? `WHERE ${whereClauses.join(" AND ")}`
            : "";


        let sentence = `
            SELECT * FROM 
                "Inventory".cellars
            ${whereQuery} ;
            `;
        
        let consulta = await useDataBase(sentence,values,1)
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

inventoryController.createPriceList = (req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', async () => {
        try {
            const info = JSON.parse(data);
            const name = info.list_name || info.name;
            const description = info.list_description || info.description;
            const status = info.status || 'active';

            // ✅ Consulta corregida para PostgreSQL
            const sentence = `
                INSERT INTO "Inventory".prices_lists (company_id, name, description, status)
                VALUES ($1, $2, $3, $4)
                RETURNING id;
            `;
            const values = [info.company_id, name, description, status];
            const result = await useDataBase(sentence, values, 3);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify([true, result]));
        } catch (error) {
            console.error('Error en createPriceList:', error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify([false, { message: error.message }]));
        }
    });
    req.on('error', (err) => {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([false, { message: err.message }]));
    });
};

inventoryController.getAllLists = (req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', async () => {
        try {
            const info = JSON.parse(data);
            const sentence = `
                SELECT id, name, description, status, created_at, updated_at
                FROM "Inventory".prices_lists
                WHERE company_id = $1
                ORDER BY name
            `;
            const consulta = await useDataBase(sentence, [info.company_id], 1);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(consulta));
        } catch (error) {
            console.error('Error en getAllLists:', error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify([false, { message: error.message }]));
        }
    });
    req.on('error', (err) => {
        console.error('Request error:', err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([false, { message: err.message }]));
    });
};


inventoryController.getPricesList = (req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });

    req.on('end', async () => {
        try {
            const info = JSON.parse(data);
            
            const values = [info.company_id];
            const whereClauses = [`pl.company_id = $1`];
            let limitQuery = "";

            if (info.store_id !== undefined && info.store_id !== null) {
                whereClauses.push(`spl.store_id = $${values.length + 1}`);
                values.push(info.store_id);
            }

            if (info.limit && !isNaN(info.limit)) {
                limitQuery = `LIMIT $${values.length + 1}`;
                values.push(parseInt(info.limit));
            }

            if(info.id != undefined){
                whereClauses.push(`pl.id = $${values.length + 1}`);
                values.push(info.id);
            }

            const whereQuery = `WHERE ${whereClauses.join(" AND ")}`;

            const sentence = `
                SELECT 
                    pl.*,
                    s.id as store_id_ref,
                    spl.store_id,
                    spl.priority,
                    s.name as store_name
                FROM
                    "Inventory".prices_lists pl
                LEFT JOIN
                    "Inventory"."store_pricesLists" spl
                ON
                    spl."priceList_id" = pl.id
                LEFT JOIN 
                    "Ecosystem".stores s 
                ON 
                    spl.store_id = s.id
                ${whereQuery}
                ORDER BY spl.priority,pl.created_at DESC
                ${limitQuery}
            `;

            const consulta = await useDataBase(sentence, values, 1);
            
            res.writeHead(200, {'Content-Type': 'application/json'});
            res.end(JSON.stringify(consulta));

        } catch (error) {
            console.error("Error en getPricesList:", error);
            res.writeHead(500, {'Content-Type': 'application/json'});
            res.end(JSON.stringify({ error: "Internal Server Error", details: error.message }));
        }
    });
};

inventoryController.deletePriceList = (req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', async () => {
        try {
            const info = JSON.parse(data);
            const placeholders = info.lists.map((_, i) => `$${i+1}`).join(',');
            const sentence = `DELETE FROM "Inventory".prices_lists WHERE id IN (${placeholders})`;
            const consulta = await useDataBase(sentence, info.lists, 2);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify([true, consulta]));
        } catch (error) {
            console.error(error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify([false, { message: error.message }]));
        }
    });
    req.on('error', (err) => {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([false, { message: err.message }]));
    });
};



inventoryController.updateProductList = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data)
        console.log(info)
        if(info.price_id == undefined){
            let sentence = `INSERT INTO "Inventory".prices"products&services" (company_id,store_id,list_id,product_id,unit_value,price_state) VALUES (?,?,?,?,?,?); `
            let consulta = await useDataBase(sentence,[info.company_id,info.store_id,info.list_id,info.product_id,info.unit_value,"active"],4);
            let postSen = `UPDATE stocks SET list_id = ? WHERE stock_id = ? ;`
            let postCon = await useDataBase(postSen,[consulta.insertId,info.stock_id],2);
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(consulta));
        }else{
            let sentence = `UPDATE pricesproducts&services SET list_id = ?, unit_value = ?, price_state = ?  WHERE price_id = ? ;`
            let consulta = await useDataBase(sentence,[info.list_id,info.unit_value,'active',info.price_id],2);
            let postSen = `UPDATE stocks SET list_id = ? WHERE stock_id = ? ;`
            let postCon = await useDataBase(postSen,[info.list_id,info.stock_id],2);
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(consulta));
        }
    })
        req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


inventoryController.getPriceStock = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data)
        console.log(info);
        let sentence = `SELECT products&services.*, stocks.* FROM "Inventory".stocks LEFT JOIN products&services ON products&services.product_id = stocks.product_id WHERE stocks.product_id = ? AND stocks.list_id = ? ;`;
        let consulta = await useDataBase(sentence,[info.product_id,info.list_id],1);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
        req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

inventoryController.newEntry = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data)
        console.log(info);
        if(typeof info.cost == "string"){
            info.cost = JSON.parse(info.cost);
        }
        if(typeof info.units == "string"){
            info.units = JSON.parse(info.units);
        }
        let s1 = `INSERT INTO "Inventory".entries (company_id,store_id,cellar_id,section_id,user_id,product_id,supplier_id,units,entry_value,unit_value,entry_status)VALUES(?,?,?,?,?,?,?,?,?,?,?);`;
        let preConsul = await useDataBase(s1,[info.company_id,info.store_id,info.cellar_id,info.section_id,info.user_id,info.product_id,info.supplier_id,info.units,info.cost,(info.cost/info.units),info.entry_status],4);
        if(preConsul){
            let PrevSen = `
                SELECT 
                    pricesproducts&services.list_id, 
                    pricesproducts&services.price_id, 
                    pricesproducts&services.product_id, 
                    pricesproducts&services.total_cost, 
                    stocks.stock_id, 
                    stocks.stock 
                FROM "Inventory".pricesproducts&services 
                LEFT  JOIN stocks 
                    ON pricesproducts&services.list_id = stocks.list_id 
                    AND pricesproducts&services.product_id = stocks.product_id 
                    AND pricesproducts&services.company_id = stocks.company_id 
                    AND pricesproducts&services.store_id = stocks.store_id 
                WHERE pricesproducts&services.price_state = 'active' 
                    AND pricesproducts&services.company_id = ? 
                    AND pricesproducts&services.store_id = ? 
                    AND pricesproducts&services.product_id = ?;
                `;

            let prevCons = await useDataBase(PrevSen,[info.store_id,info.company_id,info.product_id],1);
            console.log(prevCons)
            if(prevCons[0]){
                let s1 = `UPDATE pricesproducts&services SET total_cost = ? , unit_cost = ?  WHERE price_id = ? ;`
                let values = calcWeightedAverage(prevCons[1][0].total_cost,prevCons[1][0].stock,info.cost,info.units);
                console.log(values);
                let conS1 = await useDataBase(s1,[values[1],values[2],prevCons[1][0].price_id],2);
                if(prevCons[1][0].stock_id != undefined){
                    let sentence = `UPDATE stocks SET stock = ?, list_id = ?  WHERE stock_id = ? OR company_id = ? and store_id = ? and product_id = ? ;`;
                    let consulta = await useDataBase(sentence,[values[0],prevCons[1][0].list_id,prevCons[1][0].stock_id,info.company_id,info.store_id,info.product_id],2);
                    res.writeHead(200,{'Content-Type':'text/plain'})
                    res.end(JSON.stringify([consulta,preConsul]));
                }else{
                    let sentence = `INSERT INTO "Inventory".stocks (company_id,store_id,list_id,product_id,cellar_id,stock) VALUES(?,?,?,?,?,?);`;
                    let consulta = await useDataBase(sentence,[info.company_id,info.store_id,info.list_id,info.product_id,info.cellar_id,info.units],2);
                    res.writeHead(200,{'Content-Type':'text/plain'});
                    res.end(JSON.stringify([consulta,preConsul]));
                }
            }else{
                let s1 = `INSERT INTO "Inventory".pricesproducts&services (company_id,store_id,list_id,product_id,total_cost,unit_cost,price_state) VALUES (?,?,?,?,?,?,?);`;
                let conS1 = await useDataBase(s1,[info.company_id,info.store_id,0,info.product_id,info.cost,(info.cost/info.units),"active"],2)
                let sentence = `INSERT INTO "Inventory".stocks (company_id,store_id,list_id,product_id,cellar_id,stock) VALUES(?,?,?,?,?,?);`;
                let consulta = await useDataBase(sentence,[info.company_id,info.store_id,info.list_id,info.product_id,info.cellar_id,info.units],2);
                res.writeHead(200,{'Content-Type':'text/plain'});
                res.end(JSON.stringify([consulta,preConsul]));
            }
        }else{
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify([false,[]]));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}



inventoryController.newDeparture = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        console.log(info);
        let s1 = `INSERT INTO "Inventory".departures (company_id,store_id,cellar_id,section_id,user_id,product_id,departure_units,departure_value,departure_status,client_id) VALUES (?,?,?,?,?,?,?,?,?,?);`
        let prevIn = await useDataBase(s1,[info.company_id,info.store_id,info.cellar_id,info.section_id,info.user_id,info.product_id,info.units,(info.units * info.departure_value),info.departure_status,0],4);
        if(prevIn){
            let s2 = `SELECT pricesproducts&services.* , stocks.stock FROM "Inventory".pricesproducts&services LEFT JOIN stocks ON pricesproducts&services.list_id = stocks.list_id AND pricesproducts&services.product_id = stocks.product_id WHERE pricesproducts&services.list_id = ? AND stocks.stock_id = ? ;`
            let prevC = await useDataBase(s2,[info.list_id,info.stock_id],1);
            console.log(prevC);
            if(prevC[0]){
                let s1 = `UPDATE pricesproducts&services SET total_cost = ?, unit_cost = ? WHERE price_id = ? ; `
                let newStock = prevC[1][0].stock - info.units;
                let newCostProduct = prevC[1][0].total_cost - (info.units * prevC[1][0].unit_cost);
                let cs1 = await useDataBase(s1,[newCostProduct,(newCostProduct/newStock).toFixed(0),prevC[1][0].list_id],2);
                let sentence = `UPDATE stocks SET stock = ?  WHERE stock_id = ? ; `
                let consulta = await useDataBase(sentence,[newStock,info.stock_id],2);
                res.writeHead(200,{'Content-Type':'text/plain'});
                res.end(JSON.stringify([consulta,prevIn]));
            }else{
                res.writeHead(200,{'Content-Type':'text/plain'})
                res.end(JSON.stringify(false,[]));
            }
        }else{
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(false,[]));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

// Handlers y funciones para movimientos de inventario

async function createMainDocument(info){
    let senMainDoc = `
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
            attached)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id;
    `;
    let valuesMainDoc = [
        info.company_id,
        info.store_id,
        info.thirdParty_id,
        info.movement_type,
        info.status,
        info.totalProducts,
        info.totalProducts,
        info.created_by,
        info.description,
        info.attached_document
    ];
    let createMainDoc = await useDataBase(senMainDoc,valuesMainDoc,3);
    let idMainDoc = parseInt(createMainDoc.id);
    return idMainDoc;
}

async function insertMovement(info,element,idMainDoc){
    console.log("Información movimientos ---> ",info)
    let sentence = `
        INSERT INTO
            "Inventory"."inventoryMovements"(
                company_id,
                "thirdParty_id",
                store_id,
                cellar_id,
                "product&service_id",
                movement_type,
                units,
                value,
                movement_group_id,
                attached_document,
                status,
                description, 
                created_by)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13);
        `;
    let consulta = await useDataBase(sentence,[
                info.company_id,
                info.thirdParty_id,
                info.store_id,
                info.cellar_id,
                element.id,
                info.movement_type,
                info.movement_type == 'Inventory Entry'? (element.movementsUnits):(element.movementsUnits * -1),
                element.unit_cost != undefined ? element.unit_cost:element.avg_cost,
                idMainDoc,
                info.attached_document,
                info.status,
                info.description,
                info.created_by,],2);
    return consulta;
}

async function updateStocks(info,element){
    let sentence = `
        INSERT INTO "Inventory".stocks(
            company_id,
            store_id,
            cellar_id,
            product_id,
            stock,
            min_stock,
            max_stock,
            avg_cost)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (company_id, store_id, cellar_id, product_id)
        DO UPDATE SET
            avg_cost = (
            ("Inventory"."stocks".stock * "Inventory"."stocks".avg_cost)
            + (EXCLUDED.stock * EXCLUDED.avg_cost)
        ) / ("Inventory"."stocks".stock + EXCLUDED.stock),
        stock = "Inventory"."stocks".stock + EXCLUDED.stock, 
        updated_at = NOW();
    `;
    let consulta = await useDataBase(sentence,[
        info.company_id,
        info.store_id,
        info.cellar_id,
        element.id,
        info.movement_type == 'Inventory Entry'? (element.movementsUnits):(element.movementsUnits * -1),
        0,
        0,
        element.unit_cost != undefined ? element.unit_cost:element.avg_cost
    ],2);
    return consulta;
}

async function inventoryOutHandler(info,idMainDoc){
    let results = [];
    for (const element of info.listProducts) {
        let movement = await insertMovement(info,element,idMainDoc)
        let stockUpdate = await updateStocks(info,element)
        results.push({
            movement:movement,
            stock:stockUpdate
        });
    }
    return results;
}

async function inventoryEntryHandler(info,idMainDoc){
    let results = [];
    for (const element of info.listProducts) {
        let movement = await insertMovement(info,element,idMainDoc)
        let stockUpdate = await updateStocks(info,element)
        results.push({
            movement:movement,
            stock:stockUpdate
        });
    }
    return results;
}

async function inventoryTransferHandler(info){
    // documento salida
    const exit_id = await createMainDocument({
        ...info,
        movement_type: 'Inventory Out',
        store_id: info.origin_store_id,
        cellar_id: info.origin_cellar_id,
    });

    const exitResult = await inventoryOutHandler({
        ...info,
        movement_type: 'Inventory Out',
        store_id: info.origin_store_id,
        cellar_id: info.origin_cellar_id,
    }, exit_id);

    // documento entrada
    const entry_id = await createMainDocument({
        ...info,
        movement_type: 'Inventory Entry',
        store_id: info.destiny_store_id,
        cellar_id: info.destiny_cellar_id,
    });

    const entryResult = await inventoryEntryHandler({
        ...info,
        movement_type: 'Inventory Entry',
        store_id: info.destiny_store_id,
        cellar_id: info.destiny_cellar_id,
    }, entry_id);

    return { exit: exitResult, entry: entryResult };
}



inventoryController.newMovement2 = async (req, res) => {
    let data = ''
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        const info = JSON.parse(data);
        const docId = await createMainDocument(info);
        let result;
        if(typeof(docId) === 'number'){
            switch (info.movement_type) {
                case 'Inventory Entry':
                result = await inventoryEntryHandler(info, docId);
                break;

                case 'Inventory Out':
                result = await inventoryOutHandler(info, docId);
                break;

                case 'Inventory Consume':
                result = await inventoryOutHandler(info, docId);
                break;

                case 'Inventory Transfer':
                result = await inventoryTransferHandler(info,docId);
                break;

                default:
                throw new Error('Tipo de movimiento no soportado');
            }
            res.writeHead(200,{'Content-Type':'text/plain'});
            res.end(JSON.stringify([true,{
                doc_id:docId,
                lines:result
            }]));
        }else{
            res.writeHead(200,{'Content-Type':'text/plain'});
            res.end(JSON.stringify([false,'Error al crear documento']));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
};

inventoryController.getMovements = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            SELECT
                inventoryMovements.* ,
                sga_ecosystem.users.user_name,
                ${info.cellar_name? 'cellars.cellar_name,':''}
                sga_ecosystem.stores.name
            FROM "Inventory".inventoryMovements LEFT JOIN sga_ecosystem.stores
            ON inventoryMovements.store_id = sga_ecosystem.stores.id

            LEFT JOIN sga_ecosystem.users
            ON inventoryMovements.user_id = users.user_id

            ${info.cellar_name? 'LEFT JOIN cellars ON inventoryMovements.cellar_id = cellars.cellar_id ':''}

            WHERE inventoryMovements.company_id = ? 
            ${info.store_id != null? ' AND inventoryMovements.store_id = ?':''}
            ${info.cellar_id != null? ' AND inventoryMovements.cellar_id = ?':''}
            ${info.product_id != null? 'AND inventoryMovements.product_id = ? ':''}
            ORDER BY created_at DESC ${info.limit != undefined? 'LIMIT '+info.limit:''};
        `
        let consulta = await useDataBase(sentence,[info.company_id,info.store_id,info.cellar_id],1);
        res.writeHead(200,{'Content-Type':'text/plain'});
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

/* ELIMINAR MOVIMIENTOS DE INVENTARIO */
inventoryController.deleteMovement = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        const idMovementsArray = info.movements.map(() => "?").join(",");
        let sentence = `
                DELETE FROM "Inventory".inventoryMovements
                WHERE movement_id IN (${idMovementsArray});
            `;
        let consulta = await useDataBase(sentence,[
            info.movements
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

// Obtener stocks
inventoryController.getStocks = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        console.log('---> ',info)
        let values = [];
        let whereClauses = [];
        whereClauses.push(`"Inventory".stocks.company_id = $${values.length +1}`)
        values.push(info.company_id)
        const storeIdParsed = Number(info.store_id);
        const cellarIdParsed = Number(info.cellar_id);

        if(Number.isInteger(storeIdParsed)) {
            whereClauses.push(`"Inventory".stocks.store_id = $${values.length + 1}`);
            values.push(storeIdParsed);
        }

        if(Number.isInteger(cellarIdParsed)) {
            whereClauses.push(`"Inventory".stocks.cellar_id = $${values.length + 1}`);
            values.push(cellarIdParsed);
        }

        whereClauses.push(`"Inventory".stocks.stock > $${values.length +1}`);
        values.push(info.minStock != undefined? info.minStock:0)

        const whereQuery = whereClauses.length > 0
            ? `WHERE ${whereClauses.join(" AND ")}`
            : "";

        let sentence = `
            SELECT
                "Inventory".stocks.company_id,
                "Inventory".stocks.store_id,
                "Inventory".stocks.cellar_id,
                "Inventory".stocks.product_id AS id,
                "Inventory".stocks.id AS stock_id,
                "Inventory".stocks.stock,
                "Inventory".stocks.min_stock,
                "Inventory".stocks.max_stock,
                "Inventory".stocks.updated_at,
                "Inventory".stocks.avg_cost,
                "Inventory"."products&services".name,
                "Inventory"."products&services".code,
                "Inventory"."products&services".taxed,
                "Inventory"."products&services".tax_id,
                "Inventory"."products&services".stock AS globalStock,
                c_exit.account_id AS exit_account,
                c_entry.account_id AS entry_account,
                
                "Inventory"."products&services".img
            FROM
                "Inventory".stocks
            LEFT JOIN
                "Inventory"."products&services"
            ON
                "Inventory".stocks.product_id = "Inventory"."products&services".id
            LEFT JOIN 
                "Ecosystem".concepts AS c_exit
            ON 
                "Inventory"."products&services".exit_concept = c_exit.id
            LEFT JOIN 
                "Ecosystem".concepts AS c_entry
            ON 
                "Inventory"."products&services".entry_concept = c_entry.id

            ${whereQuery}
            ORDER BY "Inventory"."products&services".name ASC;
        `;
        let consulta = await useDataBase(sentence,values,1)
        res.writeHead(200,{'Content-Type':'text/plain'});
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}



inventoryController.getDepartures = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
        SELECT * FROM (
            SELECT 
                departure_id AS transaction_id,
                company_id,
                store_id,
                cellar_id,
                user_id,
                product_id,
                client_id AS third_party_id,
                departure_units AS units,
                departure_value AS value,
                departure_status AS status,
                created_at,
                'departure' AS type
            FROM departures
            WHERE company_id = ${info.company_id}
            ${info.store_id   != null ? `AND store_id = ${info.store_id}` : ''}
            ${info.cellar_id  != null ? `AND cellar_id = ${info.cellar_id}` : ''}
            ${info.product_id != null ? `AND product_id = ${info.product_id}` : ''}

            UNION ALL

            SELECT
                entry_id AS transaction_id,
                company_id,
                store_id,
                cellar_id,
                user_id,
                product_id,
                supplier_id AS third_party_id,
                units,
                entry_value AS value,
                entry_status AS status,
                created_at,
                'entry' AS type
            FROM entries
            WHERE company_id = ${info.company_id}
            ${info.store_id   != null ? `AND store_id = ${info.store_id}` : ''}
            ${info.cellar_id  != null ? `AND cellar_id = ${info.cellar_id}` : ''}
            ${info.product_id != null ? `AND product_id = ${info.product_id}` : ''}
        ) AS transactions
        ORDER BY created_at DESC;
    `;

        let consulta = await useDataBase(sentence,[],1);
        res.writeHead(200,{'Content-Type':'text/plain'});
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


inventoryController.getRotation = (req,res)=>{
    let data ='';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        // Calculo Saldo inicial
        let s1 = `
        SELECT
            (
                SELECT IFNULL(SUM(units), 0)
                FROM entries
                WHERE company_id = ${info.company_id}
                ${info.store_id != null? ` AND store_id = ${info.store_id}`:''}
                ${info.cellar_id != null? ` AND  cellar_id = ${info.cellar_id}`:''}
                ${info.product_id != null? ` AND  product_id = ${info.product_id}`:''}
                AND DATE(created_at) <= '${info.initialDate}'
            ) -
            (
                SELECT IFNULL(SUM(departure_units), 0)
                FROM departures
                WHERE company_id = ${info.company_id}
                ${info.store_id != null? ` AND store_id = ${info.store_id}`:''}
                ${info.cellar_id != null? ` AND  cellar_id = ${info.cellar_id}`:''}
                ${info.product_id != null? ` AND  product_id = ${info.product_id}`:''}
                AND DATE(created_at) <= '${info.initialDate}'
            ) AS initialStock;`
        let initialBalance = await useDataBase(s1,[],1);
        
        // Calculo Saldo Final
        let s2 =`
        SELECT
        (
            SELECT IFNULL(SUM(units), 0)
            FROM entries
            WHERE company_id = ${info.company_id}
            ${info.store_id != null? ` AND store_id = ${info.store_id}`:''}
            ${info.cellar_id != null? ` AND  cellar_id = ${info.cellar_id}`:''}
            ${info.product_id != null? ` AND  product_id = ${info.product_id}`:''}
            AND DATE(created_at) <= '${info.finalDate}'
        ) -
        (
            SELECT IFNULL(SUM(departure_units), 0)
            FROM departures
            WHERE company_id = ${info.company_id}
            ${info.store_id != null? ` AND store_id = ${info.store_id}`:''}
            ${info.cellar_id != null? ` AND  cellar_id = ${info.cellar_id}`:''}
            ${info.product_id != null? ` AND  product_id = ${info.product_id}`:''}
            AND DATE(created_at) <= '${info.finalDate}'
        ) AS finalStock;`
        let finalBalance = await useDataBase(s2,[],1);

        // Calculo Sumatoria valor y unidades Ventas
        let sCost = `
            SELECT
                SUM(departure_units) AS ttlSellunits,
                SUM(departure_value) AS totalDepartureCost
            FROM 
            departures WHERE departure_type = 'sell' AND company_id = ${info.company_id} 
            ${info.store_id != null? `AND store_id = ${info.store_id} `:''}
            ${info.cellar_id != null? `AND cellar_id = ${info.cellar_id} `:''}
            ${info.product_id != null? `AND product_id = ${info.product_id} `:''}
            AND DATE(created_at) BETWEEN '${info.initialDate}' AND '${info.finalDate}' ;  
        `;
        let ttlSellunits = await useDataBase(sCost,[],1);

         // Calculo Sumatoria Costo entrdas
        let svalEntries = `
            SELECT
                SUM(entry_value) AS totalEntriesCost
            FROM entries
            WHERE company_id = ${info.company_id} 
            ${info.store_id != null? `AND store_id = ${info.store_id} `:''}
            ${info.cellar_id != null? `AND cellar_id = ${info.cellar_id} `:''}
            ${info.product_id != null? `AND product_id = ${info.product_id} `:''}
            AND DATE(created_at) BETWEEN '${info.initialDate}' AND '${info.finalDate}' ;  
        `;
        let ttlValEntries = await useDataBase(svalEntries,[],1); 
        res.writeHead(200,{'Content-Type':'text/plain'});
        res.end(JSON.stringify([initialBalance[1][0].initialStock,finalBalance[1][0].finalStock,ttlSellunits[1][0].ttlSellunits,ttlSellunits[1][0].totalDepartureCost,ttlValEntries[1][0].totalEntriesCost]));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

inventoryController.getCategories = (req,res)=>{
    let data = ''
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `SELECT * FROM "Inventory".categories WHERE company_id = $1 ;`
        let consulta = await useDataBase(sentence,[info.company_id],1);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

inventoryController.getKardex = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];
        const start = info.start_date || null;
        const end = info.end_date || null;
        const columnDate = '"Inventory"."inventoryMovements".created_at';

        whereClauses.push(`"Inventory"."inventoryMovements".company_id = $1`)
        values.push(info.company_id)

        if (start && end) {
            values.push(start, end);
            whereClauses.push(
                `${columnDate} >= $${values.length - 1}::timestamp
                AND ${columnDate} < ($${values.length}::timestamp + INTERVAL '1 day')`
            );

        } else if (start) {
            values.push(start);
            whereClauses.push(
                `${columnDate} >= $${values.length}::timestamp`
            );

        } else if (end) {
            values.push(end);
            whereClauses.push(
                `${columnDate} < ($${values.length}::timestamp + INTERVAL '1 day')`
            );
        }

        const whereQuery = whereClauses.length > 0
            ? `WHERE ${whereClauses.join(" AND ")}`
            : "";

        let sentence = `
            SELECT
                "Inventory"."inventoryMovements".*,
                "Inventory"."products&services".name AS product_name,
                "Inventory"."products&services".img,
                "Inventory"."products&services".code AS product_SKU,
                "Ecosystem"."thirdparties".names AS thirdparty_name,
                "Ecosystem"."thirdparties".img AS thirdparty_img,
                "Inventory"."products&services".description AS product_description
            FROM
                "Inventory"."inventoryMovements"
            LEFT JOIN
                "Inventory"."products&services"
            ON
                "Inventory"."inventoryMovements"."product&service_id" = "Inventory"."products&services".id
            LEFT JOIN
                "Ecosystem"."thirdparties"
            ON
                "Inventory"."inventoryMovements"."thirdParty_id" = "Ecosystem"."thirdparties".id
            ${whereQuery}
            ORDER BY "Inventory"."inventoryMovements".created_at DESC;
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

inventoryController.getServicesMovements = (req,res)=>{
    let data = '';

    req.on('data',chunk=>{
        data += chunk;
    });

    req.on('end',async()=>{

        let info = JSON.parse(data);

        const values = [];
        let whereClauses = [];

        whereClauses.push(`sm.company_id = $1`);
        values.push(info.company_id);

        if(info.doc_id != undefined){
            whereClauses.push(`sm.doc_id = $${values.length + 1}`);
            values.push(info.doc_id);
        }

        if(info.doc_ids !== undefined){
            if(!Array.isArray(info.doc_ids) || info.doc_ids.some(id => !/^[0-9]+$/.test(String(id)))){
                res.writeHead(400, {'Content-Type':'application/json'});
                res.end(JSON.stringify({error:'doc_ids debe ser una lista de IDs de documentos'}));
                return;
            }
            whereClauses.push(`sm.doc_id = ANY($${values.length + 1}::bigint[])`);
            values.push([...new Set(info.doc_ids.map(String))]);
        }

        if(info.instance_id != undefined){
            whereClauses.push(`sm.instance_id = $${values.length + 1}`);
            values.push(info.instance_id);
        }

        const whereQuery = whereClauses.length > 0
        ? `WHERE ${whereClauses.join(" AND ")}`
        : "";

        let sentence = `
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

        let consulta = await useDataBase(sentence,values,1);

        res.writeHead(200,{
            'Content-Type':'application/json'
        });

        res.end(JSON.stringify(consulta));

    });

    req.on('error',(err)=>{
        res.writeHead(500,{
            'Content-Type':'text/plain'
        });

        res.end(JSON.stringify(err));
    });
}

inventoryController.updatePricesList = (req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });

    req.on('end', async () => {
        console.log('Recibido')
        try {
            const info = JSON.parse(data);
            const editedItems = info.items.filter(item => item.edited === true);

            // No editedItems case
            if (editedItems.length === 0) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ message: "No hay cambios para guardar" }));
            }

            const allValues = [];
            const valuePlaceholders = [];
            let counter = 1;

            editedItems.forEach((item) => {
                const row = [
                    info.company_id,
                    info.list_id,
                    item.product_id,
                    item.cost || 0,
                    item.min_units || 1,
                    item.value || 0,
                    item.discount || 0,
                    item.start_date || null,
                    item.end_date || null
                ];
                
                const placeholders = row.map(() => `$${counter++}`);
                valuePlaceholders.push(`(${placeholders.join(', ')})`);
                allValues.push(...row);
            });

            const sentence = `
                INSERT INTO "Inventory"."priceList_items" (
                    company_id, 
                    "priceList_id", 
                    "product&service_id", 
                    cost, 
                    "tier_min_quantity", 
                    unit_price, 
                    "discount_percent", 
                    "valid_from", 
                    "valid_to"
                ) 
                VALUES ${valuePlaceholders.join(', ')}
                ON CONFLICT ("priceList_id", "product&service_id", "tier_min_quantity")
                DO UPDATE SET 
                    cost = EXCLUDED.cost,
                    unit_price = EXCLUDED.unit_price,
                    "tier_min_quantity" = EXCLUDED."tier_min_quantity",
                    "discount_percent" = EXCLUDED."discount_percent",
                    "valid_from" = EXCLUDED."valid_from",
                    "valid_to" = EXCLUDED."valid_to"
                RETURNING id;
            `;

            const consulta = await useDataBase(sentence, allValues, 3);
            
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(consulta));

        } catch (error) {
            console.error(error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Error procesando la solicitud" }));
        }
    });
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
};

inventoryController.deleteItemPricesList = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        try{
            let info = JSON.parse(data);
            let sentence = `
                DELETE FROM
                    "Inventory"."priceList_items"
                WHERE
                    id = ANY($1)
                    AND company_id = $2 ;
            `;
            let consulta = await useDataBase(sentence,[
                info.items,
                info.company_id
            ],2);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(consulta));
        } catch (error) {
            console.error(error);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Error procesando la solicitud" }));
        }
    });
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

inventoryController.getInternalPresets = async(presets)=>{
    const promises = presets.map(async (preset) => {
        const components = await useDataBase(`
            SELECT 
                product_id, preset_id, units
            FROM 
                "Inventory"."presetsProductRelations"
            WHERE preset_id = $1;
        `, [preset.id], 1);

        if (components[0] === true) {
            return components[1].map((component) => ({
                ...component,
                units: Number(component.units) * Number(preset.units)
            }));
        }
        return [];
    });

    const results = await Promise.all(promises);
    const C = results.flat();

    return C;
}

export default inventoryController;
