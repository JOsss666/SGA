import { allowedIdentifier, bindValue, limitClause } from '../services/sqlSafetyService.js';
import { encrypt, isRelevanPrompt, useDataBase, actualDate } from "../app.js";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { uploadToCloudinary } from "../uploadMiddleWare.js";
import storage from "../services/storage.service.js";
import { send_API_AI, sendCustom_API_AI } from "../ApiFunctions.js";
import documentController from "./DocumentController.js";
import materializedViewsController from "./MaterializedViewsController.js";
import transactionController from "./TransactionController.js";
import transactionDetailController from "./TransactionDetailController.js";
import utilsController from "./utilsController.js";
import { prepareAdvanceDocument } from "../services/customerAdvanceService.js";
import thirdPartyService from "../services/thirdPartyService.js";
import { appendBusinessDateRange, companyTimeZoneSql } from "../services/businessTimeZoneService.js";
import { positiveSerial } from '../services/searchQuery.js';
const controller = {};

controller.uploadChunk = (req, res) => {
    const { fileId, chunkIndex } = req.body;
    const chunkFolder = path.join(CHUNKS_DIR, fileId);

    if (!fs.existsSync(chunkFolder)) fs.mkdirSync(chunkFolder);

    fs.renameSync(req.file.path, path.join(chunkFolder, `${chunkIndex}`));
    res.json({ message: "Chunk recibido" });
};

controller.mergeChunks = (req, res) => {
    const { fileId, fileName } = req.body;
    
    const chunkFolder = path.join(CHUNKS_DIR, fileId);
    const finalPath = path.join(FINAL_DIR, fileName);

    if (!fs.existsSync(chunkFolder)) {
        return res.status(400).json({ error: "No se encontraron chunks" });
    }

    const chunkFiles = fs.readdirSync(chunkFolder).sort((a, b) => Number(a) - Number(b));
    const writeStream = fs.createWriteStream(finalPath);

    for (const chunkFile of chunkFiles) {
        const chunkPath = path.join(chunkFolder, chunkFile);
        const data = fs.readFileSync(chunkPath);
        writeStream.write(data);
        fs.unlinkSync(chunkPath);
    }

    writeStream.end();
    fs.rmdirSync(chunkFolder);

    res.json({ message: "Archivo ensamblado correctamente", path: finalPath });
};

// Imágenes raster que convertimos a WebP para optimizar peso/velocidad.
// SVG/GIF se dejan igual (vector/animación); PDF, XML y demás se suben tal cual.
const CONVERTIBLE_IMAGE = new Set([
    "image/jpeg", "image/jpg", "image/png", "image/webp",
    "image/tiff", "image/avif", "image/bmp",
]);

controller.uploadFile = async (req, res) => {
    try {
        const archivos = req.files;
        const info = req.body.info ? JSON.parse(req.body.info) : {};
        if (!archivos || archivos.length === 0) {
            return res.status(400).json({ mensaje: "No se enviaron archivos" });
        }

        const useR2 = storage.isR2Configured();

        // Carpeta de la compañía (storageKey) para las keys de R2. Se resuelve en el
        // backend a partir del company_id — no se confía en que lo mande el cliente.
        let storageKey = null;
        if (useR2 && info.company_id != undefined) {
            const companyRow = await useDataBase(
                `SELECT "storageKey" FROM "Ecosystem".companies WHERE company_id = $1`,
                [info.company_id], 3
            );
            storageKey = companyRow?.storageKey ?? null;
        }

        // Carpeta destino según el formulario. Sin categoría → 'others'.
        const category = info.category ?? "others";
        const storeId = info.store_id ?? null;

        const urls = [];

        for (const archivo of archivos) {
            let buffer = archivo.buffer;
            let contentType = archivo.mimetype;
            let filename = archivo.originalname;
            let provider = "cloudinary";
            let key = null;
            let secureUrl;

            if (useR2 && storageKey) {
                // Optimización de imágenes → WebP redimensionado (máx 2000px).
                if (CONVERTIBLE_IMAGE.has((contentType || "").toLowerCase())) {
                    try {
                        buffer = await sharp(archivo.buffer)
                            .rotate() // respeta orientación EXIF
                            .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
                            .webp({ quality: 82 })
                            .toBuffer();
                        contentType = "image/webp";
                        filename = filename.replace(/\.[^.]+$/, "") + ".webp";
                    } catch (imgErr) {
                        console.warn("sharp no pudo procesar la imagen, se sube original:", imgErr.message);
                        buffer = archivo.buffer;
                        contentType = archivo.mimetype;
                        filename = archivo.originalname;
                    }
                }

                key = storage.buildKey({ storageKey, category, storeId, filename, buffer });
                const up = await storage.uploadBuffer(buffer, key, contentType);
                secureUrl = up.url;
                provider = "r2";
            } else {
                // Fallback: Cloudinary (comportamiento original, sin optimizar).
                const resultado = await uploadToCloudinary(archivo.buffer, archivo.originalname);
                secureUrl = resultado.secure_url;
            }

            if (info.company_id != undefined) {
                const insertUpload = await useDataBase(`
                    INSERT INTO "Ecosystem".attached(
                        company_id, uploaded_by, name, size, type, url,
                        storage_provider, storage_key, category, store_id)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id;
                `, [
                    info.company_id,
                    info.user_id ?? null,
                    filename,
                    buffer.length,
                    contentType,
                    secureUrl,
                    provider,
                    key,
                    category,
                    storeId,
                ], 3);

                if (insertUpload?.id != undefined) {
                    urls.push({ id: insertUpload.id, url: secureUrl });
                } else {
                    urls.push(secureUrl);
                }
            } else {
                urls.push(secureUrl);
            }
        }

        res.json({ urls });

    } catch (e) {
        console.error("Error al subir archivos:", e);
        res.status(500).json({ mensaje: e.message });
    }
};


