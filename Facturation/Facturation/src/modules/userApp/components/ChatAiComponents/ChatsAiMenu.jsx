import { forwardRef, useEffect, useState } from 'react';
import { ChatAiOption } from './ChatAiOption';
import { ChatAiDropdown } from './chatAiDropdown';
import { ChatAiProjects } from './chatAiProjects';
import './ChatsAiMenu.css';

export const ChatsAiMenu = forwardRef(function ChatsAiMenu({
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

    const optionsFor = conversation => [
        ...(showArchived ? [] : [{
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
            text: showArchived ? 'Desarchivar' : 'Archivar',
            icon: <i className={showArchived ? 'fa-solid fa-box-open' : 'fa-solid fa-box-archive'}/>,
            action: () => update(conversation, { status: showArchived ? 'active' : 'archived' })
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

    const renderConversation = conversation => renaming === conversation.id ? (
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
            action={() => onSelectConversation(conversation.id, showArchived)}
            options={onUpdateConversation && onDeleteConversation ? optionsFor(conversation) : []}>
            <i className={conversation.pinned_at ? 'fa-solid fa-thumbtack' : 'fa-regular fa-message'} aria-hidden="true"/>
        </ChatAiOption>
    );

    return(
        <aside
            ref={ref}
            id="chats-ai-menu"
            className="ChatsAiMenu"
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

                <section className="ChatsAiMenuSection" aria-labelledby="chats-ai-settings-title">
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
                </section>
                
                <div className="quickOptions">
                    <ChatAiOption label="Chat nuevo" action={onNewChat}>
                        <i className="fa-solid fa-plus" aria-hidden="true"/>
                    </ChatAiOption>

                    <ChatAiOption label="Solicitar ayuda" action={onNewChat}>
                        <i className="bi bi-question-lg"/>
                    </ChatAiOption>

                    <ChatAiOption label="Reportar problema" action={onNewChat}>
                        <i className="bi bi-flag"/>
                    </ChatAiOption>
                </div>

                <div className="ChatsAiMenuConversationHeader">
                    <h2 id="chats-ai-current-title">{showArchived ? 'Archivadas' : 'Conversaciones'}</h2>
                    <button type="button" className="ChatsAiMenuArchiveToggle" disabled={busy}
                        onClick={() => { setShowArchived(current => !current); setRenaming(null); setActionError(''); }}
                        title={showArchived ? 'Ver conversaciones' : 'Ver archivadas'}
                        aria-label={showArchived ? 'Ver conversaciones' : 'Ver archivadas'} aria-pressed={showArchived}>
                        <i className={showArchived ? 'fa-solid fa-comments' : 'bi bi-archive'} aria-hidden="true"/>
                    </button>
                </div>
                {actionError && <p className="ChatsAiMenuError" role="alert">{actionError}</p>}
                {!showArchived && loadingConversations && <p className="ChatsAiMenuEmpty">Cargando conversaciones…</p>}
                {!showArchived && <ChatAiProjects projects={projects} conversations={conversations}
                    activeProjectId={activeProjectId} loading={loadingProjects} error={projectError}
                    busy={busy || pendingId != null} onSave={onSaveProject} onNewChat={onNewProjectChat}
                    onLoadChats={onLoadProjectChats} revision={conversationRevision}
                    renderConversation={renderConversation}/>}

                {showArchived && (
                <section className="ChatsAiMenuSection" aria-labelledby="chats-ai-current-title">
                    {(showArchived ? loadingArchived : loadingConversations) && <p className="ChatsAiMenuEmpty">Cargando conversaciones…</p>}
                    {!(showArchived ? loadingArchived : loadingConversations) && (showArchived ? archived : conversations).length === 0 && (
                        <p className="ChatsAiMenuEmpty">{showArchived ? 'No tienes conversaciones archivadas.' : 'Aún no tienes conversaciones guardadas.'}</p>
                    )}
                    {archived.map(renderConversation)}
                </section>
                )}

            </div>

            <footer className="ChatsAiMenuFooter">
                <i className="fa-solid fa-circle-check" aria-hidden="true"/>
                <span>{currentAgent?.text || 'Asistente de SGA360'}</span>
            </footer>
        </aside>
    );
});
