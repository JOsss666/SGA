import { useRef, useState } from 'react';
import { chatObjectItems, displayChatValue } from './chatComponentValues';
import './actionApproval.css';

const statuses = {
    approved: 'Acción permitida',
    denied: 'Acción denegada',
    expired: 'Solicitud vencida'
};

const riskClasses = { low: 'actionApprovalRiskLow', medium: 'actionApprovalRiskMedium', high: 'actionApprovalRiskHigh' };

function ApprovalRequest({ request, status, onDecision }) {
    const [decision, setDecision] = useState(null);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');
    const inFlight = useRef(false);
    const resolvedStatus = status !== 'pending' ? status : decision;
    const details = chatObjectItems(request.details, Array.isArray(request.details) ? request.details.length : 0);
    const hasDescription = typeof request.description === 'string' && Boolean(request.description.trim());
    const hasTitle = typeof request.title === 'string' && Boolean(request.title.trim());
    const risk = ['low', 'medium', 'high'].includes(request.risk) ? request.risk : 'unknown';
    const riskLabel = { low: 'Riesgo bajo', medium: 'Riesgo medio', high: 'Riesgo alto', unknown: 'Riesgo sin evaluar' }[risk];

    const respond = async value => {
        if (inFlight.current || resolvedStatus || typeof onDecision !== 'function'
            || (value === 'allow' && (!hasTitle || !hasDescription))) return;
        inFlight.current = true;
        setSending(true);
        setError('');
        try {
            await onDecision({ requestId: request.id, decision: value });
            setDecision(value === 'allow' ? 'approved' : 'denied');
        } catch {
            setError('No se pudo enviar la decisión. Inténtalo de nuevo.');
        } finally {
            inFlight.current = false;
            setSending(false);
        }
    };

    return (
        <section className="actionApproval" aria-label="Aprobación de acción">
            <header className="actionApprovalHeader">
                <span className="actionApprovalIcon" aria-hidden="true"><i className="fa-solid fa-shield-halved"/></span>
                <div className="actionApprovalHeading">
                    <strong>{hasTitle ? request.title : 'Confirmar acción'}</strong>
                    <span className={`actionApprovalRisk ${riskClasses[risk] || riskClasses.medium}`}>{riskLabel}</span>
                </div>
            </header>
            {hasDescription && <p className="actionApprovalDescription">{request.description}</p>}
            {details.length > 0 && (
                <dl className="actionApprovalDetails" tabIndex={details.length > 6 ? 0 : undefined} aria-label="Detalles de la acción">
                    {details.map((detail, index) => (
                        <div key={index}>
                            <dt>{displayChatValue(detail.label)}</dt>
                            <dd>{displayChatValue(detail.value)}</dd>
                        </div>
                    ))}
                </dl>
            )}
            {resolvedStatus ? (
                <p className="actionApprovalStatus" role="status">{Object.hasOwn(statuses, resolvedStatus) ? statuses[resolvedStatus] : 'Solicitud cerrada'}</p>
            ) : (
                <div className="actionApprovalActions">
                    <button type="button" className="actionApprovalDeny" disabled={sending || typeof onDecision !== 'function'} onClick={() => respond('deny')}>
                        <i className="fa-solid fa-xmark" aria-hidden="true"/> Denegar
                    </button>
                    <button type="button" className="actionApprovalAllow" disabled={sending || typeof onDecision !== 'function' || !hasTitle || !hasDescription} onClick={() => respond('allow')}>
                        <i className="fa-solid fa-check" aria-hidden="true"/> Permitir
                    </button>
                </div>
            )}
            {!resolvedStatus && (!hasTitle || !hasDescription || typeof onDecision !== 'function') && (
                <p className="actionApprovalStatus">La aprobación aún no está disponible.</p>
            )}
            {sending && <p className="actionApprovalStatus" role="status">Enviando decisión…</p>}
            {error && <p className="actionApprovalError" role="alert">{error}</p>}
        </section>
    );
}

// Solo debe montarse con una solicitud emitida por el servidor y un callback
// que comunique la decisión. El servidor conserva la autorización y la ejecución.
export function ActionApproval({ request, status = 'pending', onDecision }) {
    if (!request?.id) return null;
    return <ApprovalRequest key={request.id} request={request} status={status} onDecision={onDecision}/>;
}