controller.getAttachedFiles = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let whereClauses = [];
        let values = []

        whereClauses.push(`company_id = $1`)
        values.push(info.company_id)

       if(info.allowedDocs != undefined){
            whereClauses.push(`id = ANY($${values.length +1})`);
            values.push(info.allowedDocs);
        }

        const whereQuery = whereClauses.length > 0
        ? `WHERE ${whereClauses.join(" AND ")}`
        : "";

        let sentence = `
            SELECT * 
            FROM "Ecosystem".attached
            ${whereQuery} ORDER BY name ASC;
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

controller.createCompany = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            INSERT INTO
                "Ecosystem".companies(
                    legal_name,
                    trade_name,
                    indentification_type,
                    indentification_number,
                    company_mail,
                    company_key,
                    phone,
                    country,
                    city,
                    address
                )
            VALUES($1,$2,$3,$3,$4,$5,$6,$7,$8,$9);
        `;
        let newompany_key = encrypt(`
            ${info.trade_name}*_${info.indentification_number}SGA_ab26212caa96090eacaebbf1${info.phone}_${actualDate.toISOString()}
        `);
        let consulta = await useDataBase(sentence,[
            legal_name,
                info.trade_name,
                info.indentification_type,
                info.indentification_number,
                info.company_mail,
                newompany_key,
                info.phone,
                info.country,
                info.city,
                info.address
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getUserInfo = (req,res)=>{
    let data = ''
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        if(data != ''){
            let info = JSON.parse(data);
            let sentence = `
                SELECT
                    "Ecosystem".users.* ,
                    "Ecosystem".users_access.*,
                    "Ecosystem"."users_config".role,
                    "Ecosystem".roles.name AS user_roll,
                    "Ecosystem".roles.config
                FROM 
                    "Ecosystem".users 
                LEFT JOIN
                    "Ecosystem".users_access
                ON
                    "Ecosystem".users.user_id = "Ecosystem".users_access.user_id 
                LEFT JOIN
                    "Ecosystem"."users_config"
                ON
                    "Ecosystem".users.user_id = "Ecosystem"."users_config".user_id
                LEFT JOIN
                    "Ecosystem".roles
                ON
                    "Ecosystem".users_config.role = "Ecosystem".roles.id
                WHERE
                    "Ecosystem".users.user_key = $1 ;`
            let consulta = await useDataBase(sentence,[info],1);
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(consulta));
        }else{
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(false));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getUsers = (req,res)=>{
    let data = ''
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];

        whereClauses.push(`"Ecosystem".users.company_id = $1`);
        values.push(info.company_id);

        if(info.status){
            whereClauses.push(`"Ecosystem".users.status = $${values.length +1}`)
            values.push(info.status);
        }
    
        const whereQuery = whereClauses.length > 0
        ? `WHERE ${whereClauses.join(" AND ")}`
        : "";

        let sentence = `
            SELECT
                "Ecosystem".users.*,
                "Ecosystem".users_access.*,
                "Ecosystem".users_config.role AS role_id,
                "Ecosystem".roles.name AS user_roll
            FROM
                "Ecosystem".users
            LEFT JOIN
                "Ecosystem".users_access
            ON
                "Ecosystem".users.user_id = "Ecosystem".users_access.user_id
            LEFT JOIN
                "Ecosystem".users_config
            ON
                "Ecosystem".users.user_id = "Ecosystem".users_config.user_id
            LEFT JOIN
                "Ecosystem".roles
            ON
                "Ecosystem".users_config.role = "Ecosystem".roles.id
            ${whereQuery}
            ORDER BY "Ecosystem".users.user_name ASC;  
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


controller.getCompanyInfo = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        if(data != undefined){
            let info = JSON.parse(data);
            let sentence = `
                SELECT 
                    "Ecosystem".companies.*,
                    "Ecosystem".account_plans.id AS "accountPlanId",
                    "Ecosystem".account_plans.type AS "accountPlanType",
                    "Ecosystem".company_settings.config,
                    "Ecosystem".company_settings.time_zone,
                    COALESCE(
                        "Ecosystem".company_settings."taxConfig",
                        '{}'::jsonb
                    ) AS "taxConfig"
                FROM
                    "Ecosystem".companies 
                LEFT JOIN
                    "Ecosystem".account_plans
                ON
                    "Ecosystem".companies.company_id = "Ecosystem".account_plans.company_id
                LEFT JOIN
                    "Ecosystem".company_settings
                ON
                    "Ecosystem".companies.company_id = "Ecosystem".company_settings.company_id
                WHERE "Ecosystem".companies.company_key = $1 ;`
            let consulta = await useDataBase(sentence,[info],1);
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(consulta));
        }else{
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(consulta));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.createAccountsPlan = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            INSERT INTO
                "Ecosystem".account_plans
            (
                company_id,
                name,
                type
            )
            VALUES($1,$2,$3);
        `;
    let consulta = await useDataBase(sentence,[
        info.company_id,
        info.name,
        info.typePLan
    ],2);
    res.writeHead(200,{'Content-Type':'text/plain'})
    res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.createCostCenter = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            INSERT INTO "Ecosystem"."costCenters"(
                company_id,name,description,code,parent_id,path
            ) VALUES ($1,$2,$3,$4,$5,$6);
        `;
        let consulta = await useDataBase(sentence,[
            info.company_id,
            info.name,
            info.description,
            info.code,
            info.parent_id,
            info.path
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getCostCenters = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = []

        whereClauses.push(`company_id = $1`)
        values.push(info.company_id);

        if(info.allowedCostCenters != undefined){
            whereClauses.push(`id = ANY($${values.length +1})`);
            values.push(info.allowedCostCenters);
        }

        const whereQuery = whereClauses.length > 0
            ? `WHERE ${whereClauses.join(" AND ")}`
            : "";

        let sentence = `
            SELECT *
            FROM
                "Ecosystem"."costCenters"
            ${whereQuery}
            ORDER BY
                path ASC; 
        `
        let consulta = await useDataBase(sentence,values,1);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.createBussines = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            INSERT INTO "Ecosystem".bussines(
                company_id, name, description, img)
            VALUES ($1, $2, $3, $4);
        `
        let consulta = await useDataBase(sentence,[
            info.company_id,
            info.name,
            info.description,
            info.photo
        ],2)
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


controller.getBussines = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];

        whereClauses.push(`company_id = $1`);
        values.push(info.company_id)

        if(info.allowedBussines != undefined){
            whereClauses.push(`id = ANY($${values.length +1})`);
            values.push(info.allowedBussines);
        }

        const whereQuery = whereClauses.length > 0
            ? `WHERE ${whereClauses.join(" AND ")}`
            : "";

        let sentence = `
            SELECT *
            FROM 
                "Ecosystem".bussines
            ${whereQuery}
            ORDER BY
                name ASC ; 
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

controller.createStore = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            INSERT INTO "Ecosystem".stores(
                company_id, name, zone, city, address)
            VALUES ($1, $2, $3, $4, $5);
        `;
        let consulta = await useDataBase(sentence,[
            info.company_id,
            info.name,
            info.zone,
            info.city,
            info.address
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.deleteStore = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            DELETE FROM "Ecosystem".stores WHERE company_id = $1 AND  id =$2 ;
        `
        let consulta = await useDataBase(sentence,[
            info.company_id,
            info.store_id
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getStores = (req,res)=>{
    let data = ''
    req.on('data',chunk=>{
        data += chunk; 
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];

        whereClauses.push(`company_id = $${values.length + 1}`);
        values.push(info.company_id)

        if(info.id != null){
            whereClauses.push(`id = $${values.length + 1}`)
            values.push(info.id)
        }

        if(info.allowedStores != undefined){
            whereClauses.push(`id = ANY($${values.length +1})`);
            values.push(info.allowedStores);
        }
        
        const whereQuery = whereClauses.length > 0
                ? `WHERE ${whereClauses.join(" AND ")}`
                : "";

        let sentence = `
            SELECT * FROM
                "Ecosystem".stores
            ${whereQuery}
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


controller.getRoles = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            SELECT company_id, name, description config, id
	            FROM "Ecosystem".roles
            WHERE company_id = $1;
        `;
        let consulta = await useDataBase(sentence,[info.company_id],1);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.logIn = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            SELECT
                "Ecosystem".users.*,
                "Ecosystem".companies.company_key
            FROM    
                "Ecosystem".users
            LEFT JOIN
                "Ecosystem".companies
            ON
                "Ecosystem".users.company_id = "Ecosystem".companies.company_id
            WHERE
                user_mail = $1
                AND user_password = $2
            LIMIT 1;
        `
        let consulta = await useDataBase(sentence,[info.mail,encrypt(info.pass)],1);
        if(consulta[0]){
            let postSen = `
                UPDATE "Ecosystem".users_access
                SET user_session = true
                WHERE user_id = $1
            `;
            let postConsul = await useDataBase(postSen,[consulta[1][0].user_id],2);
            if(postConsul){
                res.writeHead(200,{'Content-Type':'text/plain'})
                res.end(JSON.stringify(consulta));
            }else{
                res.writeHead(200,{'Content-Type':'text/plain'})
                res.end(JSON.stringify([false,[]]));
            }
        }else{
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(consulta));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


controller.logOut = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
        UPDATE "Ecosystem".users_access
        SET user_session = false
        WHERE user_id = $1
        ;
        `;
        let consulta = await useDataBase(sentence,[info.user_id],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.signUp = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            INSERT
            INTO   
                "Ecosystem".users(
                    company_id,
                    user_name,
                    user_mail,
                    user_password,
                    user_key
                )
            VALUES($1,$2,$3,$4,$5) RETURNING user_id;
        `;
        let newUserKey = encrypt(`${info.name.slice(1,info.name.length -1)}${info.mail.split('@')[0]}|SGA_ab26212caa96090eacaebbf1**_${info.pass}${actualDate.toISOString()}`);
        const consulta = await useDataBase(sentence,[info.company_id,info.name,info.mail,encrypt(info.pass),newUserKey],3);
        let insert_id = parseInt(consulta.user_id)
        console.log(insert_id)
        if (!isNaN(insert_id) && insert_id !== null){
            let posSen = `
                INSERT INTO 
                    "Ecosystem".users_access 
                        (user_id,
                        sga_inventory_access,
                        sga_process_access,
                        sga_contability_access,
                        sga_certicloud_access,
                        sga_facturation_access,
                        sga_treasury_access,
                        sga_ctools_access
                        )
                VALUES($1,$2,$3,$4,$5,$6,$7,$8);
                ;
            `;
            let posCon = await useDataBase(posSen, [
                consulta.user_id,                   
                info.accessInventory,     
                info.accessProcess,       
                info.accessContability,   
                info.accessFacturation,   
                info.accessTreasury,      
                info.accessCerticloud,    
                info.accessCtools,
            ], 2);
            let insertRole = await useDataBase(`
                INSERT INTO "Ecosystem".users_config(
                    user_id, company_id, role)
                VALUES ($1, $2, $3);`,[consulta.user_id,info.company_id, info.userRol],2)
            let insertMembership = await useDataBase(`
                INSERT INTO "Ecosystem".user_company_memberships(
                    user_id, company_id, role_id, status)
                VALUES ($1, $2, $3, 'active')
                ON CONFLICT (user_id, company_id)
                DO UPDATE SET role_id = EXCLUDED.role_id, status = 'active', updated_at = NOW();
            `,[consulta.user_id, info.company_id, info.userRol],2)
            if(posCon && insertRole && insertMembership){
                res.writeHead(200,{'Content-Type':'text/plain'})
                res.end(JSON.stringify(true));
            }else{
                res.writeHead(200,{'Content-Type':'text/plain'})
                res.end(JSON.stringify(false));
            }
        }else{
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(consulta));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.deleteUser = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            DELETE FROM "Ecosystem".users
            WHERE
                user_id = $1 AND company_id = $2 ;
        `
        let consulta = await useDataBase(sentence,[
            info.user_id,info.company_id
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.insertNewAccount = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        console.log(info);
        let sentence = `
            INSERT INTO
                "Ecosystem".contable_accounts
            (   
                account_plan,
                company_id,
                code,
                name,
                level,
                type,
                type_account
            )VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id;
        `; 
        let consulta = await useDataBase(sentence,[
            info.accountPlanId,
            info.company_id,
            info.code,
            info.name,
            (info.code).length,
            info.type,
            info.typePlanAccount
        ],3);
        useDataBase(`REFRESH MATERIALIZED VIEW mv_account_hierarchy;`,[],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getAccountsPlan = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let prevSen = `
            SELECT
                *
            FROM
                "Ecosystem".account_plans
            WHERE
                "Ecosystem".account_plans.company_id = $1 OR "Ecosystem".account_plans.company_id = 1 ;
        ` 
        let prevCons = await useDataBase(prevSen,[info.company_id],1);
        if(prevCons[0]){
            let sentence = `
                SELECT * FROM
                    "Ecosystem".contable_accounts
                WHERE company_id = 0 OR company_id = $1
                    AND account_plan = $2
                    AND type_account = $3
                ORDER BY code ASC;  
            `;
            let consulta = await useDataBase(sentence,[
                info.company_id,
                info.accountPlanId,
                info.accountPlanType
            ],1);
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify([prevCons,consulta]));
        }else{
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify([false,'No existe un plan de cuentas.']));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}
controller.getAccounts = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];

        whereClauses.push(` (company_id = $1 OR company_id = 0)`);
        values.push(info.company_id);

        if(info.id != undefined){
            whereClauses.push(`id = $${values.length +1}`);
            values.push(info.id);
        }
        
        const whereQuery = whereClauses.length > 0
        ? `WHERE ${whereClauses.join(" AND ")}`
        : "";

        let sentence = `
            SELECT * FROM
                "Ecosystem".contable_accounts
            ${whereQuery}
            ORDER BY code ASC;  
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

controller.createTax = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        const validTaxTypes = ['purchase', 'sell', 'both'];
        const taxType = `${info.type ?? info.tax_type ?? 'both'}`.trim().toLowerCase();

        if (!validTaxTypes.includes(taxType)) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify([false, `Tipo de impuesto inválido: ${taxType}`]));
            return;
        }

        let sentence = `
            INSERT INTO
                "Ecosystem".taxes(
                    company_id,
                    account_id,
                    code,
                    rate,
                    base,
                    parent_id,
                    path,
                    "isRetention",
                    "type",
                    fiscal_tax_id
                )
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10);
        `;
        let consulta = await useDataBase(sentence,[
            info.company_id,
            info.account_id,
            info.code,
            info.rate,
            info.base,
            info.parent_id != undefined? info.parent_id:0,
            info.path != undefined? info.path:'/',
            info.isRetention,
            taxType,
            info.fiscal_tax_id != undefined? info.fiscal_tax_id:null
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getTaxes = (req, res) => {
    let data = '';
    req.on('data', chunk => data += chunk);

    req.on('end', async () => {
        try {
            const info = JSON.parse(data);
            let values = [];
            let where = []; // array de condiciones dinámicas

            let sentence2 = `
                SELECT
                    "Ecosystem".taxes.id AS tax_id,
                    "Ecosystem".taxes.code,
                    "Ecosystem".taxes.rate,
                    "Ecosystem".taxes.base,
                    "Ecosystem".taxes.parent_id,
                    "Ecosystem".taxes.path,
                    "Ecosystem".contable_accounts.*
                FROM
                    "Ecosystem".taxes
                LEFT JOIN "Ecosystem".contable_accounts
                ON "Ecosystem".taxes.account_id = "Ecosystem".contable_accounts.id
                WHERE
            `;

            let sentence = `
                SELECT 
                    "Ecosystem"."taxes".id AS tax_id,
                    "Ecosystem"."taxes".code,
                    "Ecosystem"."taxes".rate,
                    "Ecosystem"."taxes".base,
                    "Ecosystem"."taxes".parent_id,
                    "Ecosystem"."taxes".path,
                    "Ecosystem"."taxes"."isRetention",
                    "Ecosystem"."taxes"."type",
                    "Ecosystem"."taxes"."type" AS tax_type,
                    "Ecosystem"."taxes".fiscal_tax_id,
                    "Fiscal"."taxes".code AS fiscal_tax_code,
                    "Fiscal"."taxes".name AS fiscal_tax_name,
                    "Ecosystem"."contable_accounts".type AS account_type,
                    "Ecosystem"."contable_accounts".name
                FROM "Ecosystem"."taxes"
                LEFT JOIN "Ecosystem"."contable_accounts"
                    ON "Ecosystem"."contable_accounts".id = "Ecosystem"."taxes".account_id
                LEFT JOIN "Fiscal"."taxes"
                    ON "Fiscal"."taxes".id = "Ecosystem"."taxes".fiscal_tax_id
                WHERE
            `

            //  Filtro obligatorio
            values.push(info.company_id);
            where.push(`"Ecosystem".taxes.company_id = $${values.length}`);

            //  Filtro opcional: ID
            if (info.id != null) {
                values.push(info.id);
                where.push(`"Ecosystem".taxes.id = $${values.length}`);
            }

            const taxType = info.type ?? info.tax_type;
            if (taxType != null) {
                const normalizedTaxType = `${taxType}`.trim().toLowerCase();
                const validTypes = ['purchase', 'sell', 'both'];
                if (!validTypes.includes(normalizedTaxType)) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify([false, `Tipo de impuesto inválido: ${taxType}`]));
                    return;
                }

                if (normalizedTaxType === 'purchase' || normalizedTaxType === 'sell') {
                    values.push(normalizedTaxType);
                    where.push(`"Ecosystem".taxes."type" IN ($${values.length}::tax_type, 'both'::tax_type)`);
                } else {
                    where.push(`"Ecosystem".taxes."type" = 'both'::tax_type`);
                }
            }

            // Combinar WHERE dinámico
            sentence += where.join(' AND ');

            sentence += ` ORDER BY "Ecosystem".taxes.account_id ASC`;

            if (info.limit != null) {
                values.push(info.limit);
                sentence += ` LIMIT $${values.length}`;
            }

            sentence += `;`;

            const consulta = await useDataBase(sentence, values, 1);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(consulta));

        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(err));
        }
    });
};

