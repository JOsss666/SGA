# Hallazgos internos: anticipos y saldo a favor

**No cargar en el chatbot.** Revisión de código de la rama `test` (2026-12-05), una simulación sin base de datos y una consulta de solo lectura de la configuración de Test Company. No se probó en la aplicación.

## Prioridad alta

| # | Hallazgo | Consecuencia | Dónde |
|---|---|---|---|
| 1 | Una factura con IVA pagada con saldo a favor puede rechazarse por redondeo: cada línea y el impuesto se redondean por separado a 6 decimales y se exige igualdad exacta entre débitos y créditos. | Error *"Los pagos y la contabilización deben coincidir con el total del documento"* con valores correctos. Ejemplo: 3 ítems de $10.000 con IVA 19 %. En la simulación se rechazaron 62 de 120 combinaciones. | `FormNewInvoice.jsx` (`buildTransactionDetails`, `handleTaxes`) y `prepareAdvanceDocument` en `api/services/customerAdvanceService.js` |
| 2 | No encontré forma de anular o devolver un anticipo: `cashReceiptService.delete` y `suspend` están vacíos. | Un anticipo mal registrado deja saldo y caja errados. | `api/services/cashReceiptService.js` |

La simulación usa la función real del servidor con las mismas fórmulas del formulario, para líneas iguales de $1.000 a $30.000, de 1 a 4 ítems. Falta reproducirlo en la aplicación.

## Prioridad media

| # | Hallazgo | Consecuencia |
|---|---|---|
| 3 | La factura de compra no filtra el medio de saldo a favor; el servidor la rechaza al guardar. | El usuario lo descubre solo con el error. Conviene ocultar el medio. |
| 4 | Los fallos del recibo de caja descritos en `registrar-abono-hallazgos.md` también afectan el anticipo: permisos y estado de la caja, concepto fijo en la tirilla, "Nota: undefined" y número interno en la notificación. | Ver ese informe. |

## Configuración en Test Company (compañía 2)

- No hay ningún concepto de anticipo.
- No hay ningún medio de pago de saldo a favor. Los activos son Efectivo, Nequi, dos transferencias y venta a crédito, todos en COP.
- No hay anticipos registrados.

**Antes de probar o grabar** hay que crear ambos, con la misma cuenta contable.

## Pendiente de verificar
- Recorrido completo en la aplicación: registrar, consultar el informe y aplicar el saldo.
- Nombres exactos de los menús para crear conceptos y medios de pago, y de la sección en Tesorería.
- Contabilización: qué cuenta corresponde usar para anticipos de clientes (definirla con contabilidad).
