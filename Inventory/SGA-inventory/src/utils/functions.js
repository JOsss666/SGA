
import { urlSer } from "../App";
import Papa from 'papaparse';
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';

export async function postInfo(route,informacion){
    console.log('Funcion post');
    return new Promise((resolve, reject) => {
        console.log(urlSer+route)
        const companyId = informacion && typeof informacion === 'object'
            ? informacion.company_id
            : undefined;
        fetch(urlSer + route ,{
            method: 'POST',
            credentials: 'include',
            headers: {
                'Content-Type': 'application/json',
                ...(companyId != null ? {'X-SGA-Company-Id': String(companyId)} : {})
            },
            body: JSON.stringify(informacion)
        })
        .then(response =>{
            if(response.ok == false){
                return response.json().then(err => {
                    reject(err);
                });
            }
            return response.json()
        })
        .then(data=>{
            resolve(data)
        })
    })
}

export async function getInfo(route, { companyId, params = {} } = {}) {
    console.log('Funcion get');
    return new Promise((resolve, reject) => {
        const query = new URLSearchParams(params);

        // Compatibilidad con el controller actual, que obtiene company_id
        // desde req.query. El header es el contexto seguro usado por
        // requireCompanyAccess cuando la ruta tiene middleware de sesión.
        if (companyId != null && !query.has('company_id')) {
            query.set('company_id', String(companyId));
        }

        const requestUrl = `${urlSer}${route}${query.size ? `?${query.toString()}` : ''}`;
        console.log(requestUrl);
        
        fetch(requestUrl, {
            method: 'GET',
            credentials: 'include',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                ...(companyId != null ? {'X-SGA-Company-Id': String(companyId)} : {})
            }
        })
        .then(response => {
            if (response.ok === false) {
                // Manejo de errores (404, 500, etc)
                return response.json().then(err => {
                    reject(err);
                });
            }
            return response.json();
        })
        .then(data => {
            resolve(data);
        })
        .catch(error => {
            // Manejo de errores de red o conexión
            reject(error);
        });
    });
}

export async function parseToXlsx(info, download, columns, name) {
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet(name || "Hoja1");

    // 1. Añadir Título y Metadatos (Filas superiores)
    worksheet.mergeCells('A1:D1');
    const titleCell = worksheet.getCell('A1');
    titleCell.value = (name || "Informe SGA").toUpperCase();
    titleCell.font = { size: 16, bold: true };

    worksheet.getCell('A2').value = `Fecha de generación: ${new Date().toLocaleString()}`;
    worksheet.getCell('A3').value = `Total de registros: ${info.length}`;
    
    // Espacio antes de la tabla
    const startRow = 5; 

    // 2. Definir Columnas
    if (columns && Array.isArray(columns)) {
        worksheet.getRow(startRow).values = columns.map(col => col.header);
        // Mapear las llaves para insertar los datos después
        var columnKeys = columns.map(col => col.key);
    } else {
        const keys = Object.keys(info[0] || {});
        worksheet.getRow(startRow).values = keys;
        var columnKeys = keys;
    }

    // 3. Estilizar el Encabezado (Color de fondo y texto)
    const headerRow = worksheet.getRow(startRow);
    headerRow.eachCell((cell) => {
        cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: '#262626' } // Azul corporativo
        };
        cell.font = { color: { argb: 'FFFFFF' }, bold: true };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    // 4. Añadir los Datos
    info.forEach((item) => {
        const rowData = columnKeys.map(key => item[key]);
        worksheet.addRow(rowData);
    });

    // 5. Ajustar ancho de columnas automáticamente
    worksheet.columns.forEach(column => {
        column.width = 20;
    });

    // 6. Generar el archivo
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });

    if (download) {
        saveAs(blob, `${name || "archivo"}.xlsx`);
    } else {
        return blob;
    }
}