// Retenciones configuradas por compañía. A diferencia de /getTaxes, este
// catálogo siempre restringe el resultado a taxes."isRetention" = true.
controller.getWithholdings = async (req, res) => {
    try {
        const companyId = req.query.company_id;
        const taxType = req.query.type ?? req.query.tax_type;

        if (companyId === undefined || companyId === null || `${companyId}`.trim() === '') {
            res.status(400).json([false, 'company_id es obligatorio']);
            return;
        }

        if (!/^\d+$/.test(`${companyId}`) || Number(companyId) <= 0) {
            res.status(400).json([false, 'company_id debe ser un entero positivo']);
            return;
        }

        const values = [companyId];
        const where = [
            `"Ecosystem".taxes.company_id = $1`,
            `"Ecosystem".taxes."isRetention" IS TRUE`
        ];

        if (taxType !== undefined && taxType !== null && `${taxType}`.trim() !== '') {
            const normalizedTaxType = `${taxType}`.trim().toLowerCase();
            const validTypes = ['purchase', 'sell', 'both'];

            if (!validTypes.includes(normalizedTaxType)) {
                res.status(400).json([false, `Tipo de impuesto inválido: ${taxType}`]);
                return;
            }

            if (normalizedTaxType === 'purchase' || normalizedTaxType === 'sell') {
                values.push(normalizedTaxType);
                where.push(`"Ecosystem".taxes."type" IN ($2::tax_type, 'both'::tax_type)`);
            } else {
                where.push(`"Ecosystem".taxes."type" = 'both'::tax_type`);
            }
        }

        const query = `
            SELECT
                "Ecosystem".taxes.id AS tax_id,
                "Ecosystem".taxes.code,
                "Ecosystem".taxes.rate,
                "Ecosystem".taxes.base,
                "Ecosystem".taxes.parent_id,
                "Ecosystem".taxes.path,
                "Ecosystem".taxes."isRetention",
                "Ecosystem".taxes."type",
                "Ecosystem".taxes."type" AS tax_type,
                "Ecosystem".contable_accounts.type AS account_type,
                "Ecosystem".contable_accounts.name
            FROM "Ecosystem".taxes
            LEFT JOIN "Ecosystem".contable_accounts
              ON "Ecosystem".contable_accounts.id = "Ecosystem".taxes.account_id
            WHERE ${where.join(' AND ')}
            ORDER BY "Ecosystem".taxes.account_id ASC;
        `;

        const result = await useDataBase(query, values, 1);
        res.status(200).json(result);
    } catch (error) {
        console.error('Error consultando retenciones:', error);
        res.status(500).json([false, error.message || 'Error consultando retenciones']);
    }
};

