/**
 * Catálogo cerrado de consultas de index.routes que la IA puede ejecutar.
 * Solo entra una ruta si es de lectura y filtra por compañía (o se le puede
 * comprobar la pertenencia antes). Los módulos custom y el acceso externo quedan
 * fuera. Las exclusiones están explicadas en EXCLUDED_ROUTES.
 *
 * El modelo solo puede enviar los parámetros declarados aquí, con su tipo; la
 * compañía y el usuario salen siempre del contexto autenticado. Esto es
 * necesario porque varios controladores legacy interpolan parámetros en el SQL.
 */

const CONTROLLERS = Object.freeze({
    core: 'index.controller.js',
    process: 'processController.js',
    inventory: 'inventoryController.js',
    facturation: 'facturationController.js',
    treasury: 'TreasuryController.js',
    banks: 'banksController.js',
    contability: 'contabilityController.js',
    assets: 'assetsController.js',
    analytics: 'AnalyticsController.js',
    geography: 'geographyController.js',
    electronic: 'electronicFacturationController.js',
    delegation: 'supplierDelegationController.js',
    adjustments: 'accountingAdjustmentController.js'
});

// Tipos de parámetro. El sufijo ! marca los obligatorios.
const PURCHASE_SELL = Object.freeze(['purchase', 'sell', 'both']);
const PERIOD = { start_date: 'date', end_date: 'date' };

const query = (id, domain, description, handler, extra = {}) => {
    const [controller, method] = handler.split('.');
    return Object.freeze({ id, domain, description, controller: CONTROLLERS[controller], method, params: {}, ...extra });
};

// Acceso según roles.config, igual que la interfaz. Sin regla: cualquier miembro activo.
const PROCESS = { module: 'process' };
const INVENTORY = { module: 'inventory' };
const TREASURY = { module: 'treasury' };
const FACTURATION = { module: 'facturation' };
const CONTABILITY = { module: 'contability' };
const THIRD_PARTIES = { section: 'thirdparties' };
const USERS = { section: 'users' };
const CONCEPTS = { restriction: 'concepts' };
const CASH_BOXES = { restriction: 'cashBoxes' };

