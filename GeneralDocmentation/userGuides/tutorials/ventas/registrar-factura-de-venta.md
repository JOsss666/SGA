---
id: ventas-registrar-factura
titulo: Cómo registrar una factura de venta
modulo: Ventas / Facturación
tipo_documento: Factura de venta
palabras_clave: [factura de venta, facturar, cliente, productos, servicios, pago, cartera]
verificado_contra: código fuente (rama test), 2026-12-16; sin prueba en la aplicación
estado: borrador
---

# Cómo registrar una factura de venta

La **factura de venta** registra los productos o servicios vendidos a un cliente y la forma en que se cubre el total. Si la venta proviene de un proceso u otro documento, revisa qué información debes vincular antes de crearla.

## Antes de empezar

- Ten permiso para crear facturas de venta y verifica que el cliente esté registrado.
- Confirma los productos o servicios, las cantidades, los precios y el acuerdo de pago.
- Ten disponibles las opciones de pago y los datos de organización que utilice tu empresa. Si corresponde emitir una factura electrónica, verifica la numeración y la configuración con el administrador.

## Paso a paso

1. En el menú lateral, entra a **Crear nuevo** (ícono **+**) y elige **Factura de venta**.
2. Selecciona **Tienda**, **Negocio** y **Centro de costo** cuando aparezcan. Algunas opciones se asignan automáticamente según tus permisos.
3. Busca y selecciona el **Cliente**. Si no existe y tienes permiso, usa **Crear nuevo**. Si la venta pertenece a un proceso, elige el **Proceso adjunto** que corresponda y verifica el cliente asociado.
4. Elige el **Concepto** de venta cuando se solicite. Si vas a facturar documentos u órdenes de facturación existentes, selecciónalos en las listas disponibles y revisa los datos cargados.
5. En **Modo**, elige cómo presentar el contenido. **Por ítem** permite detallar productos o servicios. **Por Presets** muestra el detalle agrupado según los documentos disponibles. **Un único ítem** agrupa el contenido en una línea y solicita su nombre. Las opciones y los datos editables dependen del contenido seleccionado.
6. Agrega o revisa los productos y servicios. Comprueba unidades, valor unitario, descripción de facturación e impuestos mostrados. Corrige cualquier diferencia antes de continuar.
7. En **Métodos de pago**, agrega las opciones que correspondan y escribe el valor de cada una. Si hay pago a crédito, selecciona la opción habilitada para ese acuerdo. Si aplicas saldo a favor, comprueba el disponible. La suma de los valores debe coincidir con el total a cobrar.
8. Añade una **Descripción (Interna)** y, si corresponde, la descripción para la factura electrónica o los comprobantes adjuntos. Si se muestra **Rango de numeración**, selecciona el autorizado que corresponda.
9. Usa **Previsualizar** para revisar el documento si lo necesitas. Cuando todo esté correcto, pulsa **Crear factura de venta** una sola vez y espera la respuesta.

## Comprobar el resultado

Revisa la notificación y el consecutivo de la factura. Si se requiere emisión electrónica, comprueba también su estado en la consulta disponible. Si se informa un error de emisión o se interrumpe la conexión, busca primero la factura para evitar duplicarla y consulta a soporte si el estado no es claro.

## Dudas frecuentes

- **No aparece Factura de venta.** Solicita al administrador que revise tus permisos.
- **El botón está deshabilitado o el total no coincide.** Revisa los campos y avisos del formulario, los ítems y la suma de los métodos de pago.
- **No aparece el saldo a favor.** Confirma que seleccionaste el cliente correcto y que existe saldo disponible para el medio elegido.
- **La factura existe, pero la emisión electrónica falla.** Conserva el consecutivo y solicita revisión antes de volver a registrar el documento.