export async function parseCashBoxeToXlsx(data,title) {

    console.log(data)

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Resumen de Cierre');

    // 1. Encabezado General del Reporte
    worksheet.mergeCells('A1:F1');
    const mainTitle = worksheet.getCell('A1');
    mainTitle.value = ` - ${title}`;
    mainTitle.font = { size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
    mainTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '262626' } };
    mainTitle.alignment = { horizontal: 'center' };

    worksheet.getCell('A2').value = `Generado el: ${new Date().toLocaleString()}`;
    
    let currentRow = 4;

    // 2. Iterar por cada Método de Pago
    data.forEach((group) => {
        // Título de la Sección (Método de Pago)
        worksheet.mergeCells(`A${currentRow}:F${currentRow}`);
        const methodCell = worksheet.getCell(`A${currentRow}`);
        methodCell.value = group.paymentMethod_name.toUpperCase();
        methodCell.font = { bold: true, size: 12 };
        methodCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E5E5E5' } };
        
        currentRow++;

        // Encabezados de la tabla de transacciones
        const headers = ['Instancia', 'Documento', 'Concepto', 'Tercero', 'Sub-total', 'Total','Fecha'];
        const headerRow = worksheet.getRow(currentRow);
        headerRow.values = headers;
        headerRow.font = { bold: true };
        headerRow.eachCell(cell => {
            cell.border = { bottom: { style: 'thin' } };
        });

        currentRow++;

        let subtotalMetodo = 0;

        // 3. Insertar Transacciones del método
        group.attached_trs?.forEach(trans => {
            const row = worksheet.addRow([
                trans.instance_serial? `${trans.process_code}#${trans.instance_serial}` : '---',
                trans.doc_type || '---',
                trans.concept_name || '---',
                trans.thirdparty_name || '---',
                trans.subTotal || '---',
                trans.total || 0,
                trans.created_at || '---'
            ]);
            
            // Formato de moneda para la columna Total (F)
            row.getCell(6).numFmt = '"$"#,##0';
            subtotalMetodo += (trans.amount || 0);
            currentRow++;
        });

        // 4. Fila de Subtotal por método
        const totalRow = worksheet.getRow(currentRow);
        totalRow.getCell(5).value = `Total ${group.paymentMethod_name}:`;
        totalRow.getCell(5).font = { bold: true };
        totalRow.getCell(6).value = group.net_balance;
        totalRow.getCell(6).font = { bold: true };
        totalRow.getCell(6).numFmt = '"$"#,##0';

        currentRow += 2; // Espacio entre secciones
    });

    // Ajustar anchos de columna
    worksheet.columns = [
        { width: 15 }, // ID
        { width: 15 }, // Tipo
        { width: 35 }, // Descripción
        { width: 25 }, // Cliente
        { width: 20 }, // Fecha
        { width: 15 }, // Total
    ];

    // 5. Descarga
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    saveAs(blob, `${name}_${new Date().getTime()}.xlsx`);
}

export  async function parseToCsv(info,download,name){
    const newCsv = Papa.unparse(info);
    const blob = new Blob([newCsv],{type:"text/csv;charset=utf-8;"})
    let blobUrl = URL.createObjectURL(blob)
    let newLinkDownload = document.createElement("a");
    newLinkDownload.href = blobUrl;
    newLinkDownload.setAttribute("download",name? name:"SGA - descarga.csv");
    if(download){
        newLinkDownload.click();
    }else{
        return newLinkDownload;
    }
}

export async function componentToPdf(component,download = true,options = {},name = "SGA-descarga.pdf") {
    const { title = "", scale = 2 } = options;

    // Asegurar que todas las imágenes dentro del componente estén cargadas
    await Promise.all(
        Array.from(component.getElementsByTagName("img")).map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((resolve) => {
            img.onload = resolve;
            img.onerror = resolve;
        });
        })
    );

    // Guardar estilos originales
    const originalOverflow = component.style.overflow;
    const originalHeight = component.style.height;

    // Expandir el componente para capturar todo (en caso de scroll)
    component.style.overflow = "visible";
    component.style.height = "auto";

    // Capturar el contenido
    const canvas = await html2canvas(component, {
        scale,
        useCORS: true,
        scrollY: 0,
        logging: false,
        backgroundColor: "#ffffff",
    });

    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF("p", "mm", "a4");

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pageWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = 0;

    // Si hay título, lo añadimos al inicio
    if (title) {
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(16);
        const textWidth = pdf.getTextWidth(title);
        pdf.text(title, (pageWidth - textWidth) / 2, 15); // centrado
        position = 25; // espacio para el título
    }

    // Añadir imagen (primera página)
    pdf.addImage(imgData, "PNG", 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    // Agregar páginas adicionales si es necesario
    while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
    }

    // Restaurar estilos originales
    component.style.overflow = originalOverflow;
    component.style.height = originalHeight;

    // Descargar o retornar el PDF
    if (download) {
        pdf.save(name);
    } else {
        return pdf;
    }
}


