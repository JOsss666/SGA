const findThirdPartyTool = Object.freeze({
    id: 'find-third-party',
    operation: 'read',
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'find_third_party',
            description: 'Cruza la contraparte de un documento (cliente o proveedor) con los terceros de la compañía. Primero busca por identificación exacta; si no hay, sugiere los terceros más parecidos por nombre (incluye alias "dba") y dominio de correo. match_type: "exact" = usar ese id; "suggested" = hay candidatos con score, propón el mejor; "none" = no existe ningún tercero razonable.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    identification_number: { type: 'string', maxLength: 60, description: 'NIT, CC, EIN u otro identificador tal como aparece en el documento (opcional).' },
                    name: { type: 'string', maxLength: 200, description: 'Razón social o nombre de la contraparte tal como aparece, incluidos alias.' },
                    email: { type: 'string', maxLength: 200, description: 'Correo de la contraparte si aparece (opcional).' },
                    role: { type: 'string', enum: ['client', 'supplier'], description: 'client si la contraparte nos compra; supplier si nos vende.' }
                }
            }
        }
    })
});

export default findThirdPartyTool;