export const QUERY_CATALOG = Object.freeze([
    // Catálogos
    query('stores', 'catalogos', 'Tiendas o sedes', 'core.getStores', { params: { id: 'id' } }),
    query('cost_centers', 'catalogos', 'Centros de costo', 'core.getCostCenters'),
    query('business_lines', 'catalogos', 'Negocios o líneas de negocio', 'core.getBussines'),
    query('taxes', 'catalogos', 'Impuestos configurados', 'core.getTaxes', { params: { id: 'id', type: PURCHASE_SELL, limit: 'count' } }),
    query('withholdings', 'catalogos', 'Retenciones configuradas', 'core.getWithholdings', { params: { type: PURCHASE_SELL }, via: 'query' }),
    query('tax_categories', 'catalogos', 'Categorías de impuestos', 'core.getTaxCategory'),
    query('fiscal_tax_types', 'catalogos', 'Tipos de impuesto fiscal por país', 'core.getFiscalTaxTypes', { params: { country: 'text' } }),
    query('concepts', 'catalogos', 'Conceptos contables', 'core.getConcepts', { params: { id: 'id' }, access: CONCEPTS }),
    query('concept_taxes', 'catalogos', 'Impuestos asociados a un concepto', 'core.getConceptTaxes', { params: { concept_id: 'id!' }, access: CONCEPTS, owner: 'concept' }),
    query('payment_methods', 'catalogos', 'Medios de pago activos', 'core.getPaymentMethods', { params: { for_wallet: 'boolean' } }),
    query('cellars', 'catalogos', 'Bodegas', 'inventory.getCellars', { params: { store_id: 'id' } }),
    query('countries', 'catalogos', 'Países', 'geography.getCountries', { via: 'query' }),
    query('departments', 'catalogos', 'Departamentos de un país', 'geography.getDepartments', { params: { country_id: 'id!' }, via: 'query' }),
    query('municipalities', 'catalogos', 'Municipios', 'geography.getMunicipalities', { params: { country_id: 'id!', department_id: 'id' }, via: 'query' }),
    query('localities', 'catalogos', 'Localidades de un municipio', 'geography.getLocalities', { params: { municipality_id: 'id!' }, via: 'query' }),

    // Terceros y usuarios
    query('third_parties', 'terceros', 'Clientes y proveedores, con datos comerciales y saldos', 'core.getThirdParties', {
        params: { id: 'id', identificationNumber: 'text', type: ['client', 'supplier', 'employee', 'contractor', 'partner', 'other', 'both'], limit: 'count' },
        fixed: { comercialInfo: true }, access: THIRD_PARTIES
    }),
    query('third_party_details', 'terceros', 'Ficha de un tercero', 'core.getThirdPartyDetails', { params: { id: 'id!' }, access: THIRD_PARTIES }),
    query('users', 'usuarios', 'Usuarios de la compañía', 'core.getUsers', {
        access: USERS, fields: ['user_id', 'user_name', 'mail', 'email', 'status', 'role_id', 'user_roll']
    }),
    query('roles', 'usuarios', 'Roles de la compañía', 'core.getRoles', { access: USERS }),

    // Documentos
    query('documents', 'documentos', 'Documentos con fechas de negocio, total y enlaces a procesos', 'process.getDocuments', {
        params: { id: 'id', ownSerial: 'id', type: 'text', thirdParty_id: 'id', limint: 'count', ...PERIOD },
        fixed: { includeTotal: true, includeBusinessDates: true }
    }),
    query('documents_by_instance', 'documentos', 'Documentos adjuntos a un proceso', 'process.getAttachedDocuments', { params: { instance_id: 'id!', id: 'id' }, access: PROCESS }),
    query('document_group', 'documentos', 'Documentos agrupados con un documento', 'process.getOpAttached', { params: { id: 'id!' } }),
    query('production_orders', 'documentos', 'Órdenes de producción', 'process.getOp', { params: { id: 'id', limint: 'count' }, access: PROCESS }),
    query('document_rules', 'documentos', 'Reglas de documentos', 'core.getDocParams', { params: { docType: 'text' } }),
    query('parametric_document_options', 'documentos', 'Plantillas de documentos parametrizados', 'core.getParamDocsOptions'),
    query('attached_file', 'documentos', 'Datos de un archivo adjunto', 'core.getAttachedFiles', {
        params: { id: 'id!' }, map: ({ id }) => ({ allowedDocs: [id] }), fields: ['id', 'name', 'type', 'size', 'created_at']
    }),
    query('electronic_documents', 'documentos', 'Documentos electrónicos (factura y notas)', 'electronic.getDocuments', { params: { id: 'id', doc_id: 'id', type: 'text' }, access: FACTURATION }),
    query('electronic_document_detail', 'documentos', 'Detalle en el proveedor de una factura electrónica', 'electronic.getDocumentFullInfo', { params: { number: 'text!' }, access: FACTURATION, owner: 'bill' }),
    query('numbering_ranges', 'documentos', 'Rangos de numeración electrónica', 'electronic.getNumberingRanges', { access: FACTURATION }),
    query('electronic_taxes', 'documentos', 'Tributos del proveedor electrónico', 'electronic.getTaxes', { access: FACTURATION }),
    query('electronic_municipalities', 'documentos', 'Municipios del proveedor electrónico', 'electronic.getMunicipalities', { access: FACTURATION }),

    // Procesos y analítica
    query('process_instances', 'procesos', 'Instancias de proceso (órdenes) con estado y paso actual', 'process.getProcessInstances', {
        params: { id: 'id', process_id: 'id', thirdParty_id: 'id', ownSerial: 'id', process_code: 'text', limint: 'count', ...PERIOD },
        fixed: { includeTotal: true, includeBusinessDates: true }, access: PROCESS
    }),
    query('process_instances_references', 'procesos', 'Procesos con referencias, tiendas y ciudades de sus documentos', 'process.getProcessInstancesWithReferences', {
        params: { id: 'id', process_id: 'id', thirdParty_id: 'id' }, access: PROCESS
    }),
    query('process_state', 'procesos', 'Pasos, avances y subprocesos de una instancia', 'process.getProcessState', { params: { id: 'id!' }, access: PROCESS }),
    query('available_processes', 'procesos', 'Procesos disponibles y sus pasos', 'process.getAviableProcess', { fixed: {}, withUser: true, access: PROCESS }),
    query('process_history', 'procesos', 'Historial de cambios entre pasos; instance_id limita a un proceso', 'process.getInstanceHistorial', { params: { instance_id: 'id', limint: 'count', ...PERIOD }, access: PROCESS }),
    query('process_efficiency', 'procesos', 'Tiempos de cada usuario por paso', 'process.getEficincyUsers', { params: { user_id: 'id' }, access: PROCESS }),
    query('process_user_activity', 'procesos', 'Actividad de usuarios en procesos por día', 'analytics.getProcessInstanceUsersAvtivity', { params: PERIOD, access: PROCESS }),
    query('process_cycle_time', 'procesos', 'Minutos promedio entre pasos', 'analytics.getProcessStepsCycleTime', { params: { process_id: 'id', ...PERIOD }, access: PROCESS }),
    query('order_delegations', 'procesos', 'Asignaciones a proveedores de una orden', 'delegation.list', { params: { instance_id: 'id!' }, withUser: true, via: 'body', access: PROCESS }),

    // Inventario
    query('products', 'inventario', 'Productos y servicios', 'inventory.getProducts', { params: { id: 'id', category_id: 'id', type: 'text' }, via: 'body', access: INVENTORY }),
    query('commercial_products', 'inventario', 'Productos de venta con precios por lista', 'inventory.getComercialProducts', { params: { id: 'id', list_id: 'id' }, access: INVENTORY, allowedProducts: true }),
    query('purchase_products', 'inventario', 'Productos de compra con costos', 'inventory.getPurchaseProducts', { params: { list_id: 'id' }, access: INVENTORY, allowedProducts: true }),
    query('categories', 'inventario', 'Categorías de productos', 'inventory.getCategories', { access: INVENTORY }),
    query('presets', 'inventario', 'Presets o combos y sus componentes', 'inventory.getPresets', { access: INVENTORY }),
    query('document_presets', 'inventario', 'Presets usados en un documento', 'inventory.getDocumentPresets', { params: { doc_id: 'id!' }, access: INVENTORY }),
    query('price_lists', 'inventario', 'Listas de precios', 'inventory.getAllLists', { access: INVENTORY }),
    query('price_list_stores', 'inventario', 'Listas de precios por tienda', 'inventory.getPricesList', { params: { id: 'id', store_id: 'id', limit: 'count' }, access: INVENTORY }),
    query('price_list_items', 'inventario', 'Precios y costos de una lista o producto', 'inventory.getPricesListItems', { params: { list_id: 'id', product_id: 'id' }, access: INVENTORY }),
    query('third_party_price_list', 'inventario', 'Lista de precios de un tercero', 'inventory.getThirdPartyPricesList', { params: { thirdParty_id: 'id!' }, access: INVENTORY }),
    query('product_tax_relations', 'inventario', 'Impuestos por producto', 'inventory.getProductTaxRelations', { params: { product_id: 'id' }, access: INVENTORY }),
    query('product_purchase_relations', 'inventario', 'Impuestos y retenciones de compra por producto', 'inventory.getProductPurchaseRelations', { params: { product_id: 'id' }, access: INVENTORY }),
    query('third_party_products', 'inventario', 'Productos asociados a un tercero', 'inventory.getThirdPartyProductAssociations', { params: { third_party_id: 'id!' }, via: 'body', access: INVENTORY }),
    query('third_party_product_taxes', 'inventario', 'Impuestos por tercero y producto', 'inventory.getThirdPartyProductTaxRelations', { params: { third_party_id: 'id', product_id: 'id' }, access: INVENTORY }),
    query('stocks', 'inventario', 'Existencias y costo promedio', 'inventory.getStocks', { params: { store_id: 'id', cellar_id: 'id' }, access: INVENTORY }),
    query('kardex', 'inventario', 'Kardex de bodega: puede estar vacío aunque haya ventas o pedidos (para eso usa get_item_movements)', 'inventory.getKardex', { params: PERIOD, access: INVENTORY }),
    query('service_movements', 'inventario', 'Líneas de un documento o proceso concreto (doc_id o instance_id); para totales por periodo usa get_item_movements', 'inventory.getServicesMovements', { params: { doc_id: 'id', instance_id: 'id' }, access: INVENTORY }),
    query('assets', 'inventario', 'Activos fijos', 'assets.getAssets'),

    // Tesorería y bancos
    query('receivables', 'tesoreria', 'Cartera por cobrar', 'treasury.getThirdPartyPortfolio', { params: { id: 'id', thirdParty_id: 'id', store_id: 'id', ...PERIOD }, access: TREASURY }),
    query('payables', 'tesoreria', 'Cuentas por pagar', 'treasury.getThirdPartyPayables', { params: { id: 'id', thirdParty_id: 'id', store_id: 'id', ...PERIOD }, access: TREASURY }),
    query('third_party_advances', 'tesoreria', 'Anticipos disponibles de un tercero', 'treasury.getThirdPartyAdvances', { params: { thirdParty_id: 'id!' }, access: TREASURY }),
    query('company_advances', 'tesoreria', 'Saldos a favor por tercero', 'treasury.getCompanyAdvances', { access: TREASURY }),
    query('bank_institutions', 'tesoreria', 'Entidades bancarias', 'banks.listInstitutions', { access: TREASURY }),
    query('banks', 'tesoreria', 'Bancos', 'banks.listBanks', { access: TREASURY }),
    query('bank_accounts', 'tesoreria', 'Cuentas de un banco (obtén antes bank_id con la consulta banks)', 'banks.listAccounts', { params: { bank_id: 'id!' }, access: TREASURY }),
    query('bank_account_balance', 'tesoreria', 'Saldo de una cuenta bancaria', 'banks.getAccountBalance', { params: { bank_account_id: 'id!' }, access: TREASURY }),
    query('bank_account_statement', 'tesoreria', 'Extracto de una cuenta bancaria', 'banks.getAccountStatement', { params: { bank_account_id: 'id!', ...PERIOD }, access: TREASURY }),
    query('bank_movements', 'tesoreria', 'Movimientos de una cuenta bancaria', 'banks.listMovements', { params: { bank_account_id: 'id!' }, access: TREASURY }),
    query('bank_reports', 'tesoreria', 'Informe de movimientos bancarios', 'banks.getReports', { params: { bank_account_id: 'id', ...PERIOD }, access: TREASURY }),

    // Cajas y ventas
    query('cash_boxes', 'cajas', 'Cajas y su turno actual', 'facturation.getCashBoxes', { params: { id: 'id', store_id: 'id' }, access: CASH_BOXES }),
    query('register_shifts', 'cajas', 'Turnos de caja, saldos y diferencias', 'facturation.getRegisterShift', { params: { id: 'id', cashBox_id: 'id!' }, access: CASH_BOXES, owner: 'cashBox' }),
    query('cash_register_report', 'cajas', 'Totales por medio de pago de un turno', 'facturation.getCashRegisterReport', { params: { shift_id: 'id!' }, access: CASH_BOXES, owner: 'shift' }),
    query('cash_shift_transactions', 'cajas', 'Movimientos de un turno de caja', 'facturation.getTransactionsOfCashRecord', { params: { shift_id: 'id!' }, access: CASH_BOXES, owner: 'shift' }),
    query('settlement_report', 'cajas', 'Recaudos por periodo', 'facturation.getSettlementReportByPeriod', { params: { store_id: 'id', cash_box_id: 'id', ...PERIOD }, access: FACTURATION }),
    query('monthly_sales_report', 'cajas', 'Informe de ventas de un periodo', 'facturation.getMonthlySalesReport', { params: { start_date: 'date!', end_date: 'date!' }, via: 'body', access: FACTURATION }),
    query('briefcase_bills', 'cajas', 'Facturas pendientes de un tercero', 'facturation.getBriefcaseBills', { params: { thirdParty_id: 'id!' }, access: FACTURATION }),

    // Contabilidad
    query('accounts', 'contabilidad', 'Cuentas contables', 'core.getAccounts', { params: { id: 'id' }, access: CONTABILITY }),
    query('trial_balance', 'contabilidad', 'Balance de prueba por periodo', 'contability.getBalance', {
        params: { allAccounts: 'boolean', ...PERIOD }, fixed: { typePlanAccount: 'PUC' }, access: CONTABILITY
    }),
    query('transactions', 'contabilidad', 'Transacciones contables', 'core.getTransactions', { params: { id: 'id' }, access: CONTABILITY }),
    query('transaction_lines', 'contabilidad', 'Líneas contables (débitos y créditos)', 'core.getTransactionDetails', {
        params: { transaction_id: 'id', doc_id: 'id', account_id: 'id', account_code: 'code', limit: 'count', ...PERIOD }, access: CONTABILITY
    }),
    query('adjustment_templates', 'contabilidad', 'Plantillas de ajuste contable', 'adjustments.listTemplates', { via: 'body', access: CONTABILITY })
]);

export const EXCLUDED_ROUTES = Object.freeze({
    'Entregan credenciales, tokens o llaves': ['getUserInfo', 'getCompanyInfo', 'showActualToken', 'getProviderCredentials'],
    'Descargan archivos': ['downloadBill', 'downloadBillXML'],
    'Legacy de MySQL: fallan y además interpolan parámetros en el SQL': ['inventory/getSubCategories', 'inventory/getPriceStock', 'inventory/getMovements', 'inventory/getDepartures', 'inventory/getRotation', 'process/searchDocument', 'getDocAnalyticDocNumberTable'],
    'No filtran por compañía': ['getDocAnalyticDocNumber', 'getTransactionsData'],
    'Cubiertas por otra consulta o por search_sga': ['getAccountsPlan', 'getDocuments', 'search', 'getSuppliers', 'inventory/getPS', 'treasury/getTreasury'],
    'Requieren datos que la IA no maneja': ['process/getEvidenceOptions', 'companies/time-zone']
});

export const QUERY_DOMAINS = Object.freeze([...new Set(QUERY_CATALOG.map(entry => entry.domain))]);
