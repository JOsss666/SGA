import SystemAIError from '../core/errors/SystemAIError.js';
import getAccountabilityTool from './definitions/getAccountability.tool.js';

// Tools
import sellInvoicesTool from './definitions/getFacturationSellInvoices.tool.js';
import purchasesTool from './definitions/getFacturationPurchases.tool.js';
import processInstancesTool from './definitions/getProcessProcessInstances.tool.js';
import getDocumentsTool from './definitions/getDocumentsTool.js';
import getThirdPartiesTool from './definitions/getThirdParties.tool.js';
import createSellInvoiceTool from './definitions/createSellInvoice.tool.js';
import createCashReceiptTool from './definitions/createCashReceipt.tool.js';
import getDocumentOptionsTool from './definitions/getDocumentOptions.tool.js';
import getUserGuidesTool from './definitions/getUserGuides.tool.js';
import getDocumentTemplateTool from './definitions/getDocumentTemplate.tool.js';
import getCompanyDocumentDefaultsTool from './definitions/getCompanyDocumentDefaults.tool.js';
import findThirdPartyTool from './definitions/findThirdParty.tool.js';
import searchProductsTool from './definitions/searchProducts.tool.js';
import searchReceivablesTool from './definitions/searchReceivables.tool.js';
import searchSgaTool from './definitions/searchSga.tool.js';
import getSearchResultTool from './definitions/getSearchResult.tool.js';
import proposeCashReceiptTool from './definitions/proposeCashReceipt.tool.js';

// Executors
import executeSellInvoices from './executors/getFacturationSellInvoices.executor.js';
import executePurchases from './executors/getFacturationPurchases.executor.js';
import executeProcessInstances from './executors/getProcessProcessInstances.executor.js';
import executeGetAccountability from './executors/getAccountability.executor.js';
import executeGetDocuments from './executors/getDocuments.tool.js';
import executeGetThirdParties from './executors/getThirdParties.executor.js';
import executeCreateSellInvoice from './executors/createSellInvoice.executor.js';
import executeCreateCashReceipt from './executors/createCashReceipt.executor.js';
import executeGetDocumentOptions from './executors/getDocumentOptions.executor.js';
import executeGetUserGuides from './executors/getUserGuides.executor.js';
import executeGetDocumentTemplate from './executors/getDocumentTemplate.executor.js';
import executeGetCompanyDocumentDefaults from './executors/getCompanyDocumentDefaults.executor.js';
import executeFindThirdParty from './executors/findThirdParty.executor.js';
import executeSearchProducts from './executors/searchProducts.executor.js';
import executeSearchReceivables from './executors/searchReceivables.executor.js';
import executeSearchSga from './executors/searchSga.executor.js';
import executeGetSearchResult from './executors/getSearchResult.executor.js';
import proposeSellInvoiceTool from './definitions/proposeSellInvoice.tool.js';
import getItemMovementsTool from './definitions/getItemMovements.tool.js';
import executeGetItemMovements from './executors/getItemMovements.executor.js';
import getRecordStatisticsTool from './definitions/getRecordStatistics.tool.js';
import executeGetRecordStatistics from './executors/getRecordStatistics.executor.js';
import listSgaQueriesTool from './definitions/listSgaQueries.tool.js';
import runSgaQueryTool from './definitions/runSgaQuery.tool.js';
import { executeListSgaQueries, executeRunSgaQuery } from './executors/sgaQuery.executor.js';
import { executeProposeCashReceipt, executeProposeSellInvoice } from './executors/proposeAction.executor.js';

const JSON_SCHEMA_TYPES = new Set(['object', 'array', 'string', 'integer', 'number', 'boolean', 'null']);