export function copyToClipBoard(text){
    navigator.clipboard.writeText(text)
    .catch(err => {
        console.error('Error al copiar:', err);
    });
}


export function moneyFormat(value){
  // Manejo de undefined, null o valores no numéricos
    if (value === undefined || value === null || isNaN(value) || value === '') {
        return '0'; // O puedes retornar 'N/A' según tu preferencia
    }

    // Usamos Intl.NumberFormat para máxima eficiencia
    // 'de-DE' usa el punto como separador de miles
    return new Intl.NumberFormat('de-DE').format(value);

}

export const formatDate = (date,noHour)=>{
        if(date != undefined){
            let x = date.split('T');
            let newDate = `${x[0]}`;
            if(!noHour){
                newDate += ` ${x[1].substring(0,5)}`
            }
            return newDate;
        }
        return `--/--/--`
    }

export async function uploadFileInChunks(file,setAdvancePercent){
    
    const chunkSize = 5 * 1024 * 1024; // 5MB
    const totalChunks = Math.ceil(file.size / chunkSize);
    const fileId = `${Date.now()}-${file.name}`;

    for (let index = 0; index < totalChunks; index++) {
        const start = index * chunkSize;
        const end = Math.min(start + chunkSize, file.size);
        const chunk = file.slice(start, end);

        const formData = new FormData();
        formData.append("chunk", chunk);
        formData.append("fileId", fileId);
        formData.append("chunkIndex", index);
        formData.append("totalChunks", totalChunks);
        formData.append("fileName", file.name);

        const res = await fetch("http://localhost:3000/upload-chunk", {
        method: "POST",
        body: formData,
        });

        if (!res.ok) throw new Error(`Error subiendo chunk ${index + 1}`);
        console.log(`✅ Chunk ${index + 1}/${totalChunks} subido`);
    }

    // Avisar al servidor que ya se subieron todos
    const finalizeRes = await fetch("http://localhost:3000/merge-chunks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId, fileName: file.name }),
    });

    return await finalizeRes.json();
}


export async function getAttached(type,attached,paramsDB) {

    const reportSources = {
        reportOPS:{path:'/process/getOp', params:{type:'OP'}},
        reportOCS:{path:'/process/getDocuments', params:{type:'OC'}},
        reportDCS:{path:'/process/getDocuments', params:{type:'DC'}},
        reportFVS:{path:'/process/getDocuments', params:{type:'FV'}},
        reportCIS:{path:'/process/getDocuments', params:{type:'CI'}},
        reportTRS:{path:'/process/getDocuments', params:{type:'TR'}},
        reportBalance:{path:'/contability/contabiltyController', params:{allAccounts:true}},
        reportKardex:{path:'/inventory/getKardex'},
        reportProcesses:{path:'/process/getProcessInstances', params:{status:['active','pending']}},
        reportEficiency:{path:'/process/getEficincyUsers'},
        reportBriefCases:{path:'/getThirdParties', params:{comercialInfo:true}},
        reportCashBoxesClose:{path:'/facturation/getRegisterShift'},
        reportProcessInstanceHistorial:{path:'/process/getInstanceHistorial'},
        reportZjClicks:{path:'/zj852/getHistorialClicksControl'},
        reportZjServices:{path:'/zj852/getServiceMovements'},
        reportZjClicksAudit:{path:'/zj852/getAuditClicksReport'},
        // Mes en curso, igual que el periodo por defecto de SalesReport.
        reportSales:{path:'/facturation/getMonthlySalesReport', params:()=>{
            const today = new Date();
            const end = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
            return {start_date:`${end.slice(0, 7)}-01`, end_date:end};
        }},
        // Este endpoint responde {status, summary} en lugar de [ok, data].
        reportAdvances:{path:'/treasury/getCompanyAdvances', normalize:response => (
            response?.status === 'OK' ? [true, response.summary] : [false]
        )}
    };

    if (type !== 'report' && type !== 'analytics') return undefined;

    const source = reportSources[attached];
    if (!source) throw new Error('El informe seleccionado no está disponible para adjuntar.');

    const rawResponse = await postInfo(source.path, {
        ...paramsDB,
        ...(typeof source.params === 'function' ? source.params() : source.params)
    });
    const response = source.normalize ? source.normalize(rawResponse) : rawResponse;
    if (!response?.[0]) {
        throw new Error('No se pudo cargar el informe seleccionado.');
    }

    return {[attached]:response[1]};

}


