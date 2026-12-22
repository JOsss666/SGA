import { useState } from 'react';
import './activityLog.css';

// Etiquetas por nombre de función de tool, tal como llegan en los eventos
// `tool` / `tool_result` del stream.
const TOOL_LABELS = Object.freeze({
    search_sga: { text: 'el buscador de SGA', icon: 'fa-magnifying-glass' },
    get_search_result: { text: 'un resultado de la búsqueda', icon: 'fa-file-lines' },
    search_products: { text: 'productos', icon: 'fa-box' },
    search_receivables: { text: 'cartera', icon: 'fa-hand-holding-dollar' },
    find_third_party: { text: 'un tercero', icon: 'fa-user' },
    get_third_parties: { text: 'terceros', icon: 'fa-users' },
    get_company_document_defaults: { text: 'valores por defecto de documentos', icon: 'fa-sliders' },
    get_document_options: { text: 'opciones de documentos', icon: 'fa-list' },
    get_document_template: { text: 'la plantilla del documento', icon: 'fa-file' },
    get_documents: { text: 'documentos', icon: 'fa-folder-open' },
    get_facturation_sell_invoices: { text: 'facturas de venta', icon: 'fa-file-invoice-dollar' },
    get_facturation_purchases: { text: 'documentos de compra', icon: 'fa-cart-shopping' },
    get_facturation_accountability: { text: 'balance contable', icon: 'fa-scale-balanced' },
    get_process_process_instances: { text: 'procesos', icon: 'fa-diagram-project' },
    get_user_guides: { text: 'las guías de uso', icon: 'fa-book' },
    propose_cash_receipt: { text: 'el recibo de caja propuesto', icon: 'fa-receipt' },
    propose_sell_invoice: { text: 'la factura propuesta', icon: 'fa-file-invoice' }
});
const UNKNOWN_TOOL = { text: 'información del sistema', icon: 'fa-gear' };

const ARGUMENT_LABELS = Object.freeze({
    query: 'búsqueda', search: 'búsqueda', name: 'nombre', id: 'ID',
    date: 'fecha', date_from: 'desde', date_to: 'hasta', start_date: 'desde', end_date: 'hasta',
    serial: 'consecutivo', status: 'estado', limit: 'máximo', third_party_id: 'tercero'
});

const TASK_STATES = Object.freeze({
    pending: { icon: 'fa-regular fa-circle', label: 'Pendiente' },
    running: { icon: 'fa-solid fa-circle-notch fa-spin', label: 'En curso' },
    completed: { icon: 'fa-solid fa-check', label: 'Completada' },
    needs_user: { icon: 'fa-solid fa-circle-question', label: 'Falta un dato tuyo' },
    failed: { icon: 'fa-solid fa-triangle-exclamation', label: 'No se completó' },
    skipped: { icon: 'fa-solid fa-forward', label: 'Omitida' },
    stopped: { icon: 'fa-solid fa-stop', label: 'Detenida' }
});

const describeArguments = args => Object.entries(args || {})
    .filter(([key, value]) => key !== 'operation' && value !== null && value !== undefined && value !== '')
    .map(([key, value]) => ({
        key,
        label: ARGUMENT_LABELS[key] || key.replaceAll('_', ' '),
        value: typeof value === 'object' ? JSON.stringify(value) : String(value)
    }));

const countLabel = (count, one, many) => `${count} ${count === 1 ? one : many}`;

const stepTitle = (step, status) => {
    const { text } = TOOL_LABELS[step.name] || UNKNOWN_TOOL;
    if (status === 'running') return `Consultando ${text}…`;
    if (status === 'failed') return `No se pudo consultar ${text}`;
    if (status === 'stopped') return `Consulta detenida: ${text}`;
    return `Se consultó ${text}`;
};

