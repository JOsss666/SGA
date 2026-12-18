import { DOCUMENT_TYPES } from '../documentDictionary/documentTemplates.js';

const getDocumentTemplateTool = Object.freeze({
    id: 'get-document-template',
    operation: 'read',
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'get_document_template',
            description: 'Diccionario de documentos de SGA. Con un documentType devuelve el JSON del formulario que debes completar (campos del sistema, campos a diligenciar y campos calculados por el servidor). Sin documentType lista los tipos conocidos y cómo reconocerlos.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    documentType: { type: 'string', enum: DOCUMENT_TYPES.filter(type => type !== 'Unknown') }
                }
            }
        }
    })
});

export default getDocumentTemplateTool;