export async function ScreenShotElement(elemet,name){
    domtoimage.toPng(elemet)
    .then((dataUrl) => {
        const link = document.createElement('a');
        link.download = name != undefined? name:'captura.png';
        link.href = dataUrl;
        link.click();
    })
    .catch((error) => {
        console.error('Error al generar la imagen:', error);
    });
}


export const uploadFiles = async (files,info) => {
    console.log(info)
    if (!files || files.length === 0) {
        throw new Error("Debe proporcionar al menos un archivo.");
    }

    const formData = new FormData();
    formData.append('info', JSON.stringify(info));
    // Append de varios archivos
    for (let i = 0; i < files.length; i++) {
        formData.append("files", files[i]); // CORRECTO
    }

    try {
        const respuesta = await fetch(urlSer + "/uploadFiles", {
            method: "POST",
            credentials: 'include',
            headers: info?.company_id != null
                ? {'X-SGA-Company-Id': String(info.company_id)}
                : {},
            body: formData,
        });

        if (!respuesta.ok) {
            const errorData = await respuesta.json().catch(() => ({}));
            throw new Error(errorData.mensaje || `Error HTTP: ${respuesta.status}`);
        }
        // Espacio para insertar el adunto en la base de datos

        return await respuesta.json();

    } catch (error) {
        console.error("Error al subir los archivos:", error.message);
        throw error;
    }
};


export const arrayToTree = (flatArray, rootIdValue = null) => {
    // 1. Crear un mapa (Hash Map) de todos los nodos por su ID
    const nodes = {};
    flatArray.forEach(item => {
        let O = item;
        O.children = [];
        nodes[item.id] = O;
    });

    const tree = [];

    Object.values(nodes).forEach(node => {
        const parentId = node.parent_id;
        
        // Si el nodo tiene un padre (y el padre existe en el mapa)
        if (parentId !== rootIdValue && nodes[parentId]) {
            // Añade este nodo al array 'children' de su padre
            nodes[parentId].children.push(node);
        } else {
            // Si es un nodo raíz (parent_id es null o el valor de rootIdValue), 
            // añádelo directamente al array principal del árbol
            tree.push(node);
        }
    });
    
    // Opcional: Ordenar los nodos raíz y los hijos alfabéticamente
    // Esto se recomienda si la consulta SQL no garantiza el orden alfabético
    const sortTree = (arr) => {
        arr.sort((a, b) => a.name.localeCompare(b.name));
        arr.forEach(node => {
            if (node.children.length > 0) {
                sortTree(node.children);
            }
        });
    }
    sortTree(tree);

    return tree;
};

export async function newElectronicInvoide(info){
    let res = await postInfo('/electronicFacturation/invoice',info);
    return(res)
}

export async function newElectronicNote(info){
    let res = await postInfo('/electronicFacturation/note',info);
    return(res)
}

export async function getNumberingRangesElectronicInvoices(companyId, environment) {
    if (companyId == null) {
        throw new Error('No se encontró la compañía activa para consultar los rangos de numeración.');
    }

    const response = await getInfo(
        '/electronicFacturation/getNumberingRanges',
        {
            companyId,
            params: environment ? { environment } : {}
        }
    );

    // El controller actual responde [hasRanges, ranges]. Se conserva también
    // compatibilidad con la futura respuesta { success, data }.
    if (Array.isArray(response)) {
        return Array.isArray(response[1]) ? response[1] : [];
    }

    return Array.isArray(response?.data) ? response.data : [];
}

export async function showActualToken() {
    let res = await getInfo('/electronicFacturation/showActualToken');
    console.log(res);
}

export async function showAPITaxes() {
    let res = await getInfo('/electronicFacturation/taxes');
    console.log(res);
}







// funciones para impresion