const validateJsonSchema = (schema, path = 'parameters') => {
    if (!schema || typeof schema !== 'object' || !JSON_SCHEMA_TYPES.has(schema.type)) {
        throw new SystemAIError(`JSON Schema inválido en ${path}.`, {
            statusCode: 500,
            code: 'INVALID_TOOL_DEFINITION'
        });
    }
    if (schema.type === 'array') {
        if (!schema.items) {
            throw new SystemAIError(`El arreglo ${path} requiere items.`, {
                statusCode: 500,
                code: 'INVALID_TOOL_DEFINITION'
            });
        }
        validateJsonSchema(schema.items, `${path}.items`);
    }
    if (schema.type === 'object') {
        const properties = schema.properties || {};
        for (const [name, propertySchema] of Object.entries(properties)) {
            validateJsonSchema(propertySchema, `${path}.properties.${name}`);
        }
        const unknownRequired = (schema.required || []).filter(name => !Object.hasOwn(properties, name));
        if (unknownRequired.length) {
            throw new SystemAIError(`Campos required inexistentes en ${path}.`, {
                statusCode: 500,
                code: 'INVALID_TOOL_DEFINITION',
                details: { unknownRequired }
            });
        }
    }
};

const validateTool = (tool, execute) => {
    if (!tool?.id || !tool?.definition?.function?.name || typeof execute !== 'function') {
        throw new SystemAIError('La definición de la tool es inválida.', {
            statusCode: 500,
            code: 'INVALID_TOOL_DEFINITION'
        });
    }
    validateJsonSchema(tool.definition.function.parameters);
};

class ToolRegistry {
    constructor(initialTools = []) {
        this.tools = new Map();
        initialTools.forEach(({ tool, execute }) => this.register(tool, execute));
    }

    register(tool, execute) {
        validateTool(tool, execute);
        if (this.tools.has(tool.id)) {
            throw new SystemAIError(`La tool ${tool.id} ya está registrada.`, {
                statusCode: 500,
                code: 'DUPLICATE_TOOL'
            });
        }
        this.tools.set(tool.id, Object.freeze({ ...tool, execute }));
    }

    get(toolId) {
        const tool = this.tools.get(toolId);
        if (!tool) {
            throw new SystemAIError(`La tool ${toolId} no está registrada.`, {
                statusCode: 500,
                code: 'TOOL_NOT_FOUND'
            });
        }
        return tool;
    }

    resolve(toolIds = []) {
        return toolIds.map(toolId => this.get(toolId));
    }

    list() {
        return [...this.tools.values()].map(({ execute, ...tool }) => tool);
    }
}

const toolRegistry = new ToolRegistry([
    { tool: sellInvoicesTool, execute: executeSellInvoices },
    { tool: purchasesTool, execute: executePurchases },
    { tool: processInstancesTool, execute: executeProcessInstances },
    {tool:getAccountabilityTool,execute:executeGetAccountability},
    {tool:getDocumentsTool,execute:executeGetDocuments},
    {tool:getThirdPartiesTool,execute:executeGetThirdParties},
    {tool:getDocumentOptionsTool,execute:executeGetDocumentOptions},
    {tool:createSellInvoiceTool,execute:executeCreateSellInvoice},
    {tool:createCashReceiptTool,execute:executeCreateCashReceipt},
    {tool:getUserGuidesTool,execute:executeGetUserGuides},
    {tool:getDocumentTemplateTool,execute:executeGetDocumentTemplate},
    {tool:getCompanyDocumentDefaultsTool,execute:executeGetCompanyDocumentDefaults},
    {tool:findThirdPartyTool,execute:executeFindThirdParty},
    {tool:searchProductsTool,execute:executeSearchProducts},
    {tool:searchReceivablesTool,execute:executeSearchReceivables},
    {tool:searchSgaTool,execute:executeSearchSga},
    {tool:getSearchResultTool,execute:executeGetSearchResult},
    {tool:listSgaQueriesTool,execute:executeListSgaQueries},
    {tool:runSgaQueryTool,execute:executeRunSgaQuery},
    {tool:getItemMovementsTool,execute:executeGetItemMovements},
    {tool:getRecordStatisticsTool,execute:executeGetRecordStatistics},
    {tool:proposeCashReceiptTool,execute:executeProposeCashReceipt},
    {tool:proposeSellInvoiceTool,execute:executeProposeSellInvoice}
]);

export { ToolRegistry };
export default toolRegistry;
