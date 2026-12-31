
import { urlSer } from "../App";
import Papa from 'papaparse';
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import html2canvas from "html2canvas";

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

export function parseToXlsx(info, download, columns, name) {
    // Crear hoja
    let worksheet;

    if (columns && Array.isArray(columns)) {
        // Formato con columnas definidas
        const rows = info.map(row => {
            const obj = {};
            columns.forEach(col => {
                obj[col.header] = row[col.key];
            });
            return obj;
        });
        worksheet = XLSX.utils.json_to_sheet(rows);
    } else {
        // Inferir columnas automáticamente
        worksheet = XLSX.utils.json_to_sheet(info);
    }

    // Crear libro
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, name || "Hoja1");

    // Generar archivo excel
    const wbout = XLSX.write(workbook, { bookType: "xlsx", type: "array" });

    const blob = new Blob([wbout], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });

    if (download) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = (name || "archivo") + ".xlsx";
        link.click();
    } else {
        return blob;
    }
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


export function moneyFormat(number){
    if(number != undefined){
        let testN = number>0 ? number:number * -1
        let n = JSON.stringify(testN);
        let data = ''
        let counter = 1;
        for(let i = n.length -1;i >= 0;i--){
            if(n[i] != '.'){
                data += n[i];
                if(counter%3 == 0 && i != 0){
                    data += '.'
                }
                counter ++;
            }
            if(n[i] == '.'){
                data += ','
                counter = 1;
            }
        }
        let x = '';
        if(number < 0){
            x += '- '
        }
        for(let i = data.length -1;i >= 0;i--){
            x += data[i];
        }
        return(x)
    }else{
        return('0')
    }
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

export function printCashRecipt(info){
    if (window.require) {
        alert('Imprimiendo recibo');
        const { ipcRenderer } = window.require('electron');
       const contenidoHTML = `
            <div style="width: 280px; margin: 0 auto; font-family: sans-serif; font-size: 12px;">
                <h1 style="font-size: 16px; text-align: center;">SGA - RECIBO</h1>
                <p style="text-align: center;">Impresión desde Escritorio</p>
                <hr>
                <p>Prueba de conexión exitosa</p>
            </div>
        `;
        ipcRenderer.send('print-receipt', contenidoHTML);
    } else {
        alert("Esta función solo está disponible en la App de Escritorio.");
    }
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
