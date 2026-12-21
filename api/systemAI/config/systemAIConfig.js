import 'dotenv/config';

const parsePositiveInteger = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const parsePositiveNumber = (value, fallback) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const defaultModel = process.env.SYSTEM_AI_DEFAULT_MODEL || 'openai/gpt-4.1-mini';

// Cada tier apunta a un modelo configurable por entorno. Sin configuración
// explícita todos caen al modelo por defecto, así el selector del chat nunca
// rompe un despliegue existente.
const modelTiers = Object.freeze({
    'low-consume': process.env.SYSTEM_AI_MODEL_TIER_LOW_CONSUME || defaultModel,
    fast: process.env.SYSTEM_AI_MODEL_TIER_FAST || defaultModel,
    think: process.env.SYSTEM_AI_MODEL_TIER_THINK || defaultModel,
    pro: process.env.SYSTEM_AI_MODEL_TIER_PRO || defaultModel
});

// Modelos de OpenRouter que el usuario puede elegir en el chat. Es una
// allowlist: el cliente solo envía la clave `id` y el servidor la traduce al
// identificador real, así no se puede pedir un modelo arbitrario o costoso.
const availableModels = Object.freeze([
    { id: 'gpt-4.1-mini', model: 'openai/gpt-4.1-mini', label: 'GPT-4.1 Mini', brand: 'openai', description: 'ChatGPT · Rápido y económico.' },
    { id: 'gpt-6-luna', model: 'openai/gpt-6-luna', label: 'GPT-6 Luna', brand: 'openai', description: 'ChatGPT · Bajo costo.' },
    { id: 'gpt-6.2-sol', model: 'openai/gpt-6.2-sol', label: 'GPT-6.2 Sol', brand: 'openai', description: 'ChatGPT · Equilibrio entre calidad y costo.' },
    { id: 'claude-haiku-5.5', model: 'anthropic/claude-haiku-5.5', label: 'Claude Haiku 5.5', brand: 'anthropic', description: 'Claude · Rápido y económico.' },
    { id: 'claude-sonnet-5.5', model: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5', brand: 'anthropic', description: 'Claude · Equilibrio entre calidad y costo.' },
    { id: 'claude-opus-5.5', model: 'anthropic/claude-opus-5.5', label: 'Claude Opus 5.5', brand: 'anthropic', description: 'Claude · Máxima capacidad, mayor costo.' },
    { id: 'gemini-3.8-flash', model: 'google/gemini-3.8-flash', label: 'Gemini 3.8 Flash', brand: 'google', description: 'Gemini · Rápido.' },
    { id: 'deepseek-v4.1-flash', model: 'deepseek/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash', brand: 'deepseek', description: 'DeepSeek · Bajo costo.' }
].map(option => Object.freeze(option)));

const modelsById = Object.freeze(Object.fromEntries(availableModels.map(option => [option.id, option])));

// Instrucciones fijas definidas en el servidor. El cliente solo envía la clave,
// nunca el texto, para que no se pueda inyectar contexto arbitrario.
const modeInstructions = Object.freeze({
    creation: 'El usuario está en modo Creación: prioriza redactar, proponer y estructurar contenido nuevo a partir de los datos disponibles.',
    analysis: 'El usuario está en modo Análisis: prioriza interpretar cifras, comparar periodos y explicar tendencias, señalando siempre de qué datos partes.',
    search: 'El usuario está en modo Búsqueda: prioriza localizar registros concretos y responder con datos puntuales y verificables, sin elaborar de más.',
    action: 'El usuario está en modo Acciones: prioriza indicar los pasos concretos a seguir dentro de SGA. No afirmes haber ejecutado nada que no hayas ejecutado realmente.'
});

const systemAIConfig = Object.freeze({
    enabled: process.env.SYSTEM_AI_ENABLED === 'true',
    provider: process.env.SYSTEM_AI_PROVIDER || 'openrouter',
    defaultModel,
    modelTiers,
    // Opcionales: otro modelo para las consultas de cada tarea o para preparar
    // acciones. Un modelo que el usuario elija en el chat tiene prioridad.
    taskModel: process.env.SYSTEM_AI_TASK_MODEL || null,
    actionModel: process.env.SYSTEM_AI_ACTION_MODEL || null,
    availableModels,
    modelsById,
    modeInstructions,
    maxInputCharacters: parsePositiveInteger(process.env.SYSTEM_AI_MAX_INPUT_CHARACTERS, 12000),
    maxOutputTokens: parsePositiveInteger(process.env.SYSTEM_AI_MAX_OUTPUT_TOKENS, 6000),
    maxHistoryMessages: parsePositiveInteger(process.env.SYSTEM_AI_MAX_HISTORY_MESSAGES, 12),
    maxHistoryCharacters: parsePositiveInteger(process.env.SYSTEM_AI_MAX_HISTORY_CHARACTERS, 20000),
    requestTimeoutMs: parsePositiveInteger(process.env.SYSTEM_AI_REQUEST_TIMEOUT_MS, 60000),
    // 0 = sin límite de solicitudes. Un número positivo vuelve a activarlo.
    requestsPerMinute: parsePositiveInteger(process.env.SYSTEM_AI_REQUESTS_PER_MINUTE, 0),
    maxCostPerRun: parsePositiveNumber(process.env.SYSTEM_AI_MAX_COST_PER_RUN, 0.10),
    // Apagado por defecto: al activarlo, una ejecución que supere el costo
    // máximo se detiene antes de pedir otro paso al modelo.
    enforceCostLimit: process.env.SYSTEM_AI_ENFORCE_COST_LIMIT === 'true',
    plannerModel: process.env.SYSTEM_AI_PLANNER_MODEL || defaultModel,
    plannerTimeoutMs: parsePositiveInteger(process.env.SYSTEM_AI_PLANNER_TIMEOUT_MS, 8000),
    openRouter: Object.freeze({
        apiKey: process.env.OPENROUTER_API_KEY || '',
        baseUrl: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
        appUrl: process.env.OPENROUTER_APP_URL || '',
        appName: process.env.OPENROUTER_APP_NAME || 'SGA360'
    })
});

export const validateSystemAIConfig = () => {
    const errors = [];

    if (!systemAIConfig.enabled) errors.push('SYSTEM_AI_ENABLED debe ser true.');
    if (systemAIConfig.provider === 'openrouter' && !systemAIConfig.openRouter.apiKey) {
        errors.push('OPENROUTER_API_KEY no está configurada.');
    }
    for (const [tier, model] of Object.entries(systemAIConfig.modelTiers)) {
        if (typeof model !== 'string' || !model.trim()) {
            errors.push(`El tier ${tier} no tiene un modelo configurado.`);
        }
    }

    return errors;
};

export default systemAIConfig;
