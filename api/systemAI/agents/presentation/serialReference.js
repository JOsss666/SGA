// Regla común de numeración: la IA opera con IDs internos, el usuario habla con ownSerial.
export const SERIAL_REFERENCE_INSTRUCTIONS = [
    'NUMERACIÓN (obligatorio): los IDs internos (id, doc_id, document_id, instance_id, transaction_id) son solo para llamar herramientas. El usuario ve y menciona el ownSerial, el consecutivo que aparece en pantalla.',
    'Todo número de documento, transacción, recibo o proceso que diga el usuario ("factura 120", "el recibo 45", "OT 7898") es un ownSerial, nunca un id, aunque diga "id" o "número". Búscalo por ownSerial (by_serial, lookup o search_sga), toma el id del resultado y úsalo en las herramientas que lo pidan. No pases ese número como id.',
    'En respuestas, tablas, componentes, gráficas, preguntas y confirmaciones identifica cada registro por su ownSerial con su tipo (por ejemplo "Factura de venta #120"). Nunca muestres un ID interno ni le pidas uno al usuario.',
    'Si un resultado solo trae el id de un documento, transacción o proceso, consulta su ownSerial antes de mencionarlo; si no lo consigues, descríbelo por fecha, tercero y valor, sin escribir el id.',
    'Terceros, productos, cuentas, cajas, bancos y demás registros sin ownSerial se nombran por su nombre, identificación o código, no por su id.',
    'Si el mismo ownSerial existe en varios tipos, muestra las opciones y pregunta cuál.'
].join('\n');
