import { useEffect, useState } from 'react';
import { useAiAssistant, useAppInfo } from '../../../context/context';
import { ChatComposer } from '../components/ChatAiComponents/ChatComposer';
import { usePointerTrail } from '../hooks/usePointerTrail';
import './HomeProcess.css';

const suggestions = [
    '¿Cuántas facturas de venta he hecho?',
    '¿Qué procesos vencen hoy?',
    'Muéstrame un resumen de mis ventas.',
    '¿Qué tareas tengo pendientes?'
];

export function HomeProcess() {
    const { userInfo } = useAppInfo();
    const { setHomeComposerRequest, setHomePreferencesTarget, setVisibleChatAi } = useAiAssistant();
    const [prompt, setPrompt] = useState('');
    const [placeholder, setPlaceholder] = useState('');
    const firstName = typeof userInfo?.user_name === 'string'
        ? userInfo.user_name.trim().split(/\s+/)[0]
        : '';
    const canvasRef = usePointerTrail();

    useEffect(() => {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        let timer;
        let suggestionIndex = 0;
        let length = 0;
        let deleting = false;

        const animate = () => {
            if (reducedMotion.matches) {
                setPlaceholder(suggestions[0]);
                return;
            }
            const suggestion = suggestions[suggestionIndex];
            length += deleting ? -1 : 1;
            setPlaceholder(suggestion.slice(0, length));
            let delay = deleting ? 30 : 55;
            if (length === suggestion.length && !deleting) {
                deleting = true;
                delay = 2200;
            } else if (length === 0 && deleting) {
                deleting = false;
                suggestionIndex = (suggestionIndex + 1) % suggestions.length;
                delay = 400;
            }
            timer = window.setTimeout(animate, delay);
        };
        const restart = () => {
            window.clearTimeout(timer);
            length = 0;
            deleting = false;
            animate();
        };
        animate();
        reducedMotion.addEventListener('change', restart);
        return () => {
            window.clearTimeout(timer);
            reducedMotion.removeEventListener('change', restart);
        };
    }, []);

    const openChat = ({ submit = false, attachments = false } = {}) => {
        if (submit && !prompt.trim()) return;
        setHomeComposerRequest({ text: prompt, submit, attachments });
        setPrompt('');
        setVisibleChatAi(true);
    };



    return (
        <section className="HomeProcess" aria-labelledby="homeWelcomeTitle">
            <canvas ref={canvasRef} className="homeProcessCanvas" aria-hidden="true" />
            <div className="homeProcessWelcome">
                <span className="homeProcessEyebrow">
                    <img src="https://cdnmain.sga360.co/static/ChatGPT_Image_26_oct_2025_16_24_57_hgpkmn.webp" alt="" />
                    SGA · ADMINISTRACIÓN
                </span>
                <h1 id="homeWelcomeTitle">Bienvenido de nuevo{firstName ? `, ${firstName}` : ''}</h1>
                <p>Todo lo que necesitas para administrar tu empresa, en un solo lugar.</p>
                <div className="homeProcessChat">
                    <ChatComposer
                        value={prompt}
                        onChange={setPrompt}
                        onSubmit={() => openChat({ submit: true })}
                        placeholder={placeholder}
                        maxLength={12000}
                    />
                    <div className="homeProcessChatActions">
                        <button type="button" className="homeProcessAttach" onClick={() => openChat({ attachments: true })} aria-label="Agregar adjuntos en el chat" title="Agregar adjuntos">
                            <i className="fa-solid fa-plus" aria-hidden="true" />
                        </button>
                        <button type="button" className="homeProcessSend" onClick={() => openChat({ submit: true })} disabled={!prompt.trim()} aria-label="Enviar mensaje" title="Enviar mensaje">
                            <i className="fa-solid fa-arrow-up" aria-hidden="true" />
                        </button>
                    </div>
                </div>
                <div className="homeProcessPreferences" ref={setHomePreferencesTarget} />
            </div>
        </section>
    );
}
