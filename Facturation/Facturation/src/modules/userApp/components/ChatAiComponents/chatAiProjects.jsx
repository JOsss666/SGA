import { useEffect, useRef, useState } from 'react';
import './chatAiProjects.css';

const emptyProject = { title: '', objective: '', context: '', instructions: '' };

function ProjectChats({ projectId, initialChats, refreshKey, revision, onLoad, renderConversation, busy }) {
    const [rows, setRows] = useState(null);
    const [offset, setOffset] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(false);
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
        if (!onLoad) return () => controller.abort();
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
        {chats.length ? chats.map(renderConversation) : !loading && <p>Aún no hay chats.</p>}
        {loading && <p role="status">Cargando chats…</p>}
        {error && <p role="alert" className="chatAiProjectError">{error}</p>}
        {hasMore && <button type="button" className="chatAiProjectMore" disabled={loading || busy} onClick={loadMore}>Mostrar más</button>}
    </>;
}

function ProjectEditor({ project, onSave, onCancel }) {
    const [form, setForm] = useState(() => ({ ...emptyProject, ...project }));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const change = event => setForm(current => ({ ...current, [event.target.name]: event.target.value }));
    const submit = async event => {
        event.preventDefault();
        setSaving(true);
        setError('');
        try {
            await onSave(project?.id, {
                title: form.title, objective: form.objective, context: form.context, instructions: form.instructions
            });
            onCancel();
        } catch (error) {
            setError(error.message || 'No se pudo guardar el proyecto.');
        } finally {
            setSaving(false);
        }
    };
    return (
        <form className="chatAiProjectEditor" onSubmit={submit} aria-label={project ? 'Editar proyecto' : 'Crear proyecto'}>
            <h3>{project ? 'Editar proyecto' : 'Nuevo proyecto'}</h3>
            <label>Nombre
                <input name="title" value={form.title} onChange={change} maxLength={200} required autoFocus disabled={saving}
                    placeholder="Nombre del proyecto"/>
            </label>
            <label>Objetivo
                <textarea name="objective" value={form.objective} onChange={change} maxLength={2000} disabled={saving}
                    placeholder="Qué se quiere lograr"/>
            </label>
            <label>Contexto
                <textarea name="context" value={form.context} onChange={change} maxLength={12000} disabled={saving}
                    placeholder="Antecedentes, alcance y trabajo relacionado"/>
            </label>
            <label>Indicaciones
                <textarea name="instructions" value={form.instructions} onChange={change} maxLength={4000} disabled={saving}
                    placeholder="Preferencias o criterios para las respuestas"/>
            </label>
            <p>El asistente usará esta información en los chats del proyecto.</p>
            {error && <p role="alert" className="chatAiProjectError">{error}</p>}
            <div className="chatAiProjectEditorActions">
                <button type="button" onClick={onCancel} disabled={saving}>Cancelar</button>
                <button type="submit" disabled={saving || !form.title.trim()}>{saving ? 'Guardando…' : 'Guardar'}</button>
            </div>
        </form>
    );
}

export function ChatAiProjects({
    projects, conversations, activeProjectId, loading, error, busy, onSave, onNewChat, renderConversation, onLoadChats, revision
}) {
    const [expanded, setExpanded] = useState(() => new Set(activeProjectId == null ? [] : [String(activeProjectId)]));
    const [editing, setEditing] = useState(null);
    useEffect(() => {
        if (activeProjectId != null) setExpanded(current => new Set([...current, String(activeProjectId)]));
    }, [activeProjectId]);
    const toggle = id => setExpanded(current => {
        const next = new Set(current);
        if (next.has(String(id))) next.delete(String(id));
        else next.add(String(id));
        return next;
    });
    const save = async (id, data) => {
        const project = await onSave(id, data);
        setExpanded(current => new Set([...current, String(project.id)]));
    };
    const knownIds = new Set(projects.map(project => String(project.id)));
    const ungrouped = conversations.filter(chat => chat.project_id == null || !knownIds.has(String(chat.project_id)));
    return (
        <section className="chatAiProjects" aria-label="Proyectos y conversaciones">
            <header className="chatAiProjectsHeader">
                <h2>Proyectos</h2>
                <button type="button" title="Crear proyecto" aria-label="Crear proyecto" disabled={busy || loading}
                    onClick={() => setEditing({})}><i className="fa-solid fa-plus" aria-hidden="true"/></button>
            </header>
            {error && <p className="chatAiProjectError" role="alert">{error}</p>}
            {editing && <ProjectEditor key={editing.id ?? 'new'} project={editing.id ? editing : null}
                onSave={save} onCancel={() => setEditing(null)}/>}
            {loading && <p role="status">Cargando proyectos…</p>}
            {projects.map(project => {
                const open = expanded.has(String(project.id));
                const chats = conversations.filter(chat => String(chat.project_id) === String(project.id));
                return (
                    <div className="chatAiProject" key={project.id}>
                        <div className="chatAiProjectHeader">
                            <button type="button" className="chatAiProjectToggle" aria-expanded={open} onClick={() => toggle(project.id)}
                                title={project.title}>
                                <i className={open ? 'fa-regular fa-folder-open' : 'fa-regular fa-folder'} aria-hidden="true"/>
                                <span>{project.title}</span>
                                <i className={open ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-right'} aria-hidden="true"/>
                            </button>
                            <button type="button" title={`Nuevo chat en ${project.title}`} aria-label={`Nuevo chat en ${project.title}`}
                                disabled={busy} onClick={() => onNewChat(project.id)}><i className="fa-solid fa-plus" aria-hidden="true"/></button>
                            <button type="button" title="Editar proyecto" aria-label={`Editar proyecto ${project.title}`}
                                disabled={busy} onClick={() => setEditing(project)}><i className="fa-regular fa-pen-to-square" aria-hidden="true"/></button>
                        </div>
                        {open && <div className="chatAiProjectChats">
                            <ProjectChats projectId={project.id} initialChats={chats} refreshKey={conversations}
                                revision={revision} onLoad={onLoadChats} renderConversation={renderConversation} busy={busy}/>
                        </div>}
                    </div>
                );
            })}
            <div className="chatAiProjectChats chatAiUngroupedChats">
                <h2>Chats sin proyecto</h2>
                {error ? ungrouped.map(renderConversation) : <ProjectChats projectId={null} initialChats={ungrouped}
                    refreshKey={conversations} revision={revision} onLoad={onLoadChats} renderConversation={renderConversation} busy={busy}/>}
            </div>
        </section>
    );
}
