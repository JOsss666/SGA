---
id: ventas-registrar-anticipo
titulo: Cómo registrar un anticipo de un cliente y usar el saldo a favor
modulo: Ventas / Facturación (también disponible en Tesorería)
tipo_documento: Recibo de caja
palabras_clave: [anticipo, saldo a favor, recibo de caja, pago adelantado, abono por adelantado, cruzar anticipo, aplicar saldo, caja, POS]
verificado_contra: código fuente (rama test), 2026-12-05; pendiente prueba en la aplicación
estado: borrador
---

# Cómo registrar un anticipo y usar el saldo a favor

**Haz un anticipo cuando un cliente te da dinero para un trabajo futuro.** Es dinero entregado por adelantado, que todavía no paga una deuda. Se registra con un **recibo de caja** y queda como **saldo a favor** del cliente, que luego se puede usar como medio de pago.

| Situación | Qué registrar |
|---|---|
| El cliente paga algo que ya debe | Un **abono** (recaudo de cartera) |
| El cliente entrega dinero por adelantado | Un **anticipo** (esta guía) |

## Antes de empezar

1. Permiso sobre al menos una caja y una **caja POS abierta**.
2. Un **concepto de anticipo** habilitado para tu usuario.
3. Un **medio de pago** para recibir el dinero (efectivo, transferencia, etc.) con moneda configurada.
4. Para usar después el saldo: un **medio de pago de saldo a favor**.
5. Para imprimir el recibo: la impresora POS conectada.

### Configuración inicial (la hace un administrador, una sola vez)

**Concepto de anticipo**
- Crear un concepto con su **nombre** y **cuenta contable**.
- Activar **Es para anticipos?**
- Dejar apagados **Es para cartera?** y **Es para gastos?**

**Medio de pago de saldo a favor**
- Crear un medio de pago y marcar **Utilizar saldo a favor del tercero**.
- Usar **la misma cuenta contable** del concepto de anticipo.
- Usar **la misma moneda** de los medios con los que se reciben los anticipos.
- Dejarlo en estado activo.

> Si la cuenta o la moneda no coinciden, el saldo no aparecerá disponible al intentar usarlo.

## Parte 1: registrar el anticipo

1. En el menú lateral, entra a **Crear nuevo** (ícono **+**) y elige **Recibo de caja**.
2. Selecciona **Tienda**, **Negocio** y **Centro de costo** si aparecen. **Proceso adjunto** es opcional.
3. En **Cliente**, busca por nombre o identificación.
4. En **Concepto**, elige el de **anticipo**. Aparece el aviso: *Este concepto registrará el valor recibido como anticipo del tercero.* No aparecen cuentas por cobrar.
5. En **Caja**, elige la caja donde recibes el dinero.
6. En **Métodos de pago**, elige cómo recibiste el dinero y escribe el valor. Puedes combinar varios medios de la misma moneda. No se ofrecen medios de crédito ni de saldo a favor.
7. Escribe una **Descripción**. Opcional: voucher o referencia y comprobante adjunto.
8. Presiona **Crear recibo de caja** una sola vez.
9. Si tienes la impresora POS conectada, se imprimirá el recibo.

El dinero entra a la caja y el valor queda como saldo a favor del cliente.

## Parte 2: consultar el saldo a favor

- **En Facturación:** **Informes → Informe Saldos a favor**. Selecciona el cliente para ver el detalle.
- **En Tesorería:** sección **Anticipos y saldos a favor**.
- **Al usarlo:** en el formulario aparece *Disponible*, *Restante* y los recibos de anticipo de donde sale.

## Parte 3: usar el saldo a favor

El saldo a favor de un cliente se usa **solo en documentos de venta o cobro a ese cliente**:

| Documento | ¿Admite saldo a favor? |
|---|---|
| Factura de venta | Sí |
| Recibo de caja para pagar cartera | Sí |
| Compras y otros documentos | No |

### En una factura de venta
1. Crea la factura y selecciona el cliente.
2. En los métodos de pago, agrega el medio de **saldo a favor**.
3. Escribe cuánto aplicar. No puede superar el disponible.
4. Si no cubre toda la factura, completa con otro medio de pago.
5. Crea la factura.

### Para pagar una deuda (recibo de caja)
1. Abre **Recibo de caja** y selecciona el **cliente**.
2. En **Concepto**, elige **recaudo de cartera** (no el de anticipo).
3. Agrega el medio de **saldo a favor** y escribe cuánto aplicar.
4. En **Cuentas por cobrar**, distribuye el valor entre las deudas.
5. La suma aplicada a las deudas debe ser **exactamente igual** al total de los medios de pago.
6. Crea el recibo.

**Ten en cuenta**
- Aplicar saldo a favor **no ingresa dinero a la caja**: el dinero ya entró con el anticipo.
- Si hay varios anticipos, se consumen primero los más antiguos.
- Lo que no uses queda disponible para después.
- Si cambias de cliente, el valor de saldo a favor se borra y debes escribirlo de nuevo.

## Preguntas frecuentes y errores

**No encuentro el concepto de anticipo.**
No está creado o no está habilitado para tu usuario. Pídelo al administrador.

**"Retire los medios de crédito o saldo a favor para recibir un anticipo".**
Agregaste ese medio antes de elegir el concepto. Elimínalo y usa un medio con el que realmente recibiste el dinero.

**"Los medios del anticipo deben usar una misma moneda configurada".**
No mezcles monedas. Si el medio no tiene moneda, pide al administrador que la configure.

**"El anticipo debe recibirse con medios reales de recaudo, sin crédito ni saldo a favor".**
Cambia el medio de pago.

**"El concepto de anticipo no puede ser de cartera o egreso".**
El concepto está mal configurado. Avisa al administrador.

**"Seleccione el tercero para consultar sus anticipos".**
Elige el cliente antes de usar el saldo a favor.

**"No hay anticipos disponibles para la cuenta y moneda seleccionadas".**
El cliente no tiene saldo, o el medio de pago no coincide en cuenta o moneda con el anticipo.

**"Ingrese el importe de saldo a favor que desea aplicar".**
Escribe el valor en el medio de saldo a favor, o elimínalo.

**"El importe supera el saldo a favor disponible" / "Saldo a favor insuficiente…".**
Reduce el valor. Alguien pudo haber usado el saldo; vuelve a abrir el formulario.

**"Para aplicar saldo a cartera seleccione un concepto de cartera y distribuya el total entre sus documentos".**
Usa el concepto de cartera e iguala lo aplicado a las deudas con el total de los medios de pago.

**"Este documento no admite anticipos de clientes".**
El saldo a favor solo se usa en facturas de venta y recibos de caja.

**"Los pagos y la contabilización deben coincidir con el total del documento".**
Revisa que los medios de pago sumen el total. Si coinciden y el error continúa en una factura con impuestos, contacta a soporte.

**"La factura tiene aplicaciones de anticipos…".**
No se puede eliminar directamente una factura pagada con saldo a favor. Contacta a soporte.

**No salió el recibo.**
La impresión funciona desde la aplicación de escritorio, con la impresora POS conectada. **No crees el recibo otra vez:** usa **Imprimir recibos**.

## Cuándo escalar a soporte humano
- Registraste un anticipo con cliente, valor, caja o medio equivocado.
- Registraste como anticipo un pago que era un abono, o al revés.
- El saldo a favor no aparece después de crear el recibo.
- Necesitas devolver un anticipo o revertir una aplicación.
