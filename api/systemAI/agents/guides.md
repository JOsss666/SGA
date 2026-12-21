# Índice maestro de guías SGA

Este catálogo permite al asistente general localizar documentación de uso y
leer el archivo correspondiente antes de explicar un procedimiento. Las rutas
son relativas a la raíz del repositorio.

La herramienta `get_user_guides` usa este catálogo como lista permitida. Agrega
aquí únicamente material apto para usuarios finales; no incluir informes
internos, hallazgos técnicos ni borradores que indiquen que no deben cargarse
en el chatbot.

| id | título | ruta relativa al repositorio | palabras clave |
| --- | --- | --- | --- |
| ventas-registrar-abono | Tutorial: registrar un abono de cliente con recibo de caja | `GeneralDocmentation/userGuides/tutorials/ventas/registrar-abono-recibo-de-caja.md` | abono, abonos, recibo de caja, recaudo, cartera, pago de cliente, cuentas por cobrar |
| ventas-registrar-anticipo | Tutorial: registrar un anticipo y usar saldo a favor | `GeneralDocmentation/userGuides/tutorials/ventas/registrar-anticipo-saldo-a-favor.md` | anticipo, anticipos, saldo a favor, pago adelantado, recibo de caja, cruzar anticipo |
| ventas-registrar-factura | Guía: registrar una factura de venta | `GeneralDocmentation/userGuides/tutorials/ventas/registrar-factura-de-venta.md` | factura de venta, facturar, facturación, productos, servicios, métodos de pago, factura electrónica |
| ventas-registrar-recibo-de-caja | Guía: registrar un recibo de caja | `GeneralDocmentation/userGuides/tutorials/ventas/registrar-recibo-de-caja.md` | recibo de caja, registrar recibo, recaudo, ingresos, abono, anticipo, cartera, métodos de pago |
| ventas-registrar-orden-cliente | Guía: registrar una orden de cliente | `GeneralDocmentation/userGuides/tutorials/ventas/registrar-orden-de-cliente.md` | orden de cliente, orden de venta de cliente, pedido de cliente, cotización, productos, servicios |
| procesos-crear-instancia | Guía: crear un proceso | `GeneralDocmentation/userGuides/tutorials/procesos/crear-proceso.md` | crear proceso, nuevo proceso, iniciar proceso, instancia de proceso, seguimiento, pasos del proceso |
| mcp-conectar-aplicaciones | Guía: conectar Claude Code o Codex con SGA360 | `GeneralDocmentation/userGuides/appGuides/mcp/McpClaudeGuide.jsx` | MCP, conectar, Claude Code, Codex, integración, herramientas, conexión |

Los archivos de `tutorials/hallazgos/` son notas internas y dicen
explícitamente que no deben cargarse en el chatbot. Los guiones de producción
no son instrucciones de uso para el usuario final.
