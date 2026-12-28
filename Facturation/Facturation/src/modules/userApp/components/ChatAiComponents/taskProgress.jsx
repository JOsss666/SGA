import './taskProgress.css';
import { chatObjectItems, displayChatValue } from './chatComponentValues';

const stepStates = {
    pending: { label: 'Pendiente', icon: 'fa-clock' },
    running: { label: 'En curso', icon: 'fa-spinner' },
    done: { label: 'Completado', icon: 'fa-circle-check' },
    failed: { label: 'Falló', icon: 'fa-circle-exclamation' }
};

export function TaskProgress({ title = 'Progreso de la tarea', steps = [] }) {
    const items = chatObjectItems(steps, 20);
    if (!items.length) return null;
    const completed = items.filter(step => step.status === 'done').length;

    return (
        <section className="taskProgress" aria-label={title}>
            <header className="taskProgressHeader">
                <strong>{title}</strong>
                <span role="status">{completed} de {items.length} completados</span>
            </header>
            <ol className="taskProgressSteps">
                {items.map((step, index) => {
                    const state = Object.hasOwn(stepStates, step.status) ? step.status : 'pending';
                    const info = stepStates[state];
                    return (
                        <li key={step.id ?? index} className={`taskProgressStep taskProgressStep${state[0].toUpperCase() + state.slice(1)}`}>
                            <i className={`fa-solid ${info.icon}`} aria-hidden="true"/>
                            <div>
                                <span>{displayChatValue(step.label)}</span>
                                {step.description && <small>{displayChatValue(step.description)}</small>}
                            </div>
                            <span className="taskProgressState">{info.label}</span>
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}
