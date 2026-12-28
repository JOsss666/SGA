import './planSummary.css';

const TASK_STATES = Object.freeze({
    pending: { icon: 'fa-regular fa-circle', label: 'Pendiente' },
    running: { icon: 'fa-solid fa-circle-notch fa-spin', label: 'En curso' },
    completed: { icon: 'fa-solid fa-check', label: 'Completada' },
    needs_user: { icon: 'fa-solid fa-circle-question', label: 'Falta un dato tuyo' },
    failed: { icon: 'fa-solid fa-triangle-exclamation', label: 'No se completó' },
    skipped: { icon: 'fa-solid fa-forward', label: 'Omitida' },
    stopped: { icon: 'fa-solid fa-stop', label: 'Detenida' }
});

/**
 * Muestra a quién envió el pedido el modo Automático y, si era compuesto, sus
 * pasos. Con ejecución por tareas se marca el estado de cada uno; sin ella son
 * solo una previsión.
 */
export function PlanSummary({ plan, agentName, orchestrated = false, statuses = [], active = false }) {
    if (!plan) return null;
    const tasks = plan.complexity === 'compound' ? plan.tasks : [];

    return (
        <div className="planSummary">
            <span className="planSummaryAgent">
                <i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true"/>
                Automático · {agentName}
            </span>
            {tasks.length > 0 && (
                <>
                    <span className="planSummaryTitle">{orchestrated ? 'Tareas' : 'Pasos previstos'}</span>
                    <ol className="planSummaryTasks" aria-live="polite">
                        {tasks.map((task, index) => {
                            // Al detener la respuesta no debe quedar nada girando.
                            const status = statuses[index] === 'running' && !active
                                ? 'stopped'
                                : statuses[index] || 'pending';
                            const state = TASK_STATES[status] || TASK_STATES.pending;
                            return (
                                <li key={`${index}-${task.title}`} className={`planSummaryTask ${status}`}>
                                    {orchestrated
                                        ? <i className={state.icon} role="img" aria-label={state.label} title={state.label}/>
                                        : <span aria-hidden="true">{index + 1}.</span>}
                                    <span>{task.title}</span>
                                </li>
                            );
                        })}
                    </ol>
                </>
            )}
        </div>
    );
}
