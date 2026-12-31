# Módulo de comunicaciones SGA (WhatsApp y correo)

Documento base para desarrollo. Fecha: 30 de diciembre de 2026.

## 1. Objetivo

Enviar avisos automáticos y mensajes personalizados cuando ocurren cosas en SGA (orden creada, cambio de etapa, despacho), con un enlace para consultar la guía y el progreso del trabajo.

| Remitente | Destinatario |
|---|---|
| SGA | Las empresas clientes y sus usuarios |
| Cada empresa | Sus terceros y sus usuarios |

Canales: **WhatsApp** por la Cloud API de Meta y **correo** por Amazon SES. Al inicio todo sale desde el número y el dominio de SGA, con el nombre de la empresa en el mensaje.

## 2. Estado actual

| Elemento | Estado |
|---|---|
| Esquema `"Communication"` y columnas de contacto | **Aplicado** en la base de Render |
| Migración | `api/migrations/20261230_001_communication_schema.sql` |
| Servicios, controladores y rutas | Por construir |
| Cuentas de Meta y AWS | Las crea dirección; pedir credenciales de prueba |

La migración se puede volver a ejecutar sin duplicar nada. Úsenla para crear las tablas en su base de pruebas. **No desarrollen contra producción.**

## 3. Arquitectura

```
Evento en la app                     Envío manual
      │                                    │
      │                       whatsappController / emailController
      └──────────► notificationService.emit()
                        │  configuración del destinatario + plantilla
                        ▼
                 "Communication".outbox (pending)
                        │
                   outboxWorker
                  ┌─────┴──────┐
         whatsappService    emailService
                  │              │
            Meta Cloud API   Amazon SES
                  │              │
               webhook     Amazon SNS → webhook
                  └─────┬──────┘
                        ▼
          "Communication".delivery_events → actualiza outbox
```

### Archivos propuestos

```
api/
├─ routes/notifications.routes.js
├─ controllers/
│  ├─ whatsappController.js      envío manual, webhook, historial
│  └─ emailController.js         envío manual, plantillas, baja, webhook
└─ services/notifications/
   ├─ notificationService.js     emit(evento, datos): única puerta de entrada
   ├─ preferenceService.js       lee y actualiza notifications.config
   ├─ templateService.js         plantillas y variables
   ├─ previewLinkService.js      enlace seguro de solo lectura
   ├─ outboxWorker.js            procesa la cola y reintenta
   ├─ whatsappService.js         único archivo que habla con Meta
   └─ emailService.js            SES por SMTP con nodemailer
```

## 4. Base de datos

### 4.1 Columnas nuevas en tablas existentes

| Tabla | Columnas | Uso |
|---|---|---|
| `"Ecosystem".thirdparties` | `"contactPhone"`, `"contactMail"` | Si están vacías, usar `phone` y `mail` |
| `"Ecosystem".companies` | `"contactPhone"`, `"contactMail"` | Contacto de la empresa cliente |

El teléfono va en formato E.164 (`+573001234567`). Los valores existentes en `phone` pueden no tenerlo: validar y normalizar antes de enviar.

### 4.2 Tablas de `"Communication"`

| Tabla | Función | Columnas |
|---|---|---|
| `event_types` | Catálogo de eventos | `code`, `name`, `category`, `active` |
| `email_templates` | Correos en HTML | `id`, `company_id`, `event_code`, `code`, `name`, `subject`, `html_body`, `text_body`, `design`, `variables`, `active`, `created_at`, `updated_at` |
| `whatsapp_templates` | Copia local de plantillas de Meta | `id`, `company_id`, `event_code`, `code`, `meta_template_name`, `language`, `meta_category`, `header_text`, `body_text`, `footer_text`, `buttons`, `variables`, `meta_template_id`, `meta_status`, `active`, `created_at`, `updated_at` |
| `notifications` | Configuración por usuario o tercero | `id`, `company_id`, `user_id`, `"thirdParty_id"`, `config`, `enabled`, `muted_until`, `last_notified_at`, `last_read_at`, `created_at`, `updated_at`, `updated_by` |
| `outbox` | Cola e historial | `id`, `company_id`, `recipient_type`, `"thirdParty_id"`, `user_id`, `channel`, `event_code`, `email_template_id`, `whatsapp_template_id`, `destination`, `payload`, `status`, `attempts`, `next_attempt_at`, `provider_message_id`, `last_error`, `dedupe_key`, `created_at`, `sent_at` |
| `delivery_events` | Respuestas de los proveedores | `id`, `outbox_id`, `channel`, `provider_event_id`, `event_type`, `raw`, `received_at` |

Reglas:

- En plantillas, `company_id` nulo significa plantilla global de SGA.
- En `notifications` va `user_id` **o** `"thirdParty_id"`, nunca ambos. Hay una sola fila por destinatario y compañía.
- `outbox.recipient_type`: `third_party`, `user` o `company`.
- `outbox.status`: `pending`, `sending`, `sent`, `delivered`, `read`, `failed`, `skipped`.
- `updated_at` se actualiza solo en `notifications`; en las plantillas lo debe hacer el código.
- La base **no** comprueba que el usuario, tercero o plantilla pertenezcan a `company_id`. Lo debe validar el servicio.

Datos iniciales: eventos `order.created`, `order.step_changed` y `order.dispatched`; una plantilla de correo y una de WhatsApp (`sga_order_created`, en `draft`) para orden creada.

