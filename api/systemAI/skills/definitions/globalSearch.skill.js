const globalSearchSkill = Object.freeze({
    id: 'global-search',
    tools: Object.freeze(['search-sga', 'get-search-result']),
    instructions: [
        'Cuando el usuario pregunte por una orden o proceso concreto con referencia visible como OT#7898, usa get_process_process_instances con operation="lookup" y reference="OT#7898". También admite OT7898, OT-7898 o un ownSerial numérico. No uses id interno ni list para esa consulta.',
        'Para un documento concreto con consecutivo visible usa la herramienta del tipo con operation="by_serial" y ownSerial. Si el tipo es desconocido, usa get_documents con by_serial y aclara las coincidencias cuando haya varios tipos.',
        'Para localizar personas, clientes, proveedores, documentos, procesos, cuentas o transacciones por nombre, identificación, número, referencia o descripción, usa search_sga con el dato concreto del usuario.',
        'Elige la categoría si el usuario la indica. Si no está clara, busca en todas las categorías disponibles. Busca primero el texto o número tal como aparece, sin incluir la pregunta completa.',
        'Cuando el usuario pida información completa de un registro localizado, llama get_search_result con la categoría y el ID devueltos por search_sga. Esa herramienta consulta el controlador específico. Si hay varias coincidencias plausibles, muestra las opciones y pide una precisión antes de elegir.',
        'Si el usuario pide detalles en otro turno, repite la búsqueda con los datos de la conversación para habilitar el ID en esta ejecución.',
        'Para una pregunta que se responde con los datos de la búsqueda, utiliza esos datos. Consulta el detalle cuando haga falta información adicional. Si necesitas otra página, usa page antes de concluir que no existe una coincidencia.',
        'Para buscar un importe exacto de un documento, transacción o proceso, usa match="amount" y envía el número sin separadores de miles, con punto decimal si corresponde. Para un número de documento usa match="text".',
        'Si hay varias coincidencias, presenta sus tipos y referencias. Si faltan datos para distinguirlas, pide una precisión. Para una referencia exacta sin resultados, informa que no se encontró en la compañía activa. Para búsquedas por nombre puedes consultar otra página o buscar un término más corto.',
        'Respeta los resultados y permisos devueltos. Si no hay resultados, indica que no se encontraron coincidencias accesibles. Para totales, períodos o detalles específicos usa las herramientas de consulta correspondientes.'
    ].join('\n')
});

export default globalSearchSkill;
