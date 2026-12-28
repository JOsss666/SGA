import { formatDate, moneyFormat } from '../../../../utils/functions';

// Mismas categorías y textos que SearchResultsPannel (búsqueda global), para
// que «/» liste los resultados con el mismo vocabulario.
const CATEGORY_INFO = {
    thirdParties: { title: 'Terceros', badge: 'Tercero', icon: 'fa-user' },
    documents: { title: 'Documentos', badge: 'Documento', icon: 'fa-file-lines' },
    electronicDocuments: { title: 'Documentos electrónicos', badge: 'Doc. electrónico', icon: 'fa-file-invoice' },
    processes: { title: 'Procesos', badge: 'Proceso', icon: 'fa-diagram-project' },
    transactions: { title: 'Transacciones', badge: 'Transacción', icon: 'fa-arrow-right-arrow-left' },
    accounts: { title: 'Cuentas', badge: 'Cuenta', icon: 'fa-book-bookmark' }
};

const CATEGORY_ORDER = ['thirdParties', 'documents', 'processes', 'electronicDocuments', 'transactions', 'accounts'];

const THIRD_PARTY_TYPES = {
    client: 'Cliente',
    supplier: 'Proveedor',
    employee: 'Empleado',
    contractor: 'Contratista',
    partner: 'Socio',
    other: 'Otro',
    both: 'Cliente y Proveedor'
};

const DOCUMENT_TYPES = {
    'Sell Invoice': 'Factura de venta',
    'Institutional Sell Invoice': 'Factura de venta institucional',
    'Purchase Invoice': 'Factura de compra',
    'Purchase Document': 'Documento de compra',
    'Purchase Order': 'Orden de compra',
    'Equivalent Purchase Document': 'Documento equivalente de compra',
    'Cash Recipt': 'Recibo de caja',
    'Client Order': 'Orden de cliente',
    'Credit Note': 'Nota crédito',
    'Debit Note': 'Nota débito',
    'Accounting Recipt': 'Comprobante contable',
    'Transaction': 'Transacción'
};

const joinText = (...parts) => parts
    .map(part => (part == null ? '' : String(part).trim()))
    .filter(Boolean)
    .join(' · ');

const personName = (names, lastNames) => `${names ?? ''} ${lastNames ?? ''}`.trim();
const money = value => (value == null || value === '' ? '' : `$ ${moneyFormat(value)}`);
const date = value => (value ? formatDate(value, true) : '');

const describeResult = (category, result) => {
    switch (category) {
        case 'thirdParties': return {
            title: personName(result.names, result.lastNames) || result.indentification_number,
            description: joinText(THIRD_PARTY_TYPES[result.type] ?? result.type, result.indentification_number, result.mail)
        };
        case 'documents': return {
            title: joinText(DOCUMENT_TYPES[result.document_type] ?? result.document_type, result.ownSerial ? `#${result.ownSerial}` : result.electronicNumber),
            description: joinText(personName(result.thirdPartyNames, result.thirdPartyLastNames), money(result.total), date(result.created_at), result.description)
        };
        case 'electronicDocuments': return {
            title: joinText(result.number, DOCUMENT_TYPES[result.document_type] ?? result.document_type),
            description: joinText(personName(result.thirdPartyNames, result.thirdPartyLastNames), result.ownSerial ? `#${result.ownSerial}` : '', date(result.created_at))
        };
        case 'processes': return {
            title: joinText(result.processCode, result.ownSerial ? `#${result.ownSerial}` : ''),
            description: joinText(personName(result.thirdPartyNames, result.thirdPartyLastNames), money(result.totalValue), date(result.created_at), result.processDescription)
        };
        case 'transactions': return {
            title: joinText(DOCUMENT_TYPES[result.doc_type] ?? result.doc_type, money(result.total)),
            description: joinText(result.conceptName, personName(result.thirdPartyNames, result.thirdPartyLastNames), date(result.doc_date ?? result.created_at))
        };
        case 'accounts': return {
            title: joinText(result.code, result.name),
            description: 'Cuenta contable'
        };
        default: return {
            title: result.name ?? result.description ?? String(result.id ?? ''),
            description: ''
        };
    }
};

/**
 * Convierte la respuesta de POST /search ([{title, results}]) en grupos del
 * menú «/». Cada opción adjunta el registro encontrado como contexto.
 */
export const buildSearchGroups = (categories, onSelect) => (Array.isArray(categories) ? categories : [])
    .filter(category => CATEGORY_INFO[category?.title] && category.results?.length)
    .sort((a, b) => CATEGORY_ORDER.indexOf(a.title) - CATEGORY_ORDER.indexOf(b.title))
    .map(category => {
        const info = CATEGORY_INFO[category.title];
        return {
            title: info.title,
            remote: true,
            options: category.results.map((result, index) => {
                const { title, description } = describeResult(category.title, result);
                return {
                    key: `${category.title}:${result.id ?? index}`,
                    title: title || info.badge,
                    description,
                    icon: info.icon,
                    action: () => onSelect({
                        id: `record:${category.title}:${result.id ?? `${title}-${index}`}`,
                        label: title || info.badge,
                        badge: info.badge,
                        icon: info.icon,
                        category: category.title,
                        record: result
                    })
                };
            })
        };
    });