controller.getConceptTaxes = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            SELECT
                "Ecosystem".taxes.*,
                "Ecosystem".concept_taxes.*,
                "Ecosystem".contable_accounts.name,
                "Ecosystem".contable_accounts.type
            FROM
                "Ecosystem".concept_taxes
            LEFT JOIN
                "Ecosystem".taxes
            ON
                "Ecosystem".concept_taxes.tax_id = "Ecosystem".taxes.id
            LEFT JOIN
                "Ecosystem".contable_accounts
            ON
                "Ecosystem".taxes.account_id = "Ecosystem".contable_accounts.id
            WHERE
                "Ecosystem".concept_taxes.concept_id = $1
            ORDER BY
                "Ecosystem".contable_accounts.name ASC ;
        `
        let consulta = await useDataBase(sentence,[info.concept_id],1);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

/* ELIMINAR IMPUESTOS*/

controller.deleteTax = (req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk });

    req.on('end', async () => {
        try {
            const info = JSON.parse(data);

            const placeholders = info.taxes.map((_, i) => `$${i + 1}`).join(",");

            const sentence = `
                DELETE FROM "Ecosystem".taxes
                WHERE id IN (${placeholders});
            `;

            const consulta = await useDataBase(sentence, info.taxes, 2);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(consulta));

        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(err));
        }
    });
};

controller.createTaxCategory = (req,res)=>{
    let data = ''
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            INSERT INTO "Ecosystem"."teaxesCategories"(
                company_id, name, code, parent_id, path)
            VALUES ($1, $2, $3, $4, $5);
        `
        let consulta = await useDataBase(sentence,[
            info.company_id,
            info.name,
            info.code,
            info.parent_id,
            info.path
        ],2);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getTaxCategory = (req,res)=>{
    let data = ''
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            SELECT *
            FROM
                "Ecosystem"."teaxesCategories"
            WHERE
                company_id = $1
            ORDER BY
                path ASC;
            ;
        `
        let consulta = await useDataBase(sentence,[
            info.company_id
        ],1);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}



// Devuelve el catálogo estándar de familias/tipos fiscales (Fiscal.taxes)
// filtrado por país. El país llega desde el front (por ahora fijo 'Colombia').
controller.getFiscalTaxTypes = (req,res)=>{
    let data = ''
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        const country = info.country ?? 'Colombia';
        let sentence = `
            SELECT
                t.id,
                t.code,
                t.name,
                t.scope
            FROM "Fiscal".taxes t
            JOIN "Fiscal".tax_authorities a ON a.id = t.tax_authority_id
            JOIN "Fiscal".countries c ON c.id = a.country_id
            WHERE c.name = $1
              AND t.active = TRUE
            ORDER BY t.name ASC;
        `
        let consulta = await useDataBase(sentence,[country],1);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.createConcept = (req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk });

    req.on('end', async () => {
        try {
            const info = JSON.parse(data);

            // Crear el concepto
            const insertConceptSQL = `
                INSERT INTO "Ecosystem".concepts
                (
                    company_id,
                    name,
                    account_id, for_balance, for_wallet, "for_cashExit"
                )
                VALUES ($1, $2, $3, $4, $5, $6)
                RETURNING id;
            `;

            const newConcept = await useDataBase(
                insertConceptSQL,
                [
                    info.company_id,
                    info.name,
                    info.account_id,
                    info.for_balance === true,
                    info.for_wallet === true,
                    info.for_cashExit === true,
                ],3);
            let insertIdConcept = parseInt(newConcept.id);
            if (typeof(insertIdConcept) !== "number") {
                console.log('No es número')
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify([false, "Error al crear concepto"]));
            }

            // Insertar impuestos relacionados
            const taxes = info.selectedTaxes; // array de objetos {value: tax_id}

            if (!taxes || taxes.length === 0) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify(true));
            }

            const values = [];
            const rows = taxes
                .map((t, i) => {
                    const p1 = `$${i * 2 + 1}`;
                    const p2 = `$${i * 2 + 2}`;
                    values.push(insertIdConcept, t.value);
                    return `(${p1}, ${p2})`;
                })
                .join(",");

            const insertTaxesSQL = `
                INSERT INTO "Ecosystem".concept_taxes
                (concept_id, tax_id)
                VALUES ${rows};
            `;

            const insertTaxes = await useDataBase(insertTaxesSQL, values, 2);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(insertTaxes));

        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(err));
        }
    });
};

controller.updateConcept = (req, res) => {
    let data = '';

    req.on('data', chunk => {
        data += chunk.toString();
    });

    req.on('error', err => {
        console.error("Error al recibir datos para actualizar el concepto:", err);
        return res.status(500).json({ error: "Error al leer la petición." });
    });

    req.on('end', async () => {
        try {
            let info = {};
            if (data) {
                info = JSON.parse(data);
            }

            const { id } = req.params; 

            if (!id || Object.keys(info).length === 0) {
                return res.status(400).json({ 
                    status: 'Error',
                    message: "Faltan datos para actualizar o el ID del concepto." 
                });
            }

            const [countSuccess, countPrevUses] = await useDataBase(`
                SELECT COUNT(*)
                FROM "Ecosystem".transactions
                WHERE concept_id = $1 AND company_id = $2;
            `, [id, info.company_id], 7);
            
            console.log(`Registros usando este concepto: ${countPrevUses}`);

            /*
            if (countPrevUses > 0 && info.account_id) {
                return res.status(200).json({
                    status: 'Error',
                    message: `No puedes modificar la cuenta asociada a este concepto porque ya tiene (${countPrevUses}) transacciones.`,
                    data: { count: countPrevUses }
                });
            }

            */

            const allowedFields = [
                'account_id', 
                'status', 
                'name', 
                'tag', 
                'for_wallet', 
                'for_balance', 
                'for_cashExit', 
                'order_index'
            ];

            const setClauses = [];
            const values = [];
            let paramIndex = 1;

            for (const [key, value] of Object.entries(info)) {
                if (allowedFields.includes(key)) {
                    // El secreto para que PostgreSQL no rompa con for_cashExit
                    setClauses.push(`"${key}" = $${paramIndex}`);
                    values.push(value);
                    paramIndex++;
                }
            }

            if (setClauses.length === 0) {
                return res.status(400).json({ 
                    status: 'Error',
                    message: "Los campos enviados no son válidos." 
                });
            }

            values.push(id);

            const updateQuery = `
                UPDATE "Ecosystem".concepts
                SET ${setClauses.join(', ')}
                WHERE id = $${paramIndex}
                RETURNING *;
            `;

            const updateResult = await useDataBase(updateQuery, values, 3);

            if (!updateResult) {
                return res.status(404).json({ 
                    status: 'Error',
                    message: "Concepto no encontrado o no se hicieron cambios." 
                });
            }

            return res.status(200).json({
                status: 'OK',
                message: "Concepto actualizado correctamente.",
                data: updateResult
            });

        } catch (error) {
            console.error("Error interno al actualizar concepto:", error);
            return res.status(500).json({ error: "Error interno del servidor." });
        }
    });
};


controller.getConcepts = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = []
        let whereClauses = []

        whereClauses.push('"Ecosystem".concepts.company_id = $1');
        values.push(info.company_id)

        if(info.id != null){
            whereClauses.push(`"Ecosystem".concepts.id = $${values.length + 1}`)
            values.push(info.id)
        }

        if(info.allowedConcepts != undefined){
            whereClauses.push(`"Ecosystem".concepts.id = ANY($${values.length +1})`);
            values.push(info.allowedConcepts);
        }

        if(info.status != null){
            whereClauses.push(`"Ecosystem".concepts.status = ${bindValue(info.status, values)}`);
        }

        const whereQuery = whereClauses.length > 0
                ? `WHERE ${whereClauses.join(" AND ")}`
                : "";

        let sentence = `
            SELECT
                "Ecosystem".concepts.*,
                "Ecosystem".contable_accounts.id AS account_id,
                "Ecosystem".contable_accounts.code,
                "Ecosystem".contable_accounts.name AS account_name
            FROM
                "Ecosystem".concepts
            LEFT JOIN
                "Ecosystem".contable_accounts
            ON
                "Ecosystem".concepts.account_id = "Ecosystem".contable_accounts.id
            ${whereQuery}
            ORDER BY "Ecosystem".concepts.order_index ASC , "Ecosystem".concepts.name ASC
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

/* ELIMINAR CONCEPTOS*/
controller.deleteConcept = (req, res) => {
    let data = '';

    req.on('data', chunk => {
        data += chunk;
    });

    req.on('end', async () => {
        const info = JSON.parse(data);

        // Asegúrate que sea un array de números
        const ids = info.concepts.map(Number);

        const sentence = `
            DELETE FROM "Ecosystem".concepts
            WHERE id = ANY($1::bigint[]);
        `;

        const consulta = await useDataBase(sentence, [ids], 2);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(consulta));
    });

    req.on('error', err => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(err));
    });
};

