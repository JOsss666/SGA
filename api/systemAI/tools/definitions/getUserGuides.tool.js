const getUserGuidesTool = Object.freeze({
    id: 'get-user-guides',
    operation: 'read',
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'get_user_guides',
            description: 'Busca en el índice maestro y lee guías y tutoriales de usuario de SGA. Úsala para explicar cómo realizar un proceso, configurar una función o resolver una duda de uso.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    query: {
                        type: 'string',
                        minLength: 2,
                        maxLength: 300,
                        description: 'Tema, proceso o palabras clave de la guía que necesita el usuario.'
                    }
                },
                required: ['query']
            }
        }
    })
});

export default getUserGuidesTool;
