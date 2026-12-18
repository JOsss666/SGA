import { getDocumentTemplate, listDocumentTypes } from '../documentDictionary/documentTemplates.js';

const executeGetDocumentTemplate = async ({ arguments: args = {} }) => {
    if (!args.documentType) {
        return { infoType: 'document_types', types: listDocumentTypes() };
    }
    const entry = getDocumentTemplate(args.documentType);
    if (!entry) return { infoType: 'document_template', documentType: args.documentType, found: false };
    if (!entry.implemented) {
        return {
            infoType: 'document_template',
            documentType: entry.documentType,
            label: entry.label,
            implemented: false,
            message: 'Tipo reconocido pero sin plantilla: devuélvelo con status "unsupported" y data null.'
        };
    }
    const { implemented, ...template } = entry;
    return { infoType: 'document_template', found: true, implemented, ...template };
};

export default executeGetDocumentTemplate;
