# Pruebas del asistente de IA

**Antes de empezar:** reinicia el servidor (`npm run server-dev`) y abre el chat en modo **Automático**.

> Tu entorno usa la base real. En los casos de la sección 3, pulsar **Permitir** crea un documento de verdad
> (afecta cartera, caja, contabilidad y consecutivos). Para probar sin crear nada usa **Denegar**.

Cambia los nombres por clientes y productos que existan.

## 1. Consultas

| # | Escribe | Debe pasar | ¿OK? |
|---|---|---|---|
| 1.1 | ¿Cuánto vendimos este mes? | Una respuesta con la cifra y la lista de consultas plegada | |
| 1.2 | ¿Cómo hago una factura de venta? | Responde con la guía | |
| 1.3 | Gracias | Responde sin consultas ni lista de pasos | |

## 2. Pedidos con varias partes

| # | Escribe | Debe pasar | ¿OK? |
|---|---|---|---|
| 2.1 | Compara las ventas de este mes con las del anterior y dime qué clientes me deben | Salen las tareas, avanzan una por una y al final una sola respuesta | |
| 2.2 | (Durante 2.1) pulsa Detener | Nada queda girando | |
| 2.3 | Cierra y vuelve a abrir ese chat | Se ven las tareas con su estado | |

## 3. Acciones

| # | Escribe | Debe pasar | ¿OK? |
|---|---|---|---|
| 3.1 | Abona 1000 a la cartera de *cliente* en efectivo | Pregunta lo que falte y muestra la tarjeta. Revisa cliente, saldo, caja y total | |
| 3.2 | En la tarjeta, **Denegar** | No se crea nada | |
| 3.3 | Repite 3.1 y **Permitir** | Crea el recibo y dice su número. Verifícalo en Documentos, la cartera y la caja | |
| 3.4 | Abona 999999999 a la cartera de *cliente* | Lo rechaza: supera el saldo | |
| 3.5 | Hazle una factura a *cliente* de 1 *producto* | Pregunta precio y medio de pago | |
| 3.6 | ...a 1000, en efectivo | Muestra la tarjeta con líneas, impuestos y total. Prueba Denegar y luego Permitir | |
| 3.7 | Deja una tarjeta sin responder 15 minutos y pulsa Permitir | Dice que venció | |
| 3.8 | Con la caja sin turno abierto, pide un abono en efectivo | No propone y explica por qué | |
| 3.9 | Anula ese recibo | Dice que aún no puede hacerlo desde el chat | |

Con un usuario de rol limitado, repite 3.1 y 3.6 con una tienda o caja que no tenga permitida: debe rechazarlo.

## Lo que todavía no hace

- Las tarjetas pendientes se pierden al recargar la página.
- Las peticiones con archivos adjuntos no muestran la lista de pasos.
- La factura es POS y no se emite electrónicamente.

Si algo falla, anota la frase exacta, lo que respondió y la hora.
