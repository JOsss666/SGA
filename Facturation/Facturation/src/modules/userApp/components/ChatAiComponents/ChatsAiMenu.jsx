import { forwardRef } from 'react';
import { ChatAiOption } from './ChatAiOption';
import { ChatAiDropdown } from './chatAiDropdown';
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
    agents = [],
    tiers = [],
    models = [],
    onNewChat,
    onSelectTier,
    onSelectModel,
    onClose
}, ref){
    const currentAgent = agents.find(agent => agent.value === currentAgentId);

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

                <section className="ChatsAiMenuSection" aria-labelledby="chats-ai-current-title">
                    <h2 id="chats-ai-current-title">Conversaciones</h2>
                    {loadingConversations && <p className="ChatsAiMenuEmpty">Cargando conversaciones…</p>}
                    {!loadingConversations && conversations.length === 0 && <p className="ChatsAiMenuEmpty">Aún no tienes conversaciones guardadas.</p>}
                    {conversations.map(conversation => (
                        <ChatAiOption key={conversation.id}
                            label={conversation.title || 'Chat sin título'}
                            active={String(conversation.id) === String(conversationId)}
                            disabled={busy}
                            action={() => onSelectConversation(conversation.id)}>
                            <i className="fa-regular fa-message" aria-hidden="true"/>
                        </ChatAiOption>
                    ))}
                </section>

            </div>

            <footer className="ChatsAiMenuFooter">
                <i className="fa-solid fa-circle-check" aria-hidden="true"/>
                <span>{currentAgent?.text || 'Asistente de SGA360'}</span>
            </footer>
        </aside>
    );
});
