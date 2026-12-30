import { forwardRef, useEffect, useId, useState } from 'react';
import { ChatAiOption } from './ChatAiOption';
import { ChatAiDropdown } from './chatAiDropdown';
import { ChatAiProjects, ChatAiUnassignedChats } from './chatAiProjects';
import { ChatAiOptionSkeleton } from './chatAiOptionSkeleton';
import { useAlert } from '../../../../context/context';
import { AI_PROJECT_FORM_ALERT, FormNewAiProyect } from '../../containers/forms/formNewAiProyect';
import './ChatsAiMenu.css';

function ChatMenuSection({ title, open, onToggle, onCreate, createLabel, createDisabled, actions, children }) {
    const contentId = useId();
    return (
        <section className="ChatMenuSection">
            <header className="ChatMenuSectionHeader">
                <h2>
                    <button type="button" className="ChatMenuSectionToggle" aria-expanded={open}
                        aria-controls={contentId} onClick={onToggle}>
                        <span>{title}</span>
                        <i className={open ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-right'} aria-hidden="true"/>
                    </button>
                </h2>
                <div className="ChatMenuSectionActions">
                    {actions}
                    {onCreate && <button type="button" title={createLabel} aria-label={createLabel} disabled={createDisabled}
                        onClick={() => { if (!open) onToggle(); onCreate(); }}>
                        <i className="fa-solid fa-plus" aria-hidden="true"/>
                    </button>}
                </div>
            </header>
            <div id={contentId} className="ChatMenuSectionContent" hidden={!open}>{children}</div>
        </section>
    );
}

export const ChatsAiMenu = forwardRef(function ChatsAiMenu({
    visible = true,
    currentAgentId,
    currentTier,
    currentModelId = '',
    conversations = [],
    conversationId,
    loadingConversations,
    busy,
    onSelectConversation,
    onUpdateConversation,
    onDeleteConversation,
    onLoadArchived,
    projects = [],
    activeProjectId,
    loadingProjects,
    projectError,
    onSaveProject,
    onMoveConversation,
    onNewProjectChat,
    onLoadProjectChats,
    conversationRevision = 0,
    agents = [],
    tiers = [],
    models = [],
    onNewChat,
    onSelectTier,
    onSelectModel,
    onClose
}, ref){
    const currentAgent = agents.find(agent => agent.value === currentAgentId);
    const [showArchived, setShowArchived] = useState(false);
    const [archived, setArchived] = useState([]);
    const [loadingArchived, setLoadingArchived] = useState(false);
    const [pendingId, setPendingId] = useState(null);
    const [actionError, setActionError] = useState('');
    const [renaming, setRenaming] = useState(null);
    const [renameTitle, setRenameTitle] = useState('');
    const [projectsOpen, setProjectsOpen] = useState(true);
    const [conversationsOpen, setConversationsOpen] = useState(true);
    const { popInAlert } = useAlert();

    const [savedProjectId, setSavedProjectId] = useState(null);
    const saveProject = async (projectId, data) => {
        const saved = await onSaveProject(projectId, data);
        setSavedProjectId(saved.id);
        return saved;
    };
    const openProjectForm = project => popInAlert(
        <FormNewAiProyect project={project} onSave={saveProject}/>,
        { id: AI_PROJECT_FORM_ALERT, closeLabel: 'Cerrar formulario del proyecto' }
    );
    const createProject = () => {
        setProjectsOpen(true);
        openProjectForm(null);
    };

    useEffect(() => {
        if (!showArchived || !onLoadArchived) return undefined;
        const controller = new AbortController();
        setLoadingArchived(true);
        onLoadArchived(controller.signal).then(rows => {
            if (!controller.signal.aborted) setArchived(Array.isArray(rows) ? rows : []);
        }).catch(error => {
            if (!controller.signal.aborted) setActionError(error.message || 'No se pudieron cargar las conversaciones archivadas.');
        }).finally(() => {
            if (!controller.signal.aborted) setLoadingArchived(false);
        });
        return () => controller.abort();
    }, [showArchived, onLoadArchived, conversationRevision]);

    const update = async (conversation, changes) => {
        setPendingId(conversation.id);
        setActionError('');
        try {
            await onUpdateConversation(conversation, changes);
            return true;
        } catch (error) {
            setActionError(error.message || 'No se pudo actualizar la conversación.');
            return false;
        } finally {
            setPendingId(null);
        }
    };

    const move = async (conversation, projectId) => {
        setPendingId(conversation.id);
        setActionError('');
        try {
            await onMoveConversation(conversation, projectId);
            return true;
        } catch (error) {
            setActionError(error.message || 'No se pudo mover la conversación.');
            return false;
        } finally {
            setPendingId(null);
        }
    };

    const optionsFor = (conversation, archivedView) => [
        ...(archivedView ? [] : [{
            text: conversation.pinned_at ? 'Desfijar' : 'Fijar',
            icon: <i className="bi bi-pin"/>,
            action: () => update(conversation, { pinned: !conversation.pinned_at })
        }]),
        {
            text: 'Cambiar nombre', icon: <i className="bi bi-pen"/>,
            action: () => {
                setRenaming(conversation.id);
                setRenameTitle(conversation.title || '');
                setActionError('');
            }
        },
        ...(onMoveConversation ? [{
            text: 'Mover a proyecto', icon: <i className="fa-regular fa-folder"/>,
            options: [
                { text: 'Sin proyecto', disabled: conversation.project_id == null, action: () => move(conversation, null) },
                ...projects.map(project => ({
                    text: project.title, disabled: String(conversation.project_id) === String(project.id),
                    action: () => move(conversation, project.id)
                }))
            ]
        }] : []),
        {
            text: archivedView ? 'Desarchivar' : 'Archivar',
            icon: <i className={archivedView ? 'fa-solid fa-box-open' : 'fa-solid fa-box-archive'}/>,
            action: () => update(conversation, { status: archivedView ? 'active' : 'archived' })
        },
        { separator: true },
        {
            text: 'Eliminar', icon: <i className="fa-regular fa-trash-can deleteMenu"/>, danger: true,
            action: () => onDeleteConversation(conversation)
        }
    ];

    const saveTitle = async (event, conversation) => {
        event.preventDefault();
        const title = renameTitle.trim();
        if (!title) return;
        if (await update(conversation, { title })) setRenaming(null);
    };

    const renderConversation = (conversation, archivedView = false) => renaming === conversation.id ? (
        <form key={conversation.id} className="ChatsAiMenuRename" onSubmit={event => saveTitle(event, conversation)}>
            <input aria-label="Nombre de la conversación" value={renameTitle} maxLength={200} autoFocus
                onChange={event => setRenameTitle(event.target.value)}
                onKeyDown={event => { if (event.key === 'Escape') setRenaming(null); }}/>
            <button type="submit" disabled={!renameTitle.trim() || pendingId != null} title="Guardar nombre" aria-label="Guardar nombre">
                <i className="fa-solid fa-check" aria-hidden="true"/>
            </button>
            <button type="button" disabled={pendingId != null} title="Cancelar" aria-label="Cancelar cambio de nombre" onClick={() => setRenaming(null)}>
                <i className="fa-solid fa-xmark" aria-hidden="true"/>
            </button>
        </form>
    ) : (
        <ChatAiOption key={conversation.id}
            label={conversation.title || 'Chat sin título'}
            active={String(conversation.id) === String(conversationId)}
            disabled={busy || pendingId != null}
            action={() => onSelectConversation(conversation.id, archivedView)}
            options={onUpdateConversation && onDeleteConversation ? optionsFor(conversation, archivedView) : []}>
            <i className={conversation.pinned_at ? 'fa-solid fa-thumbtack' : 'bi bi-chat-right-text'} aria-hidden="true"/>
        </ChatAiOption>
    );

    return(
        <aside
            ref={ref}
            id="chats-ai-menu"
            className="ChatsAiMenu"
            hidden={!visible}
            aria-label="Menú de chats del asistente"
        >
            <header className="ChatsAiMenuHeader">
                <div className="ChatsAiMenuBrand">
                    <strong>SGA 360 | Copilot </strong>
                </div>
                <div className="headeroptions">
                    <button
                        type="button"
                        className="buttonHeader ChatsAiMenuClose"
                        aria-label="Buscar en los chats"
                        title='Buscar en los chats'
                        onClick={onClose}
                    >
                        <i className="bi bi-search"/>
                    </button>
                    <button
                        type="button"
                        className="buttonHeader ChatsAiMenuClose"
                        aria-label="Cerrar menú de chats"
                        title='Cerrar menú de chats'
                        onClick={onClose}
                    >
                        <i className="fa-solid fa-xmark" aria-hidden="true"/>
                    </button>
                </div>
            </header>

            <div className="ChatsAiMenuContent">

                <div className="ChatsAiMenuSettings">
                    <ChatAiDropdown
                        label="Modelo de IA"
                        value={currentModelId}
                        options={models}
                        onChange={onSelectModel}
                    />
                    <ChatAiDropdown
                        label="Modo de uso"
                        value={currentTier}
                        options={tiers}
                        onChange={onSelectTier}
                    />
                </div>
                
                <div className="quickOptions">
                    <ChatAiOption label="Nuevo chat" action={onNewChat}>
                        <i className="fa-solid fa-plus" aria-hidden="true"/>
                    </ChatAiOption>

                    <ChatAiOption label="Nuevo proyecto" action={createProject} disabled={busy || loadingProjects}>
                        <i className="bi bi-folder-plus" aria-hidden="true"/>
                    </ChatAiOption>

                </div>

                {actionError && <p className="ChatsAiMenuError" role="alert">{actionError}</p>}
                <ChatMenuSection title="Proyectos" open={projectsOpen} onToggle={() => setProjectsOpen(current => !current)}
                    onCreate={createProject} createLabel="Crear proyecto" createDisabled={busy || loadingProjects}>
                    <ChatAiProjects projects={projects} conversations={conversations}
                        activeProjectId={activeProjectId} loading={loadingProjects} error={projectError}
                        busy={busy || pendingId != null} onNewChat={onNewProjectChat}
                        onEdit={openProjectForm} savedProjectId={savedProjectId}
                        onLoadChats={onLoadProjectChats} revision={conversationRevision}
                        renderConversation={conversation => renderConversation(conversation)}/>
                </ChatMenuSection>

                <ChatMenuSection title="Conversaciones" open={conversationsOpen}
                    onToggle={() => setConversationsOpen(current => !current)}
                    onCreate={onNewProjectChat ? () => onNewProjectChat(null) : undefined}
                    createLabel="Crear conversación sin proyecto" createDisabled={busy || pendingId != null}
                    actions={<button type="button" className="ChatsAiMenuArchiveToggle" disabled={busy}
                        onClick={() => {
                            setShowArchived(current => !current);
                            setConversationsOpen(true);
                            setRenaming(null);
                            setActionError('');
                        }}
                        title={showArchived ? 'Ver conversaciones' : 'Ver archivadas'}
                        aria-label={showArchived ? 'Ver conversaciones' : 'Ver archivadas'} aria-pressed={showArchived}>
                        <i className={showArchived ? 'fa-solid fa-comments' : 'bi bi-archive'} aria-hidden="true"/>
                    </button>}>
                    {showArchived ? (
                        <div className="chatAiConversationList">
                            {loadingArchived && <ChatAiOptionSkeleton label="Cargando conversaciones archivadas"/>}
                            {!loadingArchived && archived.length === 0 && <p className="ChatsAiMenuEmpty">No tienes conversaciones archivadas.</p>}
                            {archived.map(conversation => renderConversation(conversation, true))}
                        </div>
                    ) : loadingConversations ? <ChatAiOptionSkeleton label="Cargando conversaciones"/> : (
                        <ChatAiUnassignedChats projects={projects} conversations={conversations} error={projectError}
                            busy={busy || pendingId != null} onLoadChats={onLoadProjectChats} revision={conversationRevision}
                            renderConversation={conversation => renderConversation(conversation)}/>
                    )}
                </ChatMenuSection>

            </div>

            <footer className="ChatsAiMenuFooter">
                <i className="fa-solid fa-circle-check" aria-hidden="true"/>
                <span>{currentAgent?.text || 'Asistente de SGA360'}</span>
            </footer>
        </aside>
    );
});
