const getProcessProcessInstancesTool = Object.freeze({
    id: 'get-process-processInstances',
    operation: 'read',
    permissions: Object.freeze([]),
    requiresApproval: false,
    definition: Object.freeze({
        type: 'function',
        function: {
            name: 'get_process_process_instances',
            description: 'Consulta procesos de la compañía activa. Para una orden concreta usa lookup con la referencia visible, por ejemplo OT#7898.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    operation: { type: 'string', enum: ['lookup', 'list'], description: 'lookup busca una referencia concreta; list se usa para listados solicitados.' },
                    reference: { type: 'string', maxLength: 80, description: 'Referencia visible tal como la indica el usuario, por ejemplo OT#7898, OT7898 o OT-7898.' },
                    ownSerial: { type: 'integer', minimum: 1, description: 'Consecutivo visible del proceso, por ejemplo 7898. No es el ID interno.' },
                    process_code: { type: 'string', maxLength: 32, description: 'Código visible del tipo de proceso, por ejemplo OT.' },
                    process_id: { type: 'integer', minimum: 1, description: 'ID interno del tipo de proceso, solo si se conoce.' },
                    status: { type: 'string', enum: ['all', 'active', 'disabled', 'blocked', 'reported', 'pending', 'cancelled'], description: 'Estado opcional del proceso.' },
                    limit: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
                    initial_date: { type: 'string', format: 'date' },
                    final_date: { type: 'string', format: 'date' }
                },
                required: ['operation']
            }
        }
    })
});

export default getProcessProcessInstancesTool;
