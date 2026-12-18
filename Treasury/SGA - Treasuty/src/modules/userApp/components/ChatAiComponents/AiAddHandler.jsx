import { forwardRef } from 'react';
import './AiAddHandler.css';

const normalizeSearchText = value => value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es');

const filterAiAddOptionGroups = (groups, query) => {
    const normalizedQuery = normalizeSearchText(query.trim());

    return groups
        // Los grupos remotos (búsqueda en el backend) ya vienen filtrados.
        .map(group => group.remote ? group : ({
            ...group,
            options:group.options.filter(option => (
                normalizeSearchText(`${option.title} ${option.description}`)
                    .includes(normalizedQuery)
            ))
        }))
        .filter(group => group.options.length > 0);
};

// Filas de carga con anchos distintos para que se lean como resultados reales.
const SKELETON_ROWS = [
    { key: 'a', title: '22%', description: '46%' },
    { key: 'b', title: '30%', description: '34%' },
    { key: 'c', title: '18%', description: '40%' }
];

export const AiAddHandler = forwardRef(function AiAddHandler({groups, query, onSelect, searching = false, searchError = ''}, ref) {
    const filteredGroups = filterAiAddOptionGroups(groups, query);
    const showEmpty = filteredGroups.length === 0 && !searching && !searchError;

    return (
        <div ref={ref} className="AiAddHandler" role="dialog" aria-label="Agregar contexto al chat">
            <div className="aiAddHandlerContent">
                {filteredGroups.map(group => (
                    <section className="aiAddHandlerGroup" key={group.title}>
                        <h3>{group.title}</h3>
                        {group.options.map(option => (
                            <button
                                type="button"
                                className="aiAddHandlerOption"
                                key={option.key || option.title}
                                disabled={!option.action}
                                onClick={() => onSelect(option)}
                            >
                                <i className={`fa-solid ${option.icon}`} aria-hidden="true"/>
                                <span className="aiAddHandlerCopy" title={option.description || undefined}>
                                    <strong>{option.title}</strong>
                                    {option.description && <small>{option.description}</small>}
                                </span>
                                {!option.action && <em className="aiAddHandlerSoon">Próximamente</em>}
                            </button>
                        ))}
                    </section>
                ))}
                {searching && (
                    <section className="aiAddHandlerGroup aiAddHandlerLoading" role="status" aria-live="polite">
                        <h3>Buscando “{query}” en documentos, procesos y terceros…</h3>
                        {SKELETON_ROWS.map(row => (
                            <div className="aiAddHandlerSkeletonRow" key={row.key} aria-hidden="true">
                                <span className="aiAddHandlerSkeleton aiAddHandlerSkeletonIcon"/>
                                <span className="aiAddHandlerSkeleton" style={{ width: row.title }}/>
                                <span className="aiAddHandlerSkeleton aiAddHandlerSkeletonText" style={{ width: row.description }}/>
                            </div>
                        ))}
                    </section>
                )}
                {searchError && !searching && (
                    <div className="aiAddHandlerEmpty" role="status">
                        <i className="fa-solid fa-circle-exclamation" aria-hidden="true"/>
                        <span>{searchError}</span>
                    </div>
                )}
                {showEmpty && (
                    <div className="aiAddHandlerEmpty" role="status">
                        <i className="fa-solid fa-magnifying-glass" aria-hidden="true"/>
                        <span>No encontramos opciones para “{query}”.</span>
                    </div>
                )}
            </div>
        </div>
    );
});

AiAddHandler.filterGroups = filterAiAddOptionGroups;
