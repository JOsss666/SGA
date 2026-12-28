import { LabelValue } from '../LabelValue';
import { TagIndicator } from '../TagIndicator';
import { ProgressBar } from '../ProgressBar';
import { OutstandingAnalyticCard } from '../OutstandingAnalyticCard';
import { NormalCard } from '../NormalCard';
import { ActionButton } from './ActionButton';
import { CapsuleButtonAi } from './CapsuleButtonAi';
import { TaskProgress } from './taskProgress';
import { NoticeCard } from './noticeCard';
import { ChangePreview } from './changePreview';
import { DataTable } from './dataTable';
import { ResultList } from './resultList';
import { FileResult } from './fileResult';

/**
 * Catálogo de componentes que el agente puede pedir que se rendericen.
 *
 * Dos reglas que no se saltan:
 *  1. Solo se renderiza lo que está en este mapa. Nunca un lookup libre sobre
 *     el nombre que mande el modelo.
 *  2. Cada prop pasa por un normalizador. Varios de estos componentes meten sus
 *     props en className o en style inline, así que un valor sin validar es una
 *     vía para inyectar clases o CSS arbitrario.
 *
 * Para exponer un componente nuevo: impórtalo, añade una entrada aquí con sus
 * props normalizadas, y descríbelo en las instrucciones del agente
 * (api/systemAI/agents/definitions/generalAssistant.agent.js).
 */

// --- Normalizadores ---

const label = (value, max = 160) => {
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, max) : undefined;
};

const number = ({ min = -Infinity, max = Infinity } = {}) => value => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return undefined;
    return Math.min(Math.max(parsed, min), max);
};

const oneOf = allowed => value => (allowed.includes(value) ? value : undefined);

// Los patrones exigen string explícito: regex.test(undefined) compara contra
// la cadena "undefined" y daría por buenos valores que nadie envió.
const matches = (pattern, value) => typeof value === 'string' && pattern.test(value);

// El color entra a un style inline: solo se acepta un hex de 6 dígitos.
const hexColor = value => (matches(/^#[0-9a-fA-F]{6}$/, value) ? value : undefined);

// El id de la acción y sus params los valida el catálogo de acciones al
// renderizar: aquí solo se comprueba la forma.
const actionId = value => (typeof value === 'string' ? value : undefined);
const plainObject = value => (
    value && typeof value === 'object' && !Array.isArray(value) ? value : undefined
);

// El modelo manda el nombre del icono, nunca JSX ni una clase completa.
// Se valida aquí y ComponentMessage lo convierte en elemento al renderizar.
const iconName = value => (matches(/^[a-z0-9-]{1,40}$/, value) ? value : undefined);

// Los componentes de datos aceptan solo campos de texto y valores simples.
const longLabel = value => label(value, 600);
const scalar = value => {
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    return typeof value === 'string' ? value.slice(0, 600) : undefined;
};
const records = (limit, normalize) => value => Array.isArray(value)
    ? value.slice(0, limit).filter(item => item && typeof item === 'object' && !Array.isArray(item))
        .map(normalize).filter(Boolean)
    : undefined;
const columnKey = value => matches(/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/, value)
    && !['__proto__', 'constructor', 'prototype'].includes(value) ? value : undefined;
const tableRows = records(50, row => Object.fromEntries(
    Object.entries(row).slice(0, 12).filter(([key]) => columnKey(key))
        .map(([key, value]) => [key, scalar(value)])
));
const stepList = records(20, step => {
    const text = label(step.label);
    return text ? {
        label: text, description: longLabel(step.description),
        status: oneOf(['pending', 'running', 'done', 'failed'])(step.status) || 'pending'
    } : null;
});
const changeList = records(30, change => {
    const text = label(change.label);
    return text ? { label: text, before: scalar(change.before), after: scalar(change.after) } : null;
});
const columnList = records(12, column => {
    const key = columnKey(column.key);
    return key ? { key, label: label(column.label) || key } : null;
});
const resultItems = records(30, item => {
    const text = label(item.label);
    return text ? { label: text, description: longLabel(item.description), badge: label(item.badge, 60) } : null;
});

// --- Catálogo ---

export const CHAT_COMPONENTS = Object.freeze({
    LabelValue: {
        component: LabelValue,
        props: { title: label, value: label }
    },
    TagIndicator: {
        component: TagIndicator,
        props: {
            title: label,
            desc: label,
            // Construye la clase `${type}_color`: solo los tipos con CSS real.
            type: oneOf(['active', 'category', 'disabled', 'indicator', 'suspended'])
        }
    },
    ProgressBar: {
        component: ProgressBar,
        props: { progress: number({ min: 0, max: 100 }) }
    },
    Button:{
        component:CapsuleButtonAi,
        props:{ onClick: ()=>{
            alert('Doc type y ownSerial')
        } }
    },
    OutstandingAnalyticCard: {
        component: OutstandingAnalyticCard,
        props: {
            title: label,
            value: label,
            description: label,
            color: hexColor,
            icon: iconName
        }
    },
    NormalCard: {
        component: NormalCard,
        props: { title: label, description: label, onlyTitle: oneOf([true, false]) }
    },
    ActionButton: {
        component: ActionButton,
        props: { action: actionId, params: plainObject }
    },
    TaskProgress: {
        component: TaskProgress,
        props: { title: label, steps: stepList }
    },
    NoticeCard: {
        component: NoticeCard,
        props: { type: oneOf(['info', 'success', 'warning', 'error']), title: label, description: longLabel }
    },
    ChangePreview: {
        component: ChangePreview,
        props: { title: label, changes: changeList }
    },
    DataTable: {
        component: DataTable,
        props: { title: label, columns: columnList, rows: tableRows }
    },
    ResultList: {
        component: ResultList,
        props: { title: label, items: resultItems, selectable: oneOf([true, false]) }
    },
    FileResult: {
        component: FileResult,
        props: { name: label, description: longLabel, status: oneOf(['ready', 'loading', 'error']) }
    }
});

/**
 * Descarta el componente si no está en el catálogo y cualquier prop que no esté
 * declarada o que no supere su normalizador.
 */
export const resolveChatComponent = entry => {
    const componentName = entry?.component;
    // hasOwn y no acceso directo: CHAT_COMPONENTS['constructor'] devolvería un
    // valor heredado de Object.prototype y pasaría por bueno.
    if (typeof componentName !== 'string' || !Object.hasOwn(CHAT_COMPONENTS, componentName)) return null;
    const definition = CHAT_COMPONENTS[componentName];

    const props = {};
    for (const [name, normalize] of Object.entries(definition.props)) {
        const value = normalize(entry?.props?.[name]);
        if (value !== undefined) props[name] = value;
    }
    return { name: componentName, Component: definition.component, props, iconName: props.icon };
};
