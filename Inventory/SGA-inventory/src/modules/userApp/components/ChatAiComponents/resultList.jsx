import './resultList.css';
import { chatObjectItems, displayChatValue } from './chatComponentValues';

export function ResultList({ title = 'Resultados', items = [], onSelect }) {
    const results = chatObjectItems(items, 30);
    return (
        <section className="resultList" aria-label={title}>
            <strong>{title}</strong>
            {typeof onSelect === 'function' && results.length > 0 && (
                <p className="resultListHint">Selecciona una opción para preparar una consulta.</p>
            )}
            {results.length ? (
                <ul className="resultListItems">
                    {results.map((item, index) => {
                        const content = (
                            <>
                                <span className="resultListText">
                                    <span>{displayChatValue(item.label)}</span>
                                    {item.description && <small>{displayChatValue(item.description)}</small>}
                                </span>
                                {item.badge && <span className="resultListBadge">{displayChatValue(item.badge)}</span>}
                            </>
                        );
                        const selectable = typeof onSelect === 'function' && Boolean(item.label);
                        return (
                            <li key={item.id ?? index}>
                                {selectable ? (
                                    <button type="button" onClick={() => onSelect(item)}>{content}<i className="fa-solid fa-chevron-right" aria-hidden="true"/></button>
                                ) : <div className="resultListRow">{content}</div>}
                            </li>
                        );
                    })}
                </ul>
            ) : <p className="resultListEmpty">No hay resultados para mostrar.</p>}
        </section>
    );
}
