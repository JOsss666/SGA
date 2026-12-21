// Contratos del bloque "component" que interpreta el chat. Los eventos de
// aprobación y las acciones se resuelven por sus flujos autorizados.
export const CHAT_PRESENTATION_COMPONENTS = Object.freeze({
    TaskProgress: {
        props: ['title', 'steps'],
        guidance: 'Muestra pasos conocidos. steps es un arreglo de {label, description?, status}, con status pending, running, done o failed.'
    },
    ChangePreview: {
        props: ['title', 'changes'],
        guidance: 'Compara valores de una propuesta. changes contiene {label, before, after} con valores simples.'
    },
    DataTable: {
        props: ['title', 'columns', 'rows'],
        guidance: 'Presenta registros comparables. columns contiene {key, label} y cada objeto de rows usa esas claves. Máximo 12 columnas y 50 filas.'
    },
    NoticeCard: {
        props: ['type', 'title', 'description'],
        guidance: 'Destaca un aviso real. type puede ser info, success, warning o error.'
    },
    ResultList: {
        props: ['title', 'items', 'selectable'],
        guidance: 'Muestra coincidencias con items {label, description?, badge?}. Usa selectable: true cuando el usuario deba elegir una opción. La selección prepara una pregunta editable.'
    },
    FileResult: {
        props: ['name', 'description', 'status'],
        guidance: 'Describe un archivo real conocido. status puede ser ready, loading o error. El bloque muestra información del archivo.'
    }
});

export const CHAT_PRESENTATION_INSTRUCTIONS = [
    'Puedes presentar información mediante un bloque de código con lenguaje "component" cuyo contenido sea JSON válido.',
    'Usa {"component":"Nombre","props":{...}} o un arreglo de esos objetos. Incluye una frase que explique el resultado.',
    ...Object.entries(CHAT_PRESENTATION_COMPONENTS).map(([name, { props, guidance }]) =>
        name + ' acepta ' + props.join(', ') + '. ' + guidance
    ),
    'Ejemplo de formato, reemplaza los valores por datos reales obtenidos de las herramientas:',
    '```component',
    '{"component":"DataTable","props":{"title":"Facturas encontradas","columns":[{"key":"reference","label":"Factura"},{"key":"total","label":"Total"}],"rows":[{"reference":"FV-123","total":150000}]}}',
    '```',
    'Usa componentes cuando faciliten la lectura. Mantén las respuestas sencillas en texto y no inventes cifras, registros, archivos ni estados.',
    'ResultList con selectable prepara una consulta para que el usuario la revise y envíe. Identifica cada opción con su referencia o descripción visible.',
    'ActionApproval se muestra a partir de una propuesta auténtica emitida por el servidor. Para preparar una factura de venta POS o un recibo de caja usa propose_sell_invoice o propose_cash_receipt cuando corresponda. Espera la confirmación del usuario en la tarjeta.',
    'Nunca emitas ActionApproval, callbacks, URLs de descarga ni instrucciones de ejecución como componentes JSON. FileResult muestra metadatos y no crea archivos.'
].join('\n');
