import { forwardRef } from 'react';
import { ChatAiOption } from './ChatAiOption';
import { ChatAiDropdown } from './chatAiDropdown';
import './ChatsAiMenu.css';

export const ChatsAiMenu = forwardRef(function ChatsAiMenu({
    currentAgentId,
    currentTier,
    currentChatTitle,
    agents = [],
    tiers = [],
    onNewChat,
    onSelectAgent,
    onSelectTier,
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
                <button
                    type="button"
                    className="ChatsAiMenuClose"
                    aria-label="Cerrar menú de chats"
                    onClick={onClose}
                >
                    <i className="fa-solid fa-xmark" aria-hidden="true"/>
                </button>
            </header>

            <div className="ChatsAiMenuContent">

                <section className="ChatsAiMenuSection" aria-labelledby="chats-ai-settings-title">
                    <ChatAiDropdown
                        label="Asistente"
                        value={currentAgentId}
                        options={agents}
                        onChange={onSelectAgent}
                    />
                    <ChatAiDropdown
                        label="Modo"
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
                    <h2 id="chats-ai-current-title">Conversación actual</h2>
                    <ChatAiOption
                        label={currentChatTitle || 'Chat nuevo'}
                        active
                        action={onClose}
                    >
                        <i className="fa-regular fa-message" aria-hidden="true"/>
                    </ChatAiOption>
                    {!currentChatTitle && (
                        <p className="ChatsAiMenuEmpty">Tus conversaciones anteriores aún no se guardan.</p>
                    )}
                </section>

            </div>

            <footer className="ChatsAiMenuFooter">
                <i className="fa-solid fa-circle-check" aria-hidden="true"/>
                <span>{currentAgent?.text || 'Asistente de SGA360'}</span>
            </footer>
        </aside>
    );
});