export async function printCashRecipt(info,appInfo,barCode){
    console.log(info);

    function generateBarcodeSVG(value) {
        const svgNode = document.createElementNS("http://www.w3.org/2000/svg", "svg");

        JsBarcode(svgNode, value, {
            format: "CODE128",
            width: 2,
            height: 60,
            displayValue: false,
            margin: 0
        });

        return svgNode.outerHTML;
    }

    if (!window.require) {
        alert("Esta función solo está disponible en la App de Escritorio.");
    }
    const qrUrl = await QRCode.toDataURL(`https://facturation.sga360.co/preview/Document/${appInfo.company_key}/${info.doc_id}`)
    const expeditionDate = new Date().toLocaleString();
    let procesqrUrl;
    if(info.instance_id != undefined){
        procesqrUrl= await QRCode.toDataURL(`https://facturation.sga360.co/preview/Process/${appInfo.company_key}/${info.instance_id}`)
    }
    const internalProcessCodeBar = generateBarcodeSVG(`1026n${info.instance_id}`)
    const { ipcRenderer } = window.require('electron');

    const contenidoHTML = `
        <div id="clientOrderContainer" style="
            margin:0;
            width:72mm;
            display:flex;
            flex-direction:column;
            box-sizing:border-box;
            padding:2mm;
            font-family:sans-serif;
        ">
            <div style="
                display:flex;
                justify-content:center;
                margin-bottom:4mm;
                padding:2mm;
            ">
                <img 
                    src="${qrUrl}" 
                    style="width:32mm;height:32mm;"
                />
            </div>

            <h1 style="
                font-size:16px;
                text-align:center;
                margin:0;
            ">
                ${appInfo.legal_name}
            </h1>
            <h3 style="
                font-size:14px;
                font-family:monospace;
                margin:0;
            ">
                ${info.doc_type}#${info.ownSerial}
            </h3>

            <span style="font-size:12px;">
                Concepto: Servicio de impresión digital
            </span>

            <span style="font-size:12px;">
                Tercero: ${info.thirdParty_name}
            </span>

            <span style="font-size:12px;">
                Fecha de generación: ${expeditionDate}
            </span>

            <span style="
                margin:2mm 0;
                width:100%;
                border-bottom:dashed .5mm #000;
                display:block;
            "></span>

            <div style="
                display:flex;
                flex-direction:column;
                padding:1mm;
                gap:.5mm;
            ">
                ${info.paymentMethod.map((element)=>{
                return(`
                    <div style="display:flex;font-size:12px;">
                        <span style="
                            display:inline-block;
                            max-width:50%;
                            white-space:nowrap;
                            overflow:hidden;
                            text-overflow:ellipsis;
                        ">
                            ${element.name}:
                        </span>
                        <strong style="margin-left:auto;">
                            ${Number(element.value).toLocaleString()}
                        </strong>
                    </div>
                `)
            }).join('')}
            </div>

            <span style="
                margin:2mm 0;
                width:100%;
                border-bottom:dashed .5mm #000;
                display:block;
            "></span>

            <div style="display:flex;font-size:12px;">
                <span>TOTAL:</span>
                <strong style="margin-left:auto;">${Number(info.total).toLocaleString()}</strong>
            </div>

            <span style="
                margin:2mm 0;
                width:100%;
                border-bottom:dashed .5mm #000;
                display:block;
            "></span>

            <span style="font-size:12px;">
                Nota:  ${info.description}
            </span>

            <span style="
                margin-top:8mm;
                width:100%;
                border-bottom:solid .2mm #000;
                display:block;
            "></span>

            ${info.instance_id != undefined ? `
                <div style="
                    display:flex;
                    flex-direction:column;
                    justify-content:center;
                    margin-bottom:4mm;
                    padding:4mm 2mm;
                ">
                    <img 
                        src="${procesqrUrl}" 
                        style="width:32mm;height:32mm;margin:2mm auto;"
                    />

                    <h3 style="
                        font-size:14px;
                        font-family:monospace;
                        text-align:center;
                        margin-top:2mm;
                    ">
                        Orden de trabajo #${info.instanceOwnSerial}
                    </h3>
                    <span style="font-size:12px;text-align:center;">
                        Consulte el estado de su proceso en tiempo real.
                    </span>
                </div>
            `:``}
            ${barCode? `
                <div style="
                    margin:0 auto;
                    display:flex;
                    width:50mm;
                ">
                    <div style="
                        width:20mm;
                        height:10mm,
                        margin:0 auto;
                    ">
                        ${internalProcessCodeBar}
                    </div> 
                </div>
            `:`
                <div style="
                    width:100%;
                    padding:4mm;
                    box-sizing:border-box;
                    display:flex;
                    align-items:center;
                    gap:4mm;
                ">
                    <div style="
                            width:22mm;
                            display:flex;
                            borderRadius:4mm;
                            border:solid 1mm #ddd;
                            align-items:flex-end;
                            justify-content:center;
                            gap:4mm;
                        ">
                            <img 
                                src="https://res.cloudinary.com/djjxugmni/image/upload/v1761582964/ChatGPT_Image_7_sept_2025_16_39_37_pc79hk.png"
                                style="
                                    width:100%;
                                    height:25mm;
                                    objectFit:cover;
                                    display:block;"/>
                        </div>
                        <div style="
                            flex:1;
                            display:flex;
                            flex-direction:column;
                            justify-content:center;
                        ">
                            <span style="
                                font-size:16px;
                                font-weight:bold;
                                line-height:1.1;
                            ">SGA 360°</span>
                            <span style="
                                font-size:13px;
                                margin-top:1mm;
                            ">SGA Desarrollos.</span>
                            <span style="
                                font-size:12px;
                                margin-top:2mm;
                            ">Tel: 321 4221021</span>
                            <span style="font-size:12px;">www.sga360.co</span>
                        </div>
                    </div>
            `}
        </div>
    `;

    ipcRenderer.send('print-receipt', contenidoHTML);
}

