import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';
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

export const AiAddHandler = forwardRef(function AiAddHandler({groups, query, onSelect, searching = false, searchError = '', fitViewport = false}, ref) {
    const rootRef = useRef(null);
    useImperativeHandle(ref, () => rootRef.current);

    // En el chat vacío la caja está a media pantalla: el menú solo puede medir
    // lo que hay entre ella y el borde superior visible del chat.
    useLayoutEffect(() => {
        const menu = rootRef.current;
        const anchor = menu?.parentElement;
        const boundary = anchor?.parentElement;
        if (!fitViewport || !boundary) return undefined;

        const fitHeight = () => {
            const content = menu.firstElementChild;
            const top = Math.max(0, boundary.getBoundingClientRect().top);
            // Separación entre el menú y la caja (offsetTop ignora la animación).
            const gap = -(anchor.clientTop + menu.offsetTop + menu.offsetHeight);
            const frame = menu.offsetHeight - content.offsetHeight;
            const available = anchor.getBoundingClientRect().top - top - gap - frame - 8;
            menu.style.setProperty('--aiAddHandlerFit', `${Math.max(96, Math.floor(available))}px`);
        };

        fitHeight();
        window.addEventListener('resize', fitHeight);
        window.addEventListener('scroll', fitHeight, true);
        const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fitHeight);
        resizeObserver?.observe(anchor);
        resizeObserver?.observe(boundary);

        return () => {
            window.removeEventListener('resize', fitHeight);
            window.removeEventListener('scroll', fitHeight, true);
            resizeObserver?.disconnect();
            menu.style.removeProperty('--aiAddHandlerFit');
        };
    }, [fitViewport]);

    const filteredGroups = filterAiAddOptionGroups(groups, query);
    const showEmpty = filteredGroups.length === 0 && !searching && !searchError;

    return (
        <div ref={rootRef} className="AiAddHandler" role="dialog" aria-label="Agregar contexto al chat">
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
