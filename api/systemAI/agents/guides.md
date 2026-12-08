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
| mcp-conectar-aplicaciones | Guía: conectar Claude Code o Codex con SGA360 | `GeneralDocmentation/userGuides/appGuides/mcp/McpClaudeGuide.jsx` | MCP, conectar, Claude Code, Codex, integración, herramientas, conexión |

Los archivos de `tutorials/hallazgos/` son notas internas y dicen
explícitamente que no deben cargarse en el chatbot. Los guiones de producción
no son instrucciones de uso para el usuario final.