export async function printClientOrder(info,appInfo,barCode){
    console.log(info);

    function generateBarcodeSVG(value) {
        const svgNode = document.createElementNS("http://www.w3.org/2000/svg", "svg");

        JsBarcode(svgNode, value, {
            format: "CODE128",
            width: 2,
            height: 60,
            displayValue: false,
            margin: 0
        });

        return svgNode.outerHTML;
    }

    if (!window.require) {
        alert("Esta función solo está disponible en la App de Escritorio.");
    }
    const expeditionDate = new Date().toLocaleString();
    const qrUrl = await QRCode.toDataURL(`https://facturation.sga360.co/preview/Document/${appInfo.company_key}/${info.doc_id}`)
    let procesqrUrl;
    if(info.instance_id != undefined){
        procesqrUrl= await QRCode.toDataURL(`https://facturation.sga360.co/preview/Process/${appInfo.company_key}/${info.instance_id}`)
    }
    const internalProcessCodeBar = generateBarcodeSVG(`1026n${info.instance_id}`)
    const { ipcRenderer } = window.require('electron');

    const contenidoHTML = `
        <div style="
            margin:0;
            width:72mm;
            display:flex;
            flex-direction:column;
            box-sizing:border-box;
            background:#fff;
            height:fit-content;
            padding:2mm;
            font-family:sans-serif;
        ">
            <div style="
                display:flex;
                justify-content:center;
                margin-bottom:4mm;
                padding:2mm;
            ">
                <img 
                    src="${qrUrl}" 
                    style="width:32mm;height:32mm;"
                />
            </div>

            <h1 style="
                font-size:16px;
                text-align:center;
                margin:0;
            ">
                ${appInfo.legal_name}
            </h1>
            <h3 style="
                font-size:14px;
                font-family:monospace;
                margin:0;
            ">
                ${info.doc_type}#${info.ownSerial}
            </h3>

            <span style="font-size:12px;">
                Concepto: Servicio de impresión digital
            </span>

            <span style="font-size:12px;">
                Tercero: ${info.thirdParty_name}
            </span>

            <span style="font-size:12px;">
                Fecha de generación: ${expeditionDate}
            </span>

            <span style="
                margin:2mm 0;
                width:100%;
                border-bottom:dashed .5mm #000;
                display:block;
            "></span>

            <div style="display: flex; border: solid 0.5mm #000; padding: 1mm; font-size: 10px; font-weight: bold; margin-bottom: 3mm;">
                <span style="width: 50%;">Item</span>
                <span style="width: 20%; text-align: center;">Unidades</span>
                <span style="width: 30%; text-align: right;">Valor</span>
            </div>

            <div style="display: flex; flex-direction: column; padding: 1mm;">
                ${info.services.map((element) => {
                    return `
                        <div style="display: flex; font-size: 10px; border-bottom: dashed 0.3mm #000; padding-top: 1mm; padding-bottom: 2mm; margin-bottom: 1mm; align-items: center;">
                            <span style="width: 50%; line-height: 1.2;">${element.name}</span>
                            <span style="width: 20%; text-align: center;">${element.units}</span>
                            <strong style="width: 30%; text-align: right;">
                                ${moneyFormat(parseFloat(element.value))}
                            </strong>
                        </div>
                    `;
                }).join('')}
            </div>

            <div style="display:flex;fontSize:10px;marginTop:2mm;">
                <span>TOTAL:</span>
                <strong style="margin-left:auto;">${Number(info.total).toLocaleString()}</strong>
            </div>

            <span style="
                margin:2mm 0;
                width:100%;
                border-bottom:dashed .5mm #000;
                display:block;
            "></span>

            <span style="font-size:12px;">
                Nota:  ${info.description}
            </span>

            <span style="
                margin-top:8mm;
                width:100%;
                border-bottom:solid .2mm #000;
                display:block;
            "></span>

            ${info.instance_id != undefined ? `
                <div style="
                    display:flex;
                    flex-direction:column;
                    justify-content:center;
                    margin-bottom:4mm;
                    padding:4mm 2mm;
                ">
                    <img 
                        src="${procesqrUrl}" 
                        style="width:32mm;height:32mm;margin:2mm auto;"
                    />

                    <h3 style="
                        font-size:14px;
                        font-family:monospace;
                        text-align:center;
                        margin-top:2mm;
                    ">
                        Orden de trabajo #${info.instanceOwnSerial}
                    </h3>
                    <h3 style="
                        font-size:10px;
                        font-family:monospace;
                        text-align:center;
                        margin-top:2mm;
                    ">
                        Con este código QR consulta el estado en tiempo real de tu proceso.
                    </h3>
                </div>
    
            `:``}
            ${barCode? `
                <div style="
                    margin:0 auto;
                    display:flex;
                    width:50mm;
                ">
                    <div style="
                        width:20mm;
                        height:10mm,
                        margin:0 auto;
                    ">
                        ${internalProcessCodeBar}
                    </div> 
                </div>
            `:`
                <div style="
                    width:100%;
                    padding:4mm;
                    box-sizing:border-box;
                    display:flex;
                    align-items:center;
                    gap:4mm;
                ">
                    <div style="
                            width:22mm;
                            display:flex;
                            borderRadius:4mm;
                            border:solid 1mm #ddd;
                            align-items:flex-end;
                            justify-content:center;
                            gap:4mm;
                        ">
                            <img 
                                src="https://res.cloudinary.com/djjxugmni/image/upload/v1761582964/ChatGPT_Image_7_sept_2025_16_39_37_pc79hk.png"
                                style="
                                    width:100%;
                                    height:25mm;
                                    objectFit:cover;
                                    display:block;"/>
                        </div>
                        <div style="
                            flex:1;
                            display:flex;
                            flex-direction:column;
                            justify-content:center;
                        ">
                            <span style="
                                font-size:16px;
                                font-weight:bold;
                                line-height:1.1;
                            ">SGA 360°</span>
                            <span style="
                                font-size:13px;
                                margin-top:1mm;
                            ">SGA Desarrollos.</span>
                            <span style="
                                font-size:12px;
                                margin-top:2mm;
                            ">Tel: 321 4221021</span>
                            <span style="font-size:12px;">www.sga360.co</span>
                        </div>
                    </div>
            `}
        </div>
    `;

    ipcRenderer.send('print-receipt', contenidoHTML);
}


