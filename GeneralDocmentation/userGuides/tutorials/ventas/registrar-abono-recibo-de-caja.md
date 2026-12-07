---
id: ventas-registrar-abono
titulo: Cómo registrar un abono de un cliente (recibo de caja)
modulo: Ventas / Facturación (también disponible en Tesorería)
tipo_documento: Recibo de caja
palabras_clave: [abono, recibo de caja, recaudo de cartera, pago de cliente, cuentas por cobrar, cartera, tirilla, POS]
verificado_contra: código fuente (rama test) y prueba en la aplicación web, 2026-12-05; impresión POS sin probar
estado: borrador
---

# Cómo registrar un abono de un cliente

Un **abono** es un pago total o parcial de lo que un cliente debe. En SGA se registra con un **recibo de caja** usando un concepto de recaudo de cartera.

## Antes de empezar

Necesitas:

1. **Permiso sobre al menos una caja.** Sin él no aparece la opción *Recibo de caja*.
2. **Una caja POS abierta.** Si no hay ninguna, la opción muestra *Advertencia de caja cerrada*.
3. **Un concepto de recaudo de cartera** configurado y habilitado para tu usuario. El nombre lo define cada empresa (por ejemplo, *Recaudo de cartera*).
4. **Medios de pago** activos (efectivo, transferencia, tarjeta, etc.).
5. **Una deuda pendiente** del cliente.
6. Para imprimir el recibo: la impresora POS conectada.

## Paso a paso

### 1. Abre el formulario
En el menú lateral, entra a **Crear nuevo** (ícono **+**). En la sección **Documentos**, elige **Recibo de caja**.

### 2. Completa los datos generales
Selecciona **Tienda**, **Negocio** y **Centro de costo**. Si solo tienes habilitada una opción en alguno, ese campo no aparece porque se asigna automáticamente.

**Proceso adjunto** es opcional. Úsalo solo si el pago pertenece a un proceso específico.

### 3. Selecciona el cliente
En **Cliente**, busca por nombre o número de identificación.

> **Importante:** selecciona el cliente **antes** que el concepto. Si lo haces al revés, la lista de cuentas por cobrar queda vacía.

### 4. Selecciona el concepto
En **Concepto**, elige el de recaudo de cartera. Aparece la sección **Cuentas por cobrar** con las deudas pendientes del cliente. Cada tarjeta muestra el proceso (si tiene), el **valor pendiente** y la **fecha de vencimiento**.

### 5. Selecciona la caja
En **Caja**, elige la caja abierta en la que estás recibiendo el dinero. Selecciónala siempre y confirma que sea la tuya.

### 6. Indica cuánto abona a cada deuda
En cada tarjeta de **Cuentas por cobrar**, escribe el valor que se abona a esa deuda. Deja vacías las que no se van a pagar.

- No puedes abonar más que el valor pendiente.
- Estos campos admiten máximo un decimal.

### 7. Indica cómo te pagó el cliente
En **Métodos de pago**, selecciona el medio y escribe el valor recibido. Si pagó de varias formas, agrega cada medio con su valor.

- Opcional: **Añadir voucher o referencia** (número de transferencia o de aprobación).
- Para quitar un medio, usa el ícono de papelera.
- No uses un medio de **crédito** para registrar un abono: no representa dinero recibido.

> **Verifica antes de guardar:** la suma de lo escrito en **Cuentas por cobrar** debe ser igual a la suma de los **Métodos de pago**. La pantalla muestra *Valor a cobrar* (lo aplicado a deudas) y *Valor* (lo recibido). **Los dos deben coincidir.** El sistema no siempre impide guardar si son diferentes.

### 8. Agrega descripción y soporte
- **Descripción:** escríbela siempre.
- **Adjuntar comprobante:** opcional (por ejemplo, la foto de la transferencia).

### 9. Guarda
Presiona **Crear recibo de caja** una sola vez. Verás una notificación de que el recibo de caja fue creado correctamente.

### 10. Entrega el recibo
Si tienes la impresora POS conectada, se imprimirá el recibo.

## Cómo comprobar que el abono quedó aplicado
Abre un nuevo recibo de caja, selecciona el mismo cliente y luego el concepto de cartera. El valor pendiente debe haber disminuido. Cierra el formulario **sin guardar**.

## Cómo reimprimir una tirilla
1. En **Crear nuevo**, sección **Sistema**, elige **Imprimir recibos**.
2. Si el recibo pertenece a un proceso, puedes filtrarlo en **Proceso adjunto**.
3. Selecciona el recibo en **Recibo de caja**.
4. Presiona el ícono de impresora (solo en la aplicación de escritorio).

## Casos relacionados

| Situación | Qué hacer |
|---|---|
| El cliente paga por adelantado y no tiene deuda | Usa un concepto de **anticipo**. No admite medios de crédito ni de saldo a favor. |
| El cliente quiere pagar una deuda con su saldo a favor | Usa el concepto de cartera, elige el medio de saldo a favor y distribuye todo el valor entre las deudas. |
| El cliente no existe | En el campo **Cliente**, elige **Crear nuevo**. |

## Preguntas frecuentes y errores

**No veo la opción "Recibo de caja".**
Tu usuario no tiene cajas habilitadas. Pide el permiso al administrador.

**Aparece "Advertencia de caja cerrada".**
No hay una caja POS abierta. Ábrela con el botón **Abrir cajas POS** (requiere permiso) o pide a quien lo tenga que la abra.

**No aparecen las cuentas por cobrar del cliente.**
Selecciona el cliente y después vuelve a seleccionar el concepto de cartera. Si sigue vacío, el cliente no tiene deudas pendientes registradas.

**Cambié de cliente y siguen las deudas del anterior.**
Vuelve a seleccionar el concepto para actualizar la lista.

**No aparecen métodos de pago.**
Primero selecciona el cliente. Si sigue vacío, contacta a soporte.

**"El metodo de pago … ya fue agregado".**
Cada medio se agrega una sola vez. Escribe el total recibido por ese medio.

**"El valor excede el monto max".**
Ocurre cuando hay un proceso adjunto y lo recibido supera el valor a cobrar de ese proceso. Corrige el valor o crea el recibo sin proceso adjunto.

**"El pago … supera el saldo pendiente … de cartera".**
La deuda cambió o escribiste un valor mayor. Cierra el formulario, ábrelo de nuevo y revisa el saldo.

**"No existe la cuenta por cobrar #…".**
La lista de deudas no corresponde al cliente seleccionado. Vuelve a seleccionar el concepto.

**"El concepto no está activo o no pertenece a la compañía".**
Pide al administrador que revise el concepto.

**"Seleccione un medio de pago activo de la compañía".**
El medio elegido está inactivo. Elige otro o pide que lo activen.

**"Esta solicitud ya se registró con otro contenido. Abra un nuevo formulario".**
Antes de reintentar, verifica en **Imprimir recibos** si el recibo ya se creó. Luego abre un formulario nuevo.

**No salió la tirilla.**
La impresión funciona desde la aplicación de escritorio, con la impresora POS conectada. **No crees el recibo otra vez:** usa **Imprimir recibos**.

## Cuándo escalar a soporte humano
- Guardaste un abono con un valor, cliente, caja o medio de pago equivocado.
- La deuda no disminuyó después de crear el recibo.
- El dinero no aparece en el cierre de caja.