controller.createPaymentMethod = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        console.log(info)
        let sentence = `
            INSERT INTO "Ecosystem".payment_methods(
                company_id,
                name,
                account_id,
                code,
                currency,
                type,
                status,
                facturation_code, for_balance)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);
        `;
        let consulta = await useDataBase(sentence,[
            info.company_id,
            info.name,
            info.account_id,
            info.code,
            info.currency,
            info.type,
            info.status,
            info.facturation_code,
            info.for_balance === true
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getPaymentMethods = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];

        whereClauses.push(`company_id = $1`);
        values.push(info.company_id)

        whereClauses.push(`status = 'active'`);

        if(info.allowedPaymentMethods != undefined){
            whereClauses.push(`id = ANY($${values.length +1})`);
            values.push(info.allowedPaymentMethods);
        }

        if(info.for_wallet != undefined){
            whereClauses.push(`for_wallet = $${values.length + 1}`);
            values.push(info.for_wallet)
        }

        const whereQuery = whereClauses.length > 0
            ? `WHERE ${whereClauses.join(" AND ")}`
            : "";

        let sentence = `
            SELECT
                id,
                code,
                name,
                currency,
                status,
                account_id,
                for_wallet,
                for_balance,
                facturation_code
            FROM
                "Ecosystem".payment_methods
            ${whereQuery}
            ORDER BY order_index ASC, name ASC;
        `;
        let consulta = await useDataBase(sentence,values,1);;
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getDocParams = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];

        whereClauses.push(`(company_id = 0 OR company_id = $1)`);
        values.push(info.company_id)

        if(info.docType != undefined){
            whereClauses.push(`document_type = $${values.length +1}`)
            values.push(info.docType)
        }
        
        const whereQuery = `WHERE ${whereClauses.join(" AND ")}`;

        let sentence = `
            SELECT * FROM
                "Ecosystem".documents_rules
            ${whereQuery}
            ORDER BY company_id ASC, execution_order ASC
        `

        let consulta = await useDataBase(sentence,values,1);
        let response = {};
        if(consulta[0]){
            response.status = 'OK';
            response.data = consulta[1];
            response.message = 'Reglas obtenidas correctamente'
        }else{
            response.status = 'Error',
            response.data = [],
            response.message = consulta[1]
        }
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(response));
    })
        req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.createTransaction = (req,res)=>{
    let data = ''
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        try {
            const prepared = await utilsController.withTransaction(client => prepareAdvanceDocument(client, info));
            if (prepared.createsAdvance || prepared.usesAdvance) {
                res.status(422).json({ status: 'Error', message: 'Registre los anticipos y sus aplicaciones mediante el recibo o la factura, en una sola operación.' });
                return;
            }
        } catch (error) {
            res.status(error.statusCode ?? 422).json({ status: 'Error', message: error.message });
            return;
        }
        let consulta = await transactionController.createHeader(info);
        const transId = parseInt(consulta.id);

        if(Number.isFinite(transId)){
            await documentController.applyPaymentToDocument(info.doc_id, info.total);
            let resultDetails = await transactionDetailController.createMany(info, transId);
            materializedViewsController.refreshAfterTransaction();
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify([consulta.id,resultDetails]));
        }else{
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(false));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.createTransactionDetail = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            INSERT INTO
                "Ecosystem".transaction_detail
                (
                    transaction_id,
                    account_id,
                    account_type,
                    type,
                    subtotal,
                    total,
                    "paymentMethod_id"
                )
            VALUES
            ($1,$2,$3,$4,$5,$6,$7);
        `
        let consulta = await useDataBase(sentence,[
            info.transaction_id,
            info.account_id,
            info.account_type,
            info.type,
            info.subtotal,
            (info.total).toFixed(5),
            info.paymentMethod_id != undefined? info.paymentMethod_id:undefined
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getTransactions = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        if (info.id != null && !positiveSerial(info.id)) {
            res.writeHead(400, {'Content-Type':'application/json'});
            res.end(JSON.stringify({error:'ID de transacción inválido.'}));
            return;
        }
        if (info.doc_id != null && !positiveSerial(info.doc_id)) {
            res.writeHead(400, {'Content-Type':'application/json'});
            res.end(JSON.stringify({error:'ID de documento inválido.'}));
            return;
        }
        const values = [info.company_id];
        const filters = [];
        if (info.id != null) {
            values.push(positiveSerial(info.id));
            filters.push(`AND "Ecosystem".transactions.id = $${values.length}`);
        }
        if (info.doc_id != null) {
            values.push(positiveSerial(info.doc_id));
            filters.push(`AND "Ecosystem".transactions.doc_id = $${values.length}`);
        }
        let sentence = `
            SELECT
                "Ecosystem".transactions.*,
                "Ecosystem".users.user_name,
                "Ecosystem".users.img AS user_img,
                "Ecosystem".stores.name AS store_name,
                "Ecosystem".concepts.name AS concept_name,
                "Ecosystem".thirdparties.names AS thirdParty_name,
                "Ecosystem".thirdparties.img AS thirdParty_img,
                "Ecosystem".bussines.name AS bussines_name,
                "Ecosystem"."costCenters".name AS costCenter_name,
                'TR' AS docType
            FROM
                "Ecosystem".transactions
            LEFT JOIN
                "Ecosystem".users
            ON
                "Ecosystem".transactions.user_id = "Ecosystem".users.user_id
            LEFT JOIN
                "Ecosystem".stores
            ON
                "Ecosystem".transactions.store_id = "Ecosystem".stores.id
            LEFT JOIN
                "Ecosystem".concepts
            ON
                "Ecosystem".transactions.concept_id = "Ecosystem".concepts.id
                AND "Ecosystem".transactions.company_id = "Ecosystem".concepts.company_id
            LEFT JOIN
                "Ecosystem".thirdparties
            ON
                "Ecosystem".transactions."thirdParty_id" = "Ecosystem".thirdparties.id
            LEFT JOIN
                "Ecosystem".bussines
            ON 
                "Ecosystem".transactions.bussines_id = "Ecosystem".bussines.id
            LEFT JOIN
                "Ecosystem"."costCenters"
            ON
                "Ecosystem".transactions."costCenter_id" = "Ecosystem"."costCenters".id
            WHERE
                "Ecosystem".transactions.company_id = $1
                ${filters.join('\n')}
            ORDER BY "Ecosystem".transactions.created_at DESC;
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



/* ELIMINAR TRASACTIONS */

controller.deleteTransaction = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        const placeholders = info.transactions.map((_, i) => `$${i + 1}`).join(",");
        let sentence = `
                DELETE FROM "Ecosystem".transactions
                WHERE id IN (${placeholders});
            `;
        let consulta = await useDataBase(sentence,[
            info.transactions
        ],2);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