export async function scanDevices() {
    const { ipcRenderer } = window.require('electron');
    console.log("Escaneando impresoras de red...");
    
    try {
        // Usamos invoke para llamar al handler asíncrono
        let printers = await ipcRenderer.invoke('get-system-printers');
        console.log("Impresoras encontradas:", printers);
        return printers;
    } catch (error) {
        console.error("Error al escanear:", error);
    }
}

export const documentTypeNames = {
    "Sell Invoice": "Factura de Venta",
    "Institutional Sell Invoice": "Factura de venta institucional",
    "Purchase Invoice": "Factura de Compra",
    "Cash Recipt": "Recibo de Caja",
    "Exit Recipt": "Recibo de Egreso",
    "Accounting Recipt": "Comprobante Contable",
    "Debit Note": "Nota Débito",
    "Credit Note": "Nota Crédito",
    "Beginning Balance": "Saldo Inicial",
    "Price Recipt": "Recibo de Precio",
    "Sales Order": "Orden de Venta",
    "Product Shipment": "Envío de Producto",
    "Sales Returns": "Devolución de Venta",
    "Inventory Booking": "Registro de Inventario",
    "Inventory Transfer": "Transferencia de Inventario",
    "Inventory Entry": "Entrada de Inventario",
    "Inventory Out": "Salida de Inventario",
    "Inventory Return": "Devolución de Inventario",
    "Inventory Donation": "Donación de Inventario",
    "Inventory Loss": "Pérdida de Inventario",
    "Inventory Consume": "Consumo de Inventario",
    "Production Order": "Orden de Producción",
    "Client Order": "Orden de Cliente",
    "Purchase Document": "Documento de Compra",
    "Transaction": "Transacción",
    "Portfolio Adjustment": "Ajuste de Cartera",
    "Bank Deposit": "Depósito Bancario",
    "Purchase Order": "Orden de Compra",
    "Sales Quotation": "Cotización de Venta",
    "Inventory Adjustment": "Ajuste de Inventario",
    "Cost Transfer": "Transferencia de Costos",
    "Payroll Voucher": "Comprobante de Nómina",
    "Payroll Provision": "Provisión de Nómina",
    "Payroll Adjustment": "Ajuste de Nómina",
    "Amortization": "Amortización",
    "Depreciation": "Depreciación",
    "NIIF Adjustment": "Ajuste NIIF",
    "Equivalent Purchase Document": "Documento Equivalente de Compra",
    "Machine use": "Uso de Máquina",
    "ThirdParty Delegation": "Delegación a Tercero",
    "JSON Parametrization": "Documento Parametrizado"
};

