# Hallazgos internos: abono con recibo de caja

**No cargar en el chatbot.** Revisión de código en la rama `test` (2026-12-05), más una prueba del flujo normal en la aplicación web. Los casos de fallo no se reprodujeron ni se revisaron triggers o restricciones de la base.

Formulario: `Facturation/Facturation/src/modules/userApp/containers/forms/FormNewCashRecipt.jsx` (copia casi igual en Tesorería).

## Prioridad alta

| # | Hallazgo | Consecuencia | Dónde |
|---|---|---|---|
| 1 | No se exige que lo abonado a las deudas sea igual a lo recibido (fuera de anticipos y saldo a favor). | Puede entrar dinero a caja sin bajar la cartera, o bajar la cartera por un valor distinto al recibido. | `calcTotalFromPayments`, `buildCashReceiptPayload`; `prepareAdvanceDocument` retorna antes de validar |
| 2 | La lista de cajas no aplica el permiso del usuario: `allowedCashBoxes` se guarda en cada opción y nadie lo usa. Tampoco filtra cajas abiertas y el guardado no valida que el turno esté abierto. | Se puede registrar dinero en una caja ajena o en un turno cerrado. | `getCashBoxes` (formulario), `registerShiftSettlementDetail` |
| 3 | El concepto impreso está fijo: "Servicio de impresión digital". | Toda tirilla de abono sale con un concepto falso, en cualquier empresa. | `printCashRecipt` en `utils/functions.js`; `CashReciptDesign.jsx` |
| 4 | Las deudas solo se consultan al elegir el concepto. | Concepto antes que cliente deja la lista vacía; cambiar de cliente conserva las deudas del anterior (el servidor rechaza el pago). | `handleConceptChange`, `handleThirdPartyChange` |

| 13 | La notificación de éxito muestra el identificador interno (`res.id`) y no el consecutivo del recibo (`ownSerial`). En la prueba mostró #24936 y el recibo es el #14. | El usuario anota un número que no coincide con la tirilla ni con la reimpresión. | `createCashRecipt` |

## Prioridad media

| # | Hallazgo | Consecuencia |
|---|---|---|
| 5 | Sin descripción, la tirilla imprime "Nota: undefined". | Mala imagen ante el cliente. |
| 6 | El formulario no marca obligatorios cliente, concepto, caja, medio de pago ni valor mayor que cero. | Intentos de guardado incompletos, con errores poco claros o registros incompletos. |
| 7 | La tirilla no detalla qué deudas se pagaron ni el saldo restante. | El cliente no puede verificar su abono. |
| 8 | Las tarjetas de deuda no muestran número de factura; sin proceso se ven como `--#---`. | Difícil saber a qué factura se abona. |
| 9 | Si no se encuentra impresora, el fallo solo queda en consola. La detección busca nombres con `SGA`, `POS` o `THERMAL` y usa comandos de Windows (`wmic`). | El usuario cree que imprimió. En macOS la impresión está sin verificar. |

## Prioridad baja / por confirmar

- 10. Los métodos de pago podrían no cargar si el cliente tiene `credit = false` y `aviable_credit` nulo, porque el efecto no se vuelve a disparar. Además hay un error de nombre: `thirdPartyInfo.aviableCredit`.
- 11. Con proceso adjunto sin órdenes de cliente ni deudas diligenciadas, el valor a cobrar es 0 y el botón se bloquea.
- 12. `cashReceiptService.delete` y `suspend` están vacíos; no encontré en este flujo cómo anular un recibo equivocado.

## Prueba en la aplicación (Test Company, 2026-12-05)

- Abono de $5.000 en efectivo, Caja 1, concepto `SGA#40 Recaudo de cartera`: recibo de caja #14 creado.
- La deuda bajó de $15.000 a $10.000; se registró el movimiento de caja.
- Confirmado en pantalla: la tarjeta de la deuda se ve como `--#---` (hallazgo 8) y la lista de medios de pago incluye uno de venta a crédito.

## Pendiente de verificar
- Impresión real en la impresora POS y reimpresión (requieren la aplicación de escritorio).
- Reproducir los casos de fallo.