function ActivityStep({ step, active }) {
    const [open, setOpen] = useState(false);
    // Al detener la respuesta no debe quedar nada girando.
    const status = step.status === 'running' && !active ? 'stopped' : step.status;
    const details = describeArguments(step.args);
    const total = Number.isFinite(step.total_count) ? countLabel(step.total_count, 'registro', 'registros') : null;
    const summary = [total, ...details.map(detail => `${detail.label}: ${detail.value}`)].filter(Boolean).join(' · ');
    const icon = status === 'running' ? 'fa-circle-notch fa-spin'
        : status === 'failed' ? 'fa-triangle-exclamation'
        : (TOOL_LABELS[step.name] || UNKNOWN_TOOL).icon;

    return (
        <li className={`activityLogStep ${status}`}>
            <button type="button" className="activityLogRow" aria-expanded={open} disabled={!summary} onClick={() => setOpen(value => !value)}>
                <i className={`fa-solid ${icon}`} aria-hidden="true"/>
                <span className="activityLogText">
                    {stepTitle(step, status)}
                    {summary && <span className="activityLogSummary"> · {summary}</span>}
                </span>
                {summary && <i className={`fa-solid ${open ? 'fa-chevron-down' : 'fa-chevron-right'} activityLogChevron`} aria-hidden="true"/>}
            </button>
            {open && (
                <dl className="activityLogDetails">
                    {total && 
                        <div>
                            <dt>Resultado</dt>
                            <dd>{total}</dd>
                        </div>}
                    {details.map(detail => <div key={detail.key}><dt>{detail.label}</dt><dd>{detail.value}</dd></div>)}
                </dl>
            )}
        </li>
    );
}

const headerTitle = ({ active, writing, steps, tasks, statuses }) => {
    if (active) {
        if (writing) return 'Redactando la respuesta…';
        const current = steps.findLast(step => step.status === 'running');
        if (current) return stepTitle(current, 'running');
        const taskIndex = statuses.indexOf('running');
        if (tasks[taskIndex]) return `Tarea ${taskIndex + 1} de ${tasks.length}: ${tasks[taskIndex].title}`;
        return 'Analizando tu pedido…';
    }
    if (tasks.length) {
        const completed = statuses.filter(status => status === 'completed').length;
        return `${completed} de ${tasks.length} tareas completadas`;
    }
    return countLabel(steps.length, 'consulta realizada', 'consultas realizadas');
};

/**
 * Registro de lo que hace el asistente para responder: tareas y consultas, a
 * medida que ocurren. Se abre mientras trabaja y se pliega al terminar; si el
 * usuario lo abre o cierra, se respeta su elección.
 */
export function ActivityLog({ activity, active = false, writing = false }) {
    const [choice, setChoice] = useState(null);
    const steps = activity?.steps || [];
    const statuses = activity?.statuses || [];
    const tasks = activity?.orchestrated && activity.plan?.complexity === 'compound' ? activity.plan.tasks : [];
    const hasContent = steps.length > 0 || tasks.length > 0;

    // Una respuesta directa no tiene pasos que contar.
    if (!activity || (!hasContent && !(active && !writing))) return null;

    const open = hasContent && (choice ?? (active && !writing));
    const renderSteps = list => list.map(step => <ActivityStep key={step.id} step={step} active={active}/>);
    const looseSteps = steps.filter(step => !tasks[step.taskIndex]);

    return (
        <div className="activityLog">
            <button type="button" className="activityLogHeader" aria-expanded={open} disabled={!hasContent} onClick={() => setChoice(!open)}>
                <i className={`fa-solid ${active && !writing ? 'fa-circle-notch fa-spin' : 'fa-terminal'}`} aria-hidden="true"/>
                <span className="activityLogText" role="status">{headerTitle({ active, writing, steps, tasks, statuses })}</span>
                {hasContent && <i className={`fa-solid ${open ? 'fa-chevron-down' : 'fa-chevron-right'} activityLogChevron`} aria-hidden="true"/>}
            </button>
            {open && (
                <ol className="activityLogList">
                    {activity.agentName && (
                        <li className="activityLogRow activityLogRoute">
                            <i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true"/>
                            <span className="activityLogText">Atendido por {activity.agentName}</span>
                        </li>
                    )}
                    {tasks.map((task, index) => {
                        const status = statuses[index] === 'running' && !active ? 'stopped' : statuses[index] || 'pending';
                        const state = TASK_STATES[status] || TASK_STATES.pending;
                        const own = steps.filter(step => step.taskIndex === index);
                        return (
                            <li key={`${index}-${task.title}`} className={`activityLogTask ${status}`}>
                                <div className="activityLogRow">
                                    <i className={state.icon} role="img" aria-label={state.label} title={state.label}/>
                                    <span className="activityLogText">{task.title}</span>
                                </div>
                                {own.length > 0 && <ol className="activityLogList">{renderSteps(own)}</ol>}
                            </li>
                        );
                    })}
                    {renderSteps(looseSteps)}
                </ol>
            )}
        </div>
    );
}