// Devuelve el nombre legible de un tipo de documento. Para JSON Parametrization
// prefiere el nombre de la plantilla (name) si está disponible.
export function documentTypeName(docType, name) {
    if (docType === 'JSON Parametrization' && name) return name;
    return documentTypeNames[docType] ?? docType ?? '';
}

export const downloadPdfFromResponse = (response) => {

    if (response?.status !== "OK" || !response?.data?.pdf_base_64_encoded) {
        console.error("Error: La respuesta no contiene un PDF válido", response);
        return;
    }

    const { file_name, pdf_base_64_encoded } = response.data;

    try {
        const byteCharacters = atob(pdf_base_64_encoded);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: "application/pdf" });
        const blobUrl = URL.createObjectURL(blob);

        const link = document.createElement("a");
        link.href = blobUrl;
        
        const finalFileName = (`SGA_${file_name}` ?? 'SGA_download').endsWith(".pdf") ? `SGA_${file_name}` : `SGA_${file_name}.pdf`;
        link.download = finalFileName;
        
        document.body.appendChild(link);
        link.click();
        
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);

        return {
            status:'OK',
            file_name
        }

    } catch (error) {
        console.error("Error al intentar procesar y descargar el PDF:", error);
    }
};

export const downloadXmlFromResponse = (response) => {

    // 1. Validamos buscando la propiedad específica del XML
    if (response?.status !== "OK" || !response?.data?.xml_base_64_encoded) {
        console.error("Error: La respuesta no contiene un XML válido", response);
        return;
    }

    const { file_name, xml_base_64_encoded } = response.data;

    try {
        const byteCharacters = atob(xml_base_64_encoded);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        
        // 2. Cambiamos el tipo MIME a application/xml
        const blob = new Blob([byteArray], { type: "application/xml" });
        const blobUrl = URL.createObjectURL(blob);

        const link = document.createElement("a");
        link.href = blobUrl;
        
        // 3. Aseguramos que la extensión final sea .xml
        const finalFileName = (`SGA_${file_name}` ?? 'SGA_download').endsWith(".xml") 
            ? `SGA_${file_name}` 
            : `SGA_${file_name}.xml`;
            
        link.download = finalFileName;
        
        document.body.appendChild(link);
        link.click();
        
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);

        return {
            status: 'OK',
            file_name
        }

    } catch (error) {
        console.error("Error al intentar procesar y descargar el XML:", error);
    }
};

export async function newElectronicSellInvoiceReemision(info){
    return await postInfo('/electronicFacturation/sellinvoiceReemision', info);
}
