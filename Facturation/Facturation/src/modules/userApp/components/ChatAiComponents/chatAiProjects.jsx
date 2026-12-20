import { useEffect, useRef, useState } from 'react';
import { ChatAiOption } from './ChatAiOption';
import { ChatAiOptionSkeleton } from './chatAiOptionSkeleton';
import './chatAiProjects.css';

function ProjectChats({ projectId, initialChats, refreshKey, revision, onLoad, renderConversation, busy }) {
    const [rows, setRows] = useState(null);
    const [offset, setOffset] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(Boolean(onLoad));
    const [error, setError] = useState('');
    const request = useRef(null);
    const matches = chat => projectId == null ? chat.project_id == null : String(chat.project_id) === String(projectId);
    useEffect(() => {
        const controller = new AbortController();
        request.current = controller;
        setRows(null);
        setOffset(0);
        setHasMore(false);
        setError('');
        if (!onLoad) {
            setLoading(false);
            return () => controller.abort();
        }
        setLoading(true);
        onLoad(projectId, 0, controller.signal).then(result => {
            if (controller.signal.aborted) return;
            const page = Array.isArray(result) ? result : [];
            setRows(page.filter(matches));
            setOffset(page.length);
            setHasMore(page.length === 100);
        }).catch(problem => {
            if (!controller.signal.aborted) setError(problem.message || 'No se pudieron cargar los chats.');
        }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
        // La pertenencia y el estado de los chats cambian al actualizar la lista.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [projectId, refreshKey, revision, onLoad]);

    const loadMore = async () => {
        const controller = request.current;
        if (!controller || loading) return;
        setLoading(true);
        setError('');
        try {
            const result = await onLoad(projectId, offset, controller.signal);
            if (controller.signal.aborted) return;
            const page = Array.isArray(result) ? result : [];
            setRows(current => [...new Map([...(current || []), ...page.filter(matches)].map(chat => [String(chat.id), chat])).values()]);
            setOffset(current => current + page.length);
            setHasMore(page.length === 100);
        } catch (problem) {
            if (!controller.signal.aborted) setError(problem.message || 'No se pudieron cargar más chats.');
        } finally {
            if (!controller.signal.aborted) setLoading(false);
        }
    };
    const chats = rows ?? initialChats;
    return <>
        {chats.length ? chats.map(renderConversation) : !loading && !error && <p>Aún no hay chats.</p>}
        {loading && <ChatAiOptionSkeleton label="Cargando chats" count={chats.length ? 2 : 3}/>}
        {error && <p role="alert" className="chatAiProjectError">{error}</p>}
        {hasMore && <button type="button" className="chatAiProjectMore" disabled={loading || busy} onClick={loadMore}>Mostrar más</button>}
    </>;
}

export function ChatAiProjects({
    projects, conversations, activeProjectId, loading, error, busy, onNewChat, renderConversation,
    onLoadChats, revision, onEdit, savedProjectId
}) {
    const [expanded, setExpanded] = useState(() => new Set(activeProjectId == null ? [] : [String(activeProjectId)]));
    useEffect(() => {
        if (activeProjectId != null) setExpanded(current => new Set([...current, String(activeProjectId)]));
    }, [activeProjectId]);
    useEffect(() => {
        if (savedProjectId != null) setExpanded(current => new Set([...current, String(savedProjectId)]));
    }, [savedProjectId]);
    const toggle = id => setExpanded(current => {
        const next = new Set(current);
        if (next.has(String(id))) next.delete(String(id));
        else next.add(String(id));
        return next;
    });
    return (
        <div className="chatAiProjects">
            {error && <p className="chatAiProjectError" role="alert">{error}</p>}
            {loading && <ChatAiOptionSkeleton label="Cargando proyectos"/>}
            {!loading && !error && projects.length === 0 && <p className='emptyMessage'>
                <i className="fa-solid fa-ghost" aria-hidden="true" />
                Aún no tienes proyectos.
            </p>}
            {projects.map(project => {
                const open = expanded.has(String(project.id));
                const chats = conversations.filter(chat => String(chat.project_id) === String(project.id));
                return (
                    <div className="chatAiProject" key={project.id}>
                        <ChatAiOption label={project.title} expanded={open} action={() => toggle(project.id)}
                            options={[
                                {
                                    text: 'Nuevo chat', icon: <i className="fa-solid fa-plus" aria-hidden="true"/>,
                                    disabled: busy, action: () => onNewChat(project.id)
                                },
                                {
                                    text: 'Editar proyecto', icon: <i className="bi bi-pen" aria-hidden="true"/>,
                                    disabled: busy, action: () => onEdit(project)
                                }
                            ]}>
                            <i className={!open ? 'bi bi-folder' : 'bi bi-folder2-open'} aria-hidden="true"/>
                        </ChatAiOption>
                        {open && <div className="chatAiProjectChats">
                            <ProjectChats projectId={project.id} initialChats={chats} refreshKey={conversations}
                                revision={revision} onLoad={onLoadChats} renderConversation={renderConversation} busy={busy}/>
                        </div>}
                    </div>
                );
            })}
        </div>
    );
}

export function ChatAiUnassignedChats({ projects, conversations, error, busy, onLoadChats, revision, renderConversation }) {
    const knownIds = new Set(projects.map(project => String(project.id)));
    const ungrouped = conversations.filter(chat => chat.project_id == null || !knownIds.has(String(chat.project_id)));
    return (
        <div className="chatAiConversationList">
            {error ? (
                ungrouped.length ? ungrouped.map(renderConversation) : <p>Aún no hay chats.</p>
            ) : (
                <ProjectChats projectId={null} initialChats={ungrouped} refreshKey={conversations} revision={revision}
                    onLoad={onLoadChats} renderConversation={renderConversation} busy={busy}/>
            )}
        </div>
    );
}
