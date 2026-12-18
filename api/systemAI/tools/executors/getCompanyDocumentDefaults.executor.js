import executeGetDocumentOptions from './getDocumentOptions.executor.js';

const executeGetCompanyDocumentDefaults = async ({ arguments: args, context }) => {
    const options = await executeGetDocumentOptions({ arguments: args, context });
    return {
        ...options,
        infoType: 'company_document_defaults',
        company_id: Number(context.companyId),
        user_id: Number(context.userId) || null
    };
};

export default executeGetCompanyDocumentDefaults;
