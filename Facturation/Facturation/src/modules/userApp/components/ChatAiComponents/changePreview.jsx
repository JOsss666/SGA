import { chatObjectItems, displayChatValue } from './chatComponentValues';
import './changePreview.css';

export function ChangePreview({ title = 'Vista previa de cambios', changes = [] }) {
    const items = chatObjectItems(changes, 30);
    if (!items.length) return null;

    return (
        <section className="changePreview" aria-label={title}>
            <strong>{title}</strong>
            <ul className="changePreviewList">
                {items.map((change, index) => (
                    <li key={index}>
                        <span className="changePreviewLabel">{displayChatValue(change.label)}</span>
                        <div className="changePreviewValues">
                            <span className="changePreviewBefore">
                                <small>Antes</small>
                                {displayChatValue(change.before)}
                            </span>
                            <i className="fa-solid fa-arrow-right" aria-hidden="true"/>
                            <span className="changePreviewAfter">
                                <small>Después</small>
                                {displayChatValue(change.after)}
                            </span>
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
}
