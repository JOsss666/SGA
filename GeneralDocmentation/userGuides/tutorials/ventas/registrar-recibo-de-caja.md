---
id: ventas-registrar-recibo-de-caja
titulo: Cómo registrar un recibo de caja
modulo: Ventas / Facturación / Tesorería
tipo_documento: Recibo de caja
palabras_clave: [recibo de caja, recaudo, abono, anticipo, caja, medios de pago, cartera]
verificado_contra: código fuente (rama test), 2026-12-16; sin prueba en la aplicación
estado: borrador
---

# Cómo registrar un recibo de caja

El **recibo de caja** registra un ingreso o una aplicación de saldo según el concepto elegido. Para pagar una deuda, usa el concepto de recaudo de cartera. Para recibir dinero por adelantado, usa el de anticipo si está habilitado.

## Antes de empezar

- Verifica que tengas permiso para usar una caja y que esté abierta.
- Identifica al cliente, el motivo del recibo, el importe y cómo se recibió el dinero.
- Comprueba que estén habilitados el concepto y los métodos de pago necesarios. Los nombres de estas opciones pueden variar según la configuración.

## Paso a paso

1. En **Crear nuevo** (ícono **+**), elige **Recibo de caja**.
2. Completa **Tienda**, **Negocio** y **Centro de costo** si aparecen. Selecciona **Proceso adjunto** solo cuando el recibo pertenezca a uno y comprueba el cliente asociado.
3. Selecciona primero el **Cliente**. Después elige el **Concepto** que corresponde al motivo del recibo.
4. En **Caja**, elige la caja abierta en la que registrarás el ingreso. Comprueba que sea la correcta.
5. Si elegiste recaudo de cartera, revisa **Cuentas por cobrar** y escribe cuánto se aplica a cada deuda. No superes el valor pendiente. Para un anticipo no distribuyas valores entre deudas.
6. En **Métodos de pago**, agrega cada medio utilizado y su valor. Puedes añadir un **voucher o referencia** cuando corresponda. Para un anticipo, usa medios con los que realmente se recibió dinero.
7. Si estás pagando cartera, comprueba que la suma aplicada a las deudas sea igual al total de los métodos de pago. Si hay un proceso asociado, revisa también el **Valor a cobrar**.
8. Escribe una **Descripción** y adjunta el comprobante si corresponde. Revisa cliente, concepto, caja e importes antes de pulsar **Crear recibo de caja** una sola vez.

## Comprobar el resultado

Espera la confirmación. Para un abono, consulta el saldo pendiente del cliente y verifica que disminuyó por el valor aplicado. Para un anticipo, consulta el saldo a favor disponible. Si necesitas el recibo, usa la opción de consulta o **Imprimir recibos** cuando esté disponible.

## Dudas frecuentes

- **No aparece la opción o se advierte que la caja está cerrada.** Revisa tus permisos y solicita la apertura de la caja a la persona autorizada.
- **No aparecen las deudas.** Selecciona el cliente antes del concepto de cartera. Si cambiaste de cliente, vuelve a elegir el concepto y revisa los saldos.
- **Los totales no coinciden.** Revisa los importes aplicados a las deudas y los registrados por cada medio de pago antes de guardar.
- **No se imprimió o no recibiste confirmación.** Verifica si el recibo ya existe antes de intentar crear otro. Para un registro incorrecto, pide revisión a soporte.

Para casos específicos, consulta [Registrar un abono](registrar-abono-recibo-de-caja.md) y [Registrar un anticipo](registrar-anticipo-saldo-a-favor.md).
