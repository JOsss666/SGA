# systemAI

Infraestructura central de inteligencia artificial de SGA.

Esta carpeta concentra la definicion, ejecucion, seguridad, memoria y
observabilidad de los agentes. El resto de la API debe interactuar con este
sistema a traves de su capa publica en `api/`, sin depender directamente de un
SDK de OpenRouter, OpenAI u otro proveedor.

## Estructura

```text
systemAI/
├── api/                    # Entrada HTTP del modulo
│   ├── controllers/        # Adaptacion de solicitudes y respuestas
│   ├── routes/             # Endpoints de agentes, sesiones y ejecuciones
│   └── schemas/            # Validacion de payloads HTTP
├── agents/
│   ├── definitions/        # Configuracion declarativa de cada agente
│   └── orchestration/      # Ciclos, delegacion y seleccion de agentes
├── config/                 # Configuracion y variables de entorno del modulo
├── core/
│   ├── contracts/          # Interfaces independientes del proveedor
│   └── errors/             # Errores propios del dominio de IA
├── evaluations/
│   ├── datasets/           # Casos de prueba y ejemplos esperados
│   └── graders/            # Evaluadores de calidad, costo y seguridad
├── knowledge/
│   ├── loaders/            # Ingestion y normalizacion de conocimiento
│   └── retrieval/          # Recuperacion de contexto relevante
├── memory/
│   ├── repositories/       # Acceso a conversaciones y memorias persistentes
│   └── strategies/         # Resumen, recorte y memoria de largo plazo
├── middleware/             # Rate limiting y manejo de errores HTTP
├── observability/
│   ├── logging/            # Registro estructurado de ejecuciones
│   ├── metrics/            # Tokens, latencia, errores y costos
│   └── tracing/            # Trazas de pasos y llamadas a herramientas
├── persistence/
│   ├── migrations/         # Cambios aditivos de esquema para IA
│   └── repositories/       # Persistencia de agentes, skills y ejecuciones
├── providers/
│   ├── openai/             # Adaptador para API directa de OpenAI
│   └── openrouter/         # Adaptador para OpenRouter
├── security/
│   ├── guardrails/         # Validacion de entradas y salidas
│   └── permissions/        # Autorizacion de agentes y herramientas
├── skills/
│   ├── definitions/        # Skills versionadas y sus metadatos
│   └── loaders/            # Descubrimiento y carga de skills
└── tools/
    ├── definitions/        # Contratos y catalogo de herramientas
    └── executors/          # Ejecucion controlada de herramientas
```

Las pruebas de este módulo están centralizadas en `../test/systemAI/unit/`.

## Reglas de dependencia

1. `core` no depende de SDKs externos ni de Express.
2. `providers` implementa los contratos de `core`.
3. `agents`, `skills`, `memory` y `tools` trabajan contra contratos, no contra
   un proveedor concreto.
4. `api` solo adapta HTTP al dominio y no contiene logica del agente.
5. La identidad proviene de una cookie HttpOnly y toda herramienta valida
   permisos y el alcance de `company_id` antes de leer
   o modificar datos.
6. Las operaciones sensibles o de escritura deben admitir aprobacion humana y
   dejar una traza auditable.

## Orden sugerido de implementacion

1. Contratos del proveedor y del ejecutor de agentes.
2. Adaptador de OpenRouter y configuracion segura.
3. Registro declarativo de agentes, skills y tools.
4. Sesiones y memoria persistidas en PostgreSQL.
5. Endpoint de ejecucion con streaming, limites y auditoria.
6. Evaluaciones y adaptador opcional de OpenAI directo.

## Adjuntos del chat con R2

El chat puede cargar documentos directamente desde el navegador a un bucket
privado de Cloudflare R2. SGA verifica el objeto y entrega a OpenRouter una URL
de lectura temporal para PDF e imágenes. Los archivos CSV y Markdown se leen
como texto. Sin configuración de R2 privado se mantiene la carga multipart.

### Configuración

1. Crea un bucket privado dedicado. Desactiva su acceso público y sus dominios
   personalizados. El nombre debe ser distinto de `R2_BUCKET`, usado por el
   almacenamiento existente.
2. Configura en el backend `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY` y `R2_CHAT_BUCKET` con credenciales que permitan
   leer y escribir en ese bucket. Conserva las credenciales en el servidor.
3. Configura CORS en el bucket para permitir `PUT` desde los orígenes de la
   interfaz. Por ejemplo, sustituye el origen por el dominio real.

```json
[
  {
    "AllowedOrigins": ["https://tu-interfaz.example"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

4. Configura una regla de ciclo de vida para eliminar los objetos del prefijo
   `chat/` cuando termine el período de retención definido por la organización.
   Las URLs firmadas son temporales y los objetos permanecen hasta que la regla
   los elimine.

La URL de carga dura 5 minutos y la de lectura 30 minutos. El servidor verifica
la compañía, el usuario, el tamaño, el tipo y la firma del archivo. Se admiten
hasta 10 MB por archivo. Si el navegador no logra cargar a R2, se utiliza la
carga multipart existente. OpenRouter recibe las URLs firmadas para procesar los
documentos y debe poder acceder a ellas.
