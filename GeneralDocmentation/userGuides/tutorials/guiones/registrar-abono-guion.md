# Guion: Cómo registrar un abono

- **Formato:** vertical 9:16 (1080 × 1920), estilo TikTok
- **Duración:** 60 segundos
- **Tono:** cercano y directo, tuteando
- **Basado en:** `../ventas/registrar-abono-recibo-de-caja.md`
- **Estado:** primer borrador de video en `../videos/registrar-abono-v2.mp4` (59 s), pendiente de aprobación
- **Cómo se produjo:** formulario real de la rama `test` con datos de ejemplo (sin servidor ni datos reales), voz sintética *Carlos (Mejorada)* (es_CO). Menú, aviso de éxito e impresora son recreaciones

## Datos de prueba del ejemplo (Test Company)

| Dato | Valor |
|---|---|
| Tienda | Tienda 1 (test) |
| Negocio | Impresión |
| Centro de costo | Test Cost Center |
| Cliente | José Murillo (número de identificación difuminado) |
| Concepto | Recaudo de cartera |
| Caja | Caja 1 |
| Deuda pendiente | $10.000 |
| Abono | $5.000 en efectivo |
| Saldo después del abono | $5.000 |
| Descripción | Abono a deuda |

## Escenas

| # | Tiempo | En pantalla | Texto grande | Voz en off |
|---|---|---|---|---|
| 1 | 0–4 s | Impresora POS y título | **¿Tu cliente va a abonar?** | ¿Tu cliente va a hacer un abono? Regístralo así. |
| 2 | 4–9 s | Menú **+** y pantalla **Crear nuevo**. Zoom a **Recibo de caja** | **1. Recibo de caja** | Con la caja abierta, entra a Crear nuevo y elige Recibo de caja. |
| 3 | 9–14 s | Selección de tienda, negocio y centro de costo | **2. Tienda y demás datos** | Completa tienda, negocio y centro de costo, si te los pide. |
| 4 | 14–20 s | Búsqueda y selección del cliente | **3. Primero el CLIENTE** | Ahora el cliente. Ojo: selecciónalo antes que el concepto. |
| 5 | 20–26 s | Selección del concepto. Aparecen las cuentas por cobrar | **4. Concepto: Recaudo de cartera** | En concepto, elige Recaudo de cartera y verás lo que debe. |
| 6 | 26–30 s | Selección de la caja | **5. Tu caja** | Selecciona tu caja. |
| 7 | 30–36 s | Escribir 5.000 en la tarjeta de la deuda. Resaltar el campo | **6. ¿Cuánto abona?** | En la deuda, escribe cuánto va a abonar. |
| 8 | 36–42 s | Método de pago **Efectivo**, valor 5.000 | **7. ¿Cómo paga?** | Elige cómo te paga y escribe el valor recibido. |
| 9 | 42–47 s | Resaltar juntos **Valor a cobrar** y **Valor** | **Deben ser IGUALES ✅** | Revisa que los dos totales sean iguales. |
| 10 | 47–54 s | Escribir descripción y pulsar **Crear recibo de caja**. Notificación de éxito | **8. Describe y guarda** | Escribe una descripción y crea el recibo, con un solo clic. |
| 11 | 54–60 s | Impresora POS y cierre con logo SGA 360°, sin primer plano del recibo | **¡Listo!** | Si tienes la impresora POS conectada, se imprimirá el recibo. |

## Texto para publicar

**Título:** Cómo registrar un abono en SGA 360°

**Descripción:** Registra el abono de tu cliente con un recibo de caja.

**Palabras clave:** abono, recibo de caja, recaudo de cartera, cartera, POS

## Estilo visual

- Subtítulos siempre visibles: muchos usuarios ven el video sin sonido.
- Acercamiento al campo que se está usando y círculo de resaltado en cada clic.
- Texto grande en el tercio superior, sin tapar el campo activo.
- Dejar libres el borde inferior y el derecho, donde van los controles de la aplicación de video.
- El formulario es de escritorio: en vertical se debe recortar y ampliar por zonas.

## Antes de grabar

- [x] Flujo, orden y nombres de los campos confirmados en Test Company.
- [ ] Difuminar el número de identificación y no mostrar datos de otros clientes en las listas.
- [ ] Evitar mostrar el número de la notificación de éxito, que no es el consecutivo del recibo.
- [ ] Si se corrigen otros fallos del formulario, actualizar las escenas 4 y 9.

## Fuera de este video

Anticipos, saldo a favor, reimpresión de tirillas y solución de errores. Cada uno puede ser un video corto aparte.
