import './noticeCard.css';

const noticeTypes = {
    info: { icon: 'fa-circle-info', label: 'Información' },
    success: { icon: 'fa-circle-check', label: 'Correcto' },
    warning: { icon: 'fa-triangle-exclamation', label: 'Advertencia' },
    error: { icon: 'fa-circle-exclamation', label: 'Error' }
};

export function NoticeCard({ type = 'info', title, description }) {
    const kind = Object.hasOwn(noticeTypes, type) ? type : 'info';
    const info = noticeTypes[kind];
    if (!title && !description) return null;

    return (
        <aside className={`noticeCard noticeCard${kind[0].toUpperCase() + kind.slice(1)}`} aria-label={info.label}>
            <i className={`fa-solid ${info.icon}`} aria-hidden="true"/>
            <div>
                <strong>{title || info.label}</strong>
                {description && <p>{description}</p>}
            </div>
        </aside>
    );
}