### 4.3 `notifications.config`

```json
{
  "version": 1,
  "channels": {
    "email":    { "enabled": false, "consent_at": null, "consent_source": null },
    "whatsapp": { "enabled": false, "consent_at": null, "consent_source": null },
    "in_app":   { "enabled": true }
  },
  "events": {
    "order.created":      { "email": true,  "whatsapp": true,  "in_app": true },
    "order.step_changed": { "email": false, "whatsapp": false, "in_app": true },
    "order.dispatched":   { "email": true,  "whatsapp": true,  "in_app": true }
  },
  "quiet_hours": { "from": "19:00", "to": "07:00" },
  "permissions": {}
}
```

Se envía solo si existe la fila, `enabled` es verdadero, `muted_until` ya pasó, y el canal y el evento están activos.

- Actualizar con `jsonb_set`, sin reemplazar todo el objeto.
- `permissions` está por definir; solo un administrador puede cambiarlo y el API debe validarlo.
- El horario de silencio se calcula con `company_settings.time_zone`, usando `api/services/businessTimeZoneService.js`.

## 5. Eventos

```js
await notificationService.emit('order.created', {
  companyId, thirdPartyId, documentId
}, { client }); // misma transacción de la orden
```

`emit` solo escribe en `outbox`; el envío ocurre después. Usar un `dedupe_key` como `order.created:whatsapp:<documentId>:<destinatario>`.

| Evento | Dónde engancharlo |
|---|---|
| `order.created` | `processController.createDocument` (se llama desde varios puntos y crea distintos documentos: filtrar por tipo) |
| `order.step_changed` | `processController.nextProcessStep` |
| `order.dispatched` | `nexo360Controller.registerDeliveryOrder`, propio de 4K. **Falta definir** qué es "despachado" para las demás empresas |

El driver es `pg`: usar `$1, $2...`, no `?`.

## 6. Credenciales y entorno

Las entrega dirección por un gestor de contraseñas. **Nunca** van en el código, en el repositorio ni en el chat.

```
# WhatsApp
WHATSAPP_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_BUSINESS_ACCOUNT_ID=
WHATSAPP_APP_SECRET=             # validar la firma del webhook
WHATSAPP_WEBHOOK_VERIFY_TOKEN=   # lo define el equipo

# Correo (Amazon SES)
SMTP_HOST=email-smtp.us-east-1.amazonaws.com   # según la región elegida
SMTP_PORT=465
SMTP_USER=
SMTP_PASS=
MAIL_FROM=

# Enlaces
APP_PUBLIC_URL=
```

Límites en pruebas:

- **WhatsApp:** número de prueba de Meta, hasta 5 destinatarios registrados; el token temporal dura cerca de un día.
- **SES (sandbox):** solo direcciones verificadas, hasta 200 correos al día.

Fuera de las 24 horas posteriores a un mensaje de la persona, WhatsApp solo permite plantillas aprobadas.

## 7. Seguridad (obligatorio)

1. **Enlaces de seguimiento.** Las páginas `/preview/Document/:company_key/:doc_id` y `/preview/Process/:company_key/:instance_id` usan rutas en las que no se vio exigencia de sesión, como `/getDocuments` y `/process/nextProcessStep`. No enviar esos enlaces tal cual: crear un enlace con código aleatorio, con vencimiento y de solo lectura. Las rutas actuales hay que protegerlas aparte.
2. **Envío manual:** exigir sesión y validar el acceso a la compañía.
3. **Webhooks:** verificar la firma de Meta y de Amazon SNS.
4. **HTML:** escapar las variables, limpiar el HTML que escriban las empresas y previsualizar en un `iframe` con `sandbox`.
5. **Contraseña SMTP en el código:** `sendMailF` en `api/app.js` tiene una escrita. Hay que cambiarla y pasarla a variable de entorno. No reutilizar esa función (además usa `infoR.form` en vez de `infoR.from`).
6. **Consentimiento:** registrar `consent_at` y `consent_source` antes de activar un canal. Las promociones requieren baja. Dirección debe validar lo legal (Ley 1581 y Ley 2300).

## 8. Plan de trabajo

| Etapa | Entrega | Lista cuando |
|---|---|---|
| 1 | Núcleo: `notificationService`, configuración, plantillas, cola | Un evento de prueba crea una sola fila en `outbox`, y ninguna si el canal está apagado |
| 2 | Enlace seguro | Solo permite consultar el documento de ese enlace y vence |
| 3 | Correo con SES | Llega a un correo verificado; rebotes y quejas quedan registrados |
| 4 | WhatsApp con Meta | Llega al número de prueba y el estado se actualiza |
| 5 | Pantallas de configuración y plantillas | Se activa o apaga cada aviso por usuario y tercero |
| 6 | Envíos masivos | Con consentimiento, baja y control de ritmo |

## 9. Pendiente por diseñar

Cada punto necesita una migración nueva, solo aditiva, o una decisión:

- Tabla para los códigos de los enlaces seguros.
- Recuperación de filas que queden en `sending` (por ejemplo, una columna `locked_at`). Tomar la cola con `FOR UPDATE SKIP LOCKED`.
- Campañas masivas y enlace de baja.
- Configuración para el destinatario `company`: `notifications` solo cubre usuarios y terceros.
- Si cada empresa tendrá número y dominio propios.
- Texto libre de WhatsApp: registrar cuándo escribió la persona para saber si la ventana de 24 horas está abierta.