controller.getTransactionDetails = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        if (info.limit != null && (!positiveSerial(info.limit) || Number(info.limit) > 101)) {
            res.writeHead(400, {'Content-Type':'application/json'});
            res.end(JSON.stringify({error:'Límite de detalles inválido.'}));
            return;
        }
        let values = [];
        let whereClauses = [];
        const start = info.start_date || null;
        const end = info.end_date || null;
        const columnDate = '"Ecosystem"."transaction_detail".created_at';

        whereClauses.push(`"Ecosystem".transaction_detail.company_id = $1`)
        values.push(info.company_id)

        if(info.status != undefined){
            whereClauses.push(`"Ecosystem".transaction_detail.status = $${values.length +1}`);
            values.push(info.status)
        }

        if(info.transaction_id != undefined){
            whereClauses.push(`"Ecosystem".transaction_detail.transaction_id = $${values.length +1}`)
            values.push(info.transaction_id)
        }

        if(info.doc_id != undefined){
            whereClauses.push(`"Ecosystem".transactions.doc_id = $${values.length +1}`)
            values.push(info.doc_id)
        }

        if (info.account_code != undefined) {
            whereClauses.push(`"Ecosystem".contable_accounts.code LIKE $${values.length + 1}`);
            values.push(`${info.account_code}%`);
        }

        if(info.account_id != undefined){
            whereClauses.push(`"Ecosystem".transaction_detail.account_id = $${values.length +1}`)
            values.push(info.account_id)
        }
        appendBusinessDateRange({
            whereClauses,
            values,
            column: columnDate,
            start,
            end
        });

        let limitClause = '';
        if (info.limit != null) {
            values.push(positiveSerial(info.limit));
            limitClause = `LIMIT $${values.length}`;
        }

        const whereQuery = `WHERE ${whereClauses.join(" AND ")}`;

        let sentence = `
            SELECT
                "Ecosystem".transaction_detail.*,
                ${columnDate} AT TIME ZONE (${companyTimeZoneSql('$1')}) AS created_at_local,
                (${columnDate} AT TIME ZONE (${companyTimeZoneSql('$1')}))::date AS business_date,
                ${companyTimeZoneSql('$1')} AS business_time_zone,
                "Ecosystem".contable_accounts.name AS concept_name,
                "Ecosystem".contable_accounts.code AS account_code,
                "Ecosystem".transactions.doc_type,
                "Ecosystem".transactions.doc_id,
                "Ecosystem".documents."ownSerial",
                "Ecosystem".payment_methods.name AS payment_name,
                "Ecosystem".thirdparties.names AS thirdParty_name,
                "Ecosystem".thirdparties.img AS thirdParty_img,
                settlement."cashBox_id" AS "cashBox_id",
                settlement.shift_id AS shift_id
            FROM
                "Ecosystem".transaction_detail
            LEFT JOIN
                "Ecosystem".contable_accounts
            ON 
                "Ecosystem".transaction_detail.account_id = "Ecosystem".contable_accounts.id
            LEFT JOIN
                "Ecosystem".payment_methods
            ON 
                "Ecosystem".transaction_detail."paymentMethod_id" = "Ecosystem".payment_methods.id
            LEFT JOIN
                "Ecosystem".thirdparties
            ON
                "Ecosystem".transaction_detail."thirdParty_id" = "Ecosystem".thirdparties.id
            LEFT JOIN
                "Ecosystem".transactions
            ON
                "Ecosystem".transaction_detail.transaction_id = "Ecosystem".transactions.id
            -- LIMIT 1: una línea contable nunca debe repetirse por tener varios cuadres de turno.
            LEFT JOIN LATERAL (
                SELECT ssd."cashBox_id", ssd.shift_id
                FROM "Facturation".shift_settlement_details ssd
                WHERE ssd."transactionDetail_id" = "Ecosystem".transaction_detail.id
                  AND ssd.company_id = "Ecosystem".transaction_detail.company_id
                ORDER BY ssd.id DESC
                LIMIT 1
            ) settlement ON TRUE
            LEFT JOIN
                "Ecosystem".documents
            ON
                "Ecosystem".transactions.doc_id = "Ecosystem".documents.id
            ${whereQuery}
            ORDER BY "Ecosystem".transaction_detail.created_at DESC
            ${limitClause};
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


controller.updateTransactionState = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        console.log('Transacción a actualizar: ');
        console.log(info);
        let sentence1 = `
            UPDATE
                "Ecosystem".transactions
            SET
                status = $1
            WHERE
                id = $2 ;
        `
        let consulta1 = await useDataBase(sentence1,[info.status,info.transaction_id],2);
        if(consulta1){
            let sentence2 = `
                UPDATE
                    "Ecosystem".transaction_detail
                SET
                    status = $1
                WHERE
                    transaction_id = $2 ;
            `
            let consulta2 = await useDataBase(sentence2,[info.status,info.transaction_id],2);
            useDataBase(`REFRESH MATERIALIZED VIEW CONCURRENTLY mv_account_movements;`,[],2);
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify([consulta1,consulta2]));
        }else{
            res.writeHead(200,{'Content-Type':'text/plain'})
            res.end(JSON.stringify(consulta1));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getDocuments = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        if ((info.ownSerial != null && !positiveSerial(info.ownSerial))
            || (info.limint != null && !positiveSerial(info.limint))) {
            res.writeHead(400, {'Content-Type':'application/json'});
            res.end(JSON.stringify({ error: 'Referencia o límite de documento inválido.' }));
            return;
        }
        let values = [];
        let whereClauses = [];
        const startDate = info.start_date ?? info.initialDate ?? null;
        const endDate = info.end_date ?? info.finalDate ?? null;
        const isValidDate = value => {
            if (value == null || value === '') return true;
            if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
            const parsed = new Date(`${value}T00:00:00.000Z`);
            return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
        };

        if (!isValidDate(startDate) || !isValidDate(endDate)) {
            res.writeHead(400, {'Content-Type':'application/json'});
            res.end(JSON.stringify({
                error: 'Las fechas deben tener formato YYYY-MM-DD y ser fechas válidas.'
            }));
            return;
        }
        if (startDate && endDate && startDate > endDate) {
            res.writeHead(400, {'Content-Type':'application/json'});
            res.end(JSON.stringify({
                error: 'La fecha inicial no puede ser posterior a la fecha final.'
            }));
            return;
        }

        whereClauses.push(`"Ecosystem".documents.company_id = $1`);
        values.push(info.company_id)

        if(info.allowedIds !== undefined){
            if(!Array.isArray(info.allowedIds) || info.allowedIds.length > 1000){
                res.writeHead(400, {'Content-Type':'application/json'});
                res.end(JSON.stringify({error:'allowedIds debe ser un arreglo de máximo 1000 IDs.'}));
                return;
            }
            const allowedIds = [...new Set(info.allowedIds.map(String))];
            if(allowedIds.some(id => !/^[1-9]\d*$/.test(id))){
                res.writeHead(400, {'Content-Type':'application/json'});
                res.end(JSON.stringify({error:'allowedIds contiene un ID inválido.'}));
                return;
            }
            if(allowedIds.length === 0){
                res.writeHead(200, {'Content-Type':'text/plain'});
                res.end(JSON.stringify([true, []]));
                return;
            }
            whereClauses.push(`"Ecosystem".documents.id = ANY($${values.length + 1}::bigint[])`);
            values.push(allowedIds);
        }

        if(info.allowedTypes != undefined){
            whereClauses.push(`"Ecosystem".documents.document_type = ANY($${values.length + 1}::document_types[])`);
            values.push(info.allowedTypes);
        }

        // Las órdenes de facturación se consumen en el formulario de factura por estado
        // (solo las activas). Se restringe a este tipo para no alterar a los demás consumidores,
        // que históricamente envían `status` sin que este endpoint lo aplique.
        if (info.status != null && info.filterStatus === true) {
            whereClauses.push(`"Ecosystem".documents.status::text = $${values.length + 1}::text`);
            values.push(info.status);
        } else if(info.status != undefined && Array.isArray(info.allowedTypes) && info.allowedTypes.includes('Facturation Order')){
            whereClauses.push(`"Ecosystem".documents.status = $${values.length + 1}::comercial_state`);
            values.push(info.status);
        }

        let instancePlaceholder;
        if(info.instance_id != undefined){
            values.push(info.instance_id);
            instancePlaceholder = `$${values.length}`;
            whereClauses.push(`di.instance_id = ${instancePlaceholder}`);
        }

        if(info.id != undefined){
            whereClauses.push(`"Ecosystem".documents.id = $${values.length + 1}`);
            values.push(info.id)
        }

        if (info.ownSerial != null) {
            values.push(positiveSerial(info.ownSerial));
            whereClauses.push(`"Ecosystem".documents."ownSerial" = $${values.length}`);
        }

        if(info.thirdParty_id != undefined){
            whereClauses.push(`"Ecosystem".documents."thirdParty_id" = $${values.length + 1}`);
            values.push(info.thirdParty_id)
        }

        appendBusinessDateRange({
            whereClauses,
            values,
            column: '"Ecosystem".documents.created_at',
            start: startDate,
            end: endDate,
            companyPlaceholder: '$1'
        });

        const whereQuery = whereClauses.length > 0
            ? `WHERE ${whereClauses.join(" AND ")}`
            : "";

        const totalColumn = info.includeTotal === true ? ', COUNT(*) OVER() AS "__total_count"' : '';
        // Una instancia de documento puede estar vinculada a varios procesos.
        // Para el asistente se conserva una fila por documento y se exponen los vínculos.
        const instanceJoin = info.includeTotal === true ? `
            LEFT JOIN LATERAL (
                SELECT (array_agg(link.instance_id ORDER BY link.instance_id DESC))[1] AS instance_id,
                       array_agg(link.instance_id ORDER BY link.instance_id DESC) AS instance_ids
                FROM "Ecosystem".docs_instances link
                WHERE link.doc_id = "Ecosystem".documents.id
                ${instancePlaceholder ? `AND link.instance_id = ${instancePlaceholder}` : ''}
            ) di ON true
        ` : `
            LEFT JOIN "Ecosystem".docs_instances di ON "Ecosystem".documents.id = di.doc_id
        `;
        const linkedInstances = info.includeTotal === true ? ', di.instance_ids AS linked_instance_ids' : '';
        let limitClause = '';
        if (info.limint != null) {
            values.push(positiveSerial(info.limint));
            limitClause = `LIMIT $${values.length}`;
        }
        let sentence = `
            SELECT 
                "Ecosystem".documents.*${totalColumn},
                "Ecosystem".documents.created_at AT TIME ZONE (${companyTimeZoneSql('$1')}) AS created_at_local,
                ("Ecosystem".documents.created_at AT TIME ZONE (${companyTimeZoneSql('$1')}))::date AS business_date,
                ${companyTimeZoneSql('$1')} AS business_time_zone,
                COALESCE("Ecosystem".documents.instance_id, di.instance_id) AS instance_id,
                "Process".process_instance."ownSerial" as "instanceOwnSerial" ${linkedInstances}
            FROM
                "Ecosystem".documents
            ${instanceJoin}
            LEFT JOIN
                "Process".process_instance
            ON
                di.instance_id = "Process".process_instance.id
            ${whereQuery}
            ORDER BY id DESC, document_type ASC
            ${limitClause}
        ;`;

        let consulta = await useDataBase(sentence,values,1);
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getParamDocsOptions = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let values = [];
        let whereClauses = [];

        values.push(info.company_id);
        whereClauses.push(`a.company_id = $${values.length}`);

        if(info.user_id != undefined){
            values.push(info.user_id);
            whereClauses.push(`a.user_id = $${values.length}`);
        }

        const whereQuery = whereClauses.length > 0
            ? `WHERE ${whereClauses.join(" AND ")}`
            : "";

        // El id devuelto es el del acceso (paramdoc_id); la plantilla aporta el contenido.
        let sentence = `
            SELECT a.id, t.name, t.description, t.config
                FROM "Custom"."parametricDocThirdPartyAccess" a
                JOIN "Custom"."docParametricTemplates" t
                  ON t.id = a.template_id
                 AND (t.company_id = a.company_id OR t.company_id = 0)
            ${whereQuery}
            ORDER BY a.id;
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

controller.getSalute = (req,res)=>{
    console.log('Recibido')
    req.on('end',async()=>{
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end('Respuesta del servidor');
    })
}


