# Componentes del chat

Los componentes visuales viven en esta carpeta y usan los tokens de tema de
`UserApp.css`. Los componentes de presentación del catálogo se pueden mostrar
mediante el bloque `component` de Markdown. Los callbacks se suministran desde
la aplicación y nunca se reciben del modelo.

## Componentes

| Componente | Uso | Propiedades |
| --- | --- | --- |
| `ActionApproval` | Solicitar permiso antes de una operación de riesgo | `request`, `status`, `onDecision` |
| `TaskProgress` | Mostrar el avance de una tarea | `title`, `steps` con `label`, `description` y `status` |
| `ChangePreview` | Revisar valores antes y después | `title`, `changes` con `label`, `before` y `after` |
| `DataTable` | Mostrar registros en una tabla desplazable | `title`, `columns` con `key` y `label`, `rows` |
| `NoticeCard` | Mostrar información, éxito, advertencias o errores | `type`, `title`, `description` |
| `ResultList` | Mostrar coincidencias y permitir elegir una | `title`, `items`, `selectable`, `onSelect` |
| `FileResult` | Mostrar un archivo y ofrecer acciones de apertura o descarga | `name`, `description`, `status`, `onOpen`, `onDownload` |

`TaskProgress` acepta estados `pending`, `running`, `done` y `failed`.
`NoticeCard` acepta `info`, `success`, `warning` y `error`.
`FileResult` acepta `ready`, `loading` y `error`.
Los elementos de `ResultList` llevan `label`, `description` y `badge`.
Con `selectable: true`, elegir un elemento prepara una respuesta editable en
el campo del chat. El usuario decide cuándo enviarla. En uso directo con React,
`onSelect` recibe el elemento elegido.

## Presentación desde Markdown

`TaskProgress`, `ChangePreview`, `DataTable`, `NoticeCard`, `ResultList` y
`FileResult` están registrados en `chatComponents.js`. En este modo son
informativos. Por ejemplo, el contenido de un bloque `component` puede ser

```json
{
  "component": "DataTable",
  "props": {
    "title": "Facturas encontradas",
    "columns": [
      { "key": "number", "label": "Factura" },
      { "key": "total", "label": "Total" }
    ],
    "rows": [{ "number": "FV-123", "total": "$ 150.000" }]
  }
}
```

El catálogo limita las filas y los campos admitidos. Los datos de ejemplo son
ilustrativos. Las instrucciones del asistente general incluyen los contratos en
`api/systemAI/agents/presentation/chatPresentation.js`. El asistente puede
elegir estos componentes cuando faciliten la lectura y debe usar datos reales
de sus herramientas.

Para presentar opciones seleccionables, el bloque puede contener

```json
{
  "component": "ResultList",
  "props": {
    "title": "Selecciona un tercero",
    "selectable": true,
    "items": [
      { "label": "Tercero encontrado", "description": "Referencia visible" }
    ]
  }
}
```

`ActionApproval` llega mediante propuestas del servidor. `FileResult` muestra
metadatos desde el bloque; abrir o descargar requiere callbacks de la aplicación.
El avance en vivo de las consultas se presenta mediante `ActivityLog` y
`PlanSummary`.

## Aprobación y acciones

Monta `ActionApproval` desde el contenedor del chat cuando llegue una solicitud
de aprobación autenticada del servidor. El bloque Markdown no puede crear
aprobaciones ni proporcionar callbacks.

```jsx
<ActionApproval
    request={{
        id: approval.id,
        title: approval.title,
        description: approval.description,
        risk: 'high',
        details: approval.details
    }}
    status={approval.status}
    onDecision={async ({ requestId, decision }) => {
        await submitApprovalDecision(requestId, decision);
    }}
/>
```

`details` contiene objetos con `label` y `value`. El riesgo puede ser `low`,
`medium` o `high`. El estado inicial es `pending` y también admite `approved`,
`denied` y `expired`. `onDecision` recibe `allow` o `deny` y debe resolver
cuando el servidor acepte la decisión. Si falla, la tarjeta permite reintentar.

La integración del servidor debe vincular el identificador con la operación y
sus parámetros, validar usuario, compañía y permisos, gestionar vencimiento y
evitar ejecuciones duplicadas. La operación solo se ejecuta tras la autorización
del servidor. El componente comunica la decisión y no ejecuta la operación.
La misma regla se aplica a los callbacks de selección, apertura y descarga.

## Herramientas útiles para el asistente

Estas capacidades pueden incorporarse al sistema de herramientas según el
alcance y los permisos del usuario.

- **Buscar registros** — localizar terceros, documentos y procesos por nombre,
  referencia o importe y recuperar el detalle de una coincidencia.
- **Consultar una ficha** — obtener el detalle autorizado de un registro
  identificado, con su referencia visible.
- **Comparar registros** — presentar diferencias de campos o versiones con
  `ChangePreview`.
- **Preparar cambios** — generar una propuesta verificable antes de una escritura
  y solicitar autorización con `ActionApproval`.
- **Consultar el avance** — informar el estado real de trabajos de varios pasos
  con `TaskProgress`.
- **Generar un archivo** — entregar una referencia a un archivo autorizado y
  ofrecer su apertura o descarga con `FileResult`.
- **Consultar una guía** — recuperar instrucciones de uso y mostrar advertencias
  o pasos pendientes con `NoticeCard`.

Las herramientas que escriben datos requieren autorización y validación en el
servidor. Los componentes de este catálogo no añaden endpoints ni ejecutan
escrituras.