controller.getThirdParties = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end', async () => {
        let info = data !== undefined ? JSON.parse(data) : {};
        let values = [];
        let whereClauses = [];

        whereClauses.push(`"Ecosystem".thirdparties.company_id = $1`);
        values.push(info.company_id);

        if(info.id != undefined){
            whereClauses.push(`"Ecosystem".thirdparties.id = $${values.length +1}`)
            values.push(info.id)
        }

        if(info.identificationNumber != undefined){
            whereClauses.push(`"Ecosystem".thirdparties.indentification_number = $${values.length + 1}`)
            values.push(`${info.identificationNumber}`.trim())
        }

        if(info.type != undefined){
            const thirdPartyType = `${info.type}`.trim().toLowerCase();
            if(thirdPartyType === 'supplier'){
                values.push('supplier','both');
                whereClauses.push(`"Ecosystem".thirdparties.type IN ($${values.length - 1}, $${values.length})`)
            }else{
                values.push(thirdPartyType)
                whereClauses.push(`"Ecosystem".thirdparties.type = $${values.length}`)
            }
        }

        const whereQuery = `WHERE ${whereClauses.join(" AND ")}`;
        
        // 1. Columnas básicas
        let selectColumns = `
            "Ecosystem".thirdParties.*
        `;

        // 2. Joins dinámicos
        let joinClause = "";
        // Si se requiere información comercial, añadimos las columnas y el JOIN
        if (info.comercialInfo === true) {
            // Ajustado a los nuevos campos de la MV de Cartera.
            // Etapa 6 (refactor terceros): los datos fiscales ya NO se leen de
            // "Ecosystem"."thirdPartyTaxInfo" sino de la vista de compatibilidad
            // "Fiscal".v_third_party_current_tax_info (mismo shape + campos extra
            // que antes no se devolvían: regime, retention_type, economic_activity,
            // attachedRut y municipality_name).
            selectColumns += `,
                ci.credit,
                ci.credit_value,
                ci.credit_term,
                ci.interest_rate,
                ci.comercial_state,
                ci.aviable_credit,
                tti."IVA_responsability",
                tti.municipality_id,
                tti.dv,
                tti.nature AS "thirdParty_nature",
                tti."identidicationType_id",
                tti.regime,
                tpl."priceList_id" AS "thirdPartyPricesList_id",
                tti.retention_type,
                tti.economic_activity,
                tti."attachedRut",
                tti.municipality_name,
                COALESCE(legacy_tti."taxConfig", '{}'::jsonb) AS "taxConfig",
                COALESCE(b.total_debt, 0) AS "thirdParty_totalDebt",
                COALESCE(b.total_paid, 0) AS "thirdParty_totalPaid",
                COALESCE(b.balance, 0) AS "thirdParty_balance",
                COALESCE(b.current_balance, 0) AS "thirdParty_currentBalance",
                COALESCE(b.overdue_balance, 0) AS "thirdParty_overdueBalance"
            `;

            joinClause = `
                LEFT JOIN "Ecosystem"."thirdPartyComercialInfo" ci
                    ON "Ecosystem".thirdparties.id = ci."thirdParty_id"
                LEFT JOIN "Inventory"."thirdparties_pricesList" tpl
                    ON "Ecosystem".thirdparties.id = tpl."thirdParty_id" 
                LEFT JOIN "Ecosystem".mv_thirdparty_account_balances b
                    ON "Ecosystem".thirdparties.id = b."thirdParty_id"
                    AND "Ecosystem".thirdparties.company_id = b.company_id
                LEFT JOIN "Fiscal".v_third_party_current_tax_info tti
                    ON "Ecosystem".thirdparties.id = tti."thirdParty_id"
                    AND "Ecosystem".thirdparties.company_id = tti.company_id
                LEFT JOIN "Ecosystem"."thirdPartyTaxInfo" legacy_tti
                    ON "Ecosystem".thirdparties.id = legacy_tti."thirdParty_id"
                    AND "Ecosystem".thirdparties.company_id = legacy_tti.company_id
            `;
        }

        // 3. Construcción de la sentencia final
        let sentence = `
            SELECT
                ${selectColumns}
            FROM
                "Ecosystem".thirdParties
            ${joinClause}
            ${whereQuery}
            ORDER BY "Ecosystem".thirdParties.names ASC
            ${limitClause(info.limit, values)}
            ;
        `; 

        let consulta = await useDataBase(sentence, values, 1);
        res.writeHead(200, { 'Content-Type': 'application/json' }); // application/json es más profesional
        res.end(JSON.stringify(consulta));
    });
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.getThirdPartyDetails = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let sentence = `
            SELECT
                "Ecosystem".thirdParties.*,
                COALESCE(tti."taxConfig", '{}'::jsonb) AS "taxConfig"
            FROM
                "Ecosystem".thirdParties
            LEFT JOIN
                "Ecosystem"."thirdPartyTaxInfo" tti
            ON
                "Ecosystem".thirdParties.id = tti."thirdParty_id"
                AND "Ecosystem".thirdParties.company_id = tti.company_id
            WHERE
                "Ecosystem".thirdParties.company_id = $1
                AND "Ecosystem".thirdParties.id = $2 ;
        `;
        let consulta = await useDataBase(sentence,[
            info.company_id,
            info.id
        ],1)
        res.writeHead(200,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


// Crear Nuevo Tercero

// Etapa 5 (refactor terceros): la lógica vive en thirdPartyService, que escribe
// el modelo legacy (fuente de verdad) y sincroniza el modelo "Fiscal".
controller.createThirdParty = (req, res) => {
    let data = '';
    req.on('data', chunk => {
        data += chunk;
    });

    req.on('end', async () => {
        try {
            const info = JSON.parse(data);
            const result = await thirdPartyService.register(info);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(result));
        } catch (err) {
            console.error('Error en createThirdParty:', err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify([false, err.message || err]));
        }
    });

    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
};

// Actualización parcial unificada de tercero. Este endpoint público recibe
// company_id en el cuerpo para mantener el alcance de la operación.
controller.updateThirdParty = async (req, res) => {
    try {
        const info = req.body;
        if (!info || typeof info !== 'object' || Array.isArray(info)) {
            return res.status(400).json({ ok: false, code: 'INVALID_REQUEST_BODY', message: 'El cuerpo debe ser un objeto JSON.' });
        }
        const result = await thirdPartyService.update({
            ...info,
            company_id: info.company_id,
            performed_by: 'api'
        });
        return res.status(200).json(result);
    } catch (err) {
        if (err?.code === '23505') {
            return res.status(409).json({ ok: false, code: 'THIRD_PARTY_DUPLICATE', message: 'La identificación ya está registrada para esta compañía.' });
        }
        const statusCode = Number(err?.statusCode) || 500;
        if (statusCode >= 500) console.error('Error en updateThirdParty:', err);
        return res.status(statusCode).json({
            ok: false,
            code: err?.code || 'THIRD_PARTY_UPDATE_FAILED',
            message: statusCode >= 500 ? 'No fue posible actualizar el tercero.' : (err?.message || 'No fue posible actualizar el tercero.')
        });
    }
};

// Bloqueo/desbloqueo de terceros (capacidad nueva del modelo Fiscal, Etapa 5)
controller.blockThirdParty = (req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', async () => {
        try {
            const info = JSON.parse(data);
            const result = await thirdPartyService.block(info);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(result));
        } catch (err) {
            console.error('Error en blockThirdParty:', err);
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify([false, err.message || err]));
        }
    });
    req.on('error', (err) => {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end(JSON.stringify(err));
    });
};

controller.unblockThirdParty = (req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', async () => {
        try {
            const info = JSON.parse(data);
            const result = await thirdPartyService.unblock(info);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(result));
        } catch (err) {
            console.error('Error en unblockThirdParty:', err);
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify([false, err.message || err]));
        }
    });
    req.on('error', (err) => {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end(JSON.stringify(err));
    });
};


// Eliminar Terceros

controller.deleteThirdParty = (req,res)=>{
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        try {
            let info = JSON.parse(data);
            // Etapa 5: audita snapshot antes de borrar; el CASCADE limpia el
            // modelo Fiscal. Los movimientos contables se validan en el servicio.
            let consulta = await thirdPartyService.remove(info);
            res.writeHead(200,{'Content-Type':'application/json'})
            res.end(JSON.stringify(consulta));
        } catch (err) {
            console.error('Error en deleteThirdParty:', err);
            res.writeHead(err.statusCode ?? 500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                status: 'Error',
                code: err.code ?? 'THIRD_PARTY_DELETE_ERROR',
                message: err.message || 'No se pudo eliminar el tercero.',
                dependencies: err.dependencies ?? {}
            }));
        }
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}


// Ai_asistant Actions

controller.processAiRequest= (req,res)=>{
    let data = ''
    req.on('data',chunk=>{
        data += chunk
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        let validatePrompt = await isRelevanPrompt(info.text);
        if(validatePrompt.relevant){
            let newRes = await send_API_AI(info.text,info.userInfo,info.attached)
            validatePrompt.AI_response = newRes;
        }
        res.writeHead(200,{'Content-Type':'text/plain'});
        res.end(JSON.stringify(validatePrompt));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
}

controller.processCustomAiRequest = (req, res) => {
    let data = '';

    req.on('data', chunk => {
        data += chunk;
    });

    req.on('end', async () => {
        try {
            const info = JSON.parse(data);

            if (!info.masterPrompt || !info.prompt) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({
                    ok: false,
                    error: 'masterPrompt y prompt son requeridos.'
                }));
                return;
            }

            const result = await sendCustom_API_AI(info);
            res.writeHead(result.ok ? 200 : 502, {
                'Content-Type': 'application/json'
            });
            res.end(JSON.stringify(result));
        } catch (err) {
            console.error('Error en processCustomAiRequest:', err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                ok: false,
                error: err.message || 'No se pudo procesar la tarea de IA.'
            }));
        }
    });

    req.on('error', err => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
    });
};


const ANALYTIC_COLUMNS = Object.freeze(['id', 'created_at', 'status', 'document_type', 'document_number']);

controller.getDocAnalyticDocNumber = async (req, res) => {
    let data = '';
    req.on('data', chunk => data += chunk);

    req.on('end', async () => {
        try {
            const info = JSON.parse(data);

            if (!info.doc_type) {
                return res.status(400).json({ error: "'doc_type' es requerido" });
            }

            // Periodo: DAY, MONTH, YEAR
            const rawPeriod = info.period || req.query.period || "MONTH";
            const period = rawPeriod.toUpperCase();

            const truncUnit =
                period === "DAY" ? "day" :
                period === "YEAR" ? "year" :
                "month"; // default

            const labelFormat =
                period === "DAY" ? 'YYYY-MM-DD' :
                period === "YEAR" ? 'YYYY' :
                'YYYY-MM';

            console.log(`🕒 Agrupando por: ${period}`);

            const tableName = `"Ecosystem".documents`;

            const noFilters =
                !info.dateStart &&
                !info.dateEnd &&
                !info.status &&
                !info.filterValue &&
                !info.orderBy &&
                !info.limit;

            // 1️⃣ SIN FILTROS
            if (noFilters) {
                const sentence = `
                    SELECT
                        TO_CHAR(DATE_TRUNC('${truncUnit}', created_at), '${labelFormat}') AS label,
                        COUNT(*) AS total
                    FROM ${tableName}
                    WHERE document_type = $1
                    GROUP BY DATE_TRUNC('${truncUnit}', created_at)
                    ORDER BY DATE_TRUNC('${truncUnit}', created_at) ASC;
                `;

                const consulta = await useDataBase(sentence, [info.doc_type], 1);
                return res.status(200).json(consulta);
            }

            // 2️⃣ CON FILTROS
            const whereClauses = [`doc_type = $1`];
            const values = [info.doc_type];
            let paramIndex = 2;

            if (info.dateStart) {
                whereClauses.push(`created_at >= $${paramIndex++}`);
                values.push(info.dateStart);
            }

            if (info.dateEnd) {
                whereClauses.push(`created_at <= $${paramIndex++}`);
                values.push(info.dateEnd);
            }

            if (info.status) {
                whereClauses.push(`status = $${paramIndex++}`);
                values.push(info.status);
            }

            if (info.filterValue && allowedIdentifier(info.filterField, ANALYTIC_COLUMNS)) {
                whereClauses.push(`${info.filterField} LIKE $${paramIndex++}`);
                values.push(`%${info.filterValue}%`);
            }

            const whereQuery = `WHERE ${whereClauses.join(" AND ")}`;

            const orderQuery = allowedIdentifier(info.orderBy, [...ANALYTIC_COLUMNS, 'label', 'total'])
                ? `ORDER BY ${info.orderBy} ${info.orderDirection === "DESC" ? "DESC" : "ASC"}`
                : `ORDER BY DATE_TRUNC('${truncUnit}', created_at) ASC`;

            const limitQuery = info.limit ? `LIMIT ${parseInt(info.limit)}` : "";

            const sentence = `
                SELECT
                    TO_CHAR(DATE_TRUNC('${truncUnit}', created_at), '${labelFormat}') AS label,
                    COUNT(*) AS total
                FROM ${tableName}
                ${whereQuery}
                GROUP BY DATE_TRUNC('${truncUnit}', created_at)
                ${orderQuery}
                ${limitQuery};
            `;

            console.log("🧩 SQL generado:", sentence, values);

            const consulta = await useDataBase(sentence, values, 1);
            return res.status(200).json(consulta);

        } catch (err) {
            console.error("⚠️ Error:", err);
            res.status(500).json({ error: "Error procesando la solicitud", detail: err.message });
        }
    });
};



controller.getTransactionsData = async (req, res) => {
    let data = '';
    req.on('data',chunk=>{
        data += chunk;
    })
    req.on('end',async()=>{
        let info = JSON.parse(data);
        const period = (req.query.period || "MONTH").toUpperCase();
        let format;
        if (period === "DAY") format = "%Y-%m-%d";
        else if (period === "YEAR") format = "%Y";
        else format = "%Y-%m";
        let values = [];
        let whereClauses = [];
        if(info.doc_type != null){
            whereClauses.push('"Ecosystem".transactions.doc_type = $1');
            values.push(info.doc_type);
        }
        const whereQuery = whereClauses.length > 0
                ? `WHERE ${whereClauses.join(" AND ")}`
                : "";

        const sentence = `
        SELECT
            TO_CHAR(created_at, 'YYYY-MM') AS label,
            SUM("total") AS total
        FROM "Ecosystem".transactions
        ${whereQuery}
        GROUP BY TO_CHAR(created_at, 'YYYY-MM')
        ORDER BY TO_CHAR(created_at, 'YYYY-MM') ASC;

        `;
        const consulta = await useDataBase(sentence, values, 1);
        res.writeHead(200,{'Content-Type':'text/plain'});
        res.end(JSON.stringify(consulta));
    })
    req.on('error',(err)=>{
        res.writeHead(500,{'Content-Type':'text/plain'})
        res.end(JSON.stringify(err));
    })
};

controller.getDocAnalyticDocNumberTable = async (req, res) => {
        let data = '';
        req.on('data', chunk => {
            data += chunk;
        });
        req.on('end', async () => {
                let info = JSON.parse(data)
                if (!info.type) {
                    console.warn("⚠️ 'type' no recibido en el cuerpo de la solicitud");
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({ error: "'type' es requerido" }));
                }
                const period = (req.query.period || "MONTH").toUpperCase();
                let format;
                if (period === "DAY") format = "%Y-%m-%d";
                else if (period === "YEAR") format = "%Y";
                else format = "%Y-%m";

                // El tipo forma parte del nombre de la tabla: solo letras y guion bajo.
                if (!/^[A-Za-z_]{1,40}$/.test(info.doc_type ?? '')) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({ error: 'doc_type no válido' }));
                }

                const tableName = info.doc_type === 'TRS'
                    ? '"Ecosystem".transaction_detail'
                    : `"Ecosystem".documents.${info.doc_type}`;

                const sentence = `
                    SELECT 
                        DATE_FORMAT(created_at, '${format}') AS period,
                        COUNT(*) AS total_docs
                    FROM ${tableName}
                    ${info.doc_type != 'TRS'? `
                    WHERE
                        doc_type = $1;
                        `:''}
                    GROUP BY DATE_FORMAT(created_at, '${format}')
                    ORDER BY period;
                `;

                const consulta = await useDataBase(sentence, [info.doc_type], 1);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(consulta));
        });

        req.on('error', (err) => {
            console.error("⚠️ Error en la recepción de datos:", err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Error en la recepción de datos", detail: err.message }));
        });
};


// Update Properties

    // ThirdParties General Info
    controller.updateThirdPartyGeneralInfo = (req,res)=>{
        let data = '';
        req.on('data', chunk => {
            data += chunk;
        });
        req.on('end',async()=>{
            try {
                let info = JSON.parse(data);
                // Etapa 5: legacy UPDATE + sync de roles Fiscal si cambió el type.
                let consulta = await thirdPartyService.updateGeneralInfo(info);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(consulta));
            } catch (err) {
                console.error('Error en updateThirdPartyGeneralInfo:', err);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify([false, err.message || err]));
            }
        })
        req.on('error', (err) => {
            console.error("⚠️ Error en la recepción de datos:", err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Error en la recepción de datos", detail: err.message }));
        });
    }


    // ThirdPartties comercialInfo
    controller.updateThirdPartyComercialInfo = (req,res)=>{
        let data = '';
        req.on('data', chunk => {
            data += chunk;
        });
        req.on('end',async()=>{
            try {
                let info = JSON.parse(data);
                // Etapa 5: legacy UPDATE + status de la relación Fiscal + auditoría.
                let consulta = await thirdPartyService.updateComercialInfo(info);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(consulta));
            } catch (err) {
                console.error('Error en updateThirdPartyComercialInfo:', err);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify([false, err.message || err]));
            }
        })
        req.on('error', (err) => {
            console.error("⚠️ Error en la recepción de datos:", err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Error en la recepción de datos", detail: err.message }));
        });
    }

    // Thirdparties taxparty
    controller.updateThirdPartyTaxInfo = (req, res) => {
        let data = '';
        req.on('data', chunk => {
            data += chunk;
        });
        req.on('end', async () => {
            try {
                let info = JSON.parse(data);
                // Etapa 5: legacy UPDATE + INSERT de nueva clasificación Fiscal
                // por cada tipo cuyo valor cambió (historia, nunca UPDATE).
                let consulta = await thirdPartyService.updateTaxInfo(info);

                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(consulta));

            } catch (err) {
                console.error("🚨 Error al actualizar información fiscal:", err);
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: "Error al procesar los datos", detail: err.message }));
            }
        });

        req.on('error', (err) => {
            console.error("⚠️ Error en la recepción de datos:", err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: "Error en la recepción de datos", detail: err.message }));
        });
    };

export default controller;
