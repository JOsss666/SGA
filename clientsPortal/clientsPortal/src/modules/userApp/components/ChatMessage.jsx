import { useEffect, useId, useRef, useState } from 'react';
import { useAppInfo, useNotifications } from '../../../context/context'
import { stripAgentDebugMarker } from './ChatAiComponents/agentText';
import { TextMessage } from './ChatBubbleTypes/TextMessage';
import { VoiceMessage } from './ChatBubbleTypes/VoiceMessage';
import { LinkPreviewMessage } from './ChatBubbleTypes/LinkPreviewMessage';
import { AttachmentCard } from './ChatAiComponents/AttachmentCard';
import { DocumentQuestions } from './ChatAiComponents/DocumentQuestions';
import { ActivityLog } from './ChatAiComponents/activityLog';
import { ActionApproval } from './ChatAiComponents/actionApproval';
import './ChatMessage.css'

async function copyMessageText(text) {
    if (navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return;
        } catch {
            // Algunas instalaciones locales requieren el método de respaldo.
        }
    }

    const previousFocus = document.activeElement;
    const input = document.createElement('textarea');
    input.value = text;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    try {
        input.select();
        if (!document.execCommand('copy')) throw new Error('No se pudo copiar el mensaje.');
    } finally {
        input.remove();
        previousFocus?.focus({ preventScroll: true });
    }
}

function formatMessageTime(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return String(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ChatMessage({info,onRetry,onAnswerDocument,onDecideAction}){

    const {userInfo} = useAppInfo();
    const {addNotification} = useNotifications();
    const [copyState,setCopyState] = useState('idle');
    const messageContent = useRef(null);
    const copyTimer = useRef(null);
    const copyTooltipId = useId();
    const isOwn = userInfo.user_id == info.user_id;
    const attachments = Array.isArray(info.attachments) ? info.attachments : [];
    const text = typeof info.text === 'string' ? (info.markdown ? stripAgentDebugMarker(info.text) : info.text) : '';
    const canCopy = Boolean(text.trim() || info.children?.length || info.link?.title
        || info.voice?.transcript || attachments.length);
    const copyLabel = copyState === 'copied' ? 'Copiado' : copyState === 'error' ? 'No se pudo copiar' : 'Copiar';

    useEffect(() => () => clearTimeout(copyTimer.current), []);

    const handleCopy = async () => {
        const content = text.trim() ? text : info.voice?.transcript
            || messageContent.current?.innerText?.trim()
            || attachments.map(attachment => attachment.name || attachment.file?.name).filter(Boolean).join('\n');
        if (!content) return;

        clearTimeout(copyTimer.current);
        try {
            await copyMessageText(content);
            setCopyState('copied');
        } catch {
            setCopyState('error');
            addNotification({ title: 'No se pudo copiar', type: 'error', description: 'Revisa los permisos del portapapeles e intenta de nuevo.' });
        }
        copyTimer.current = setTimeout(() => setCopyState('idle'), 1800);
    };

    const bubble = (
        <div className={`ChatMessage ${isOwn? 'OwnMessage':''} ${info.error? 'ErrorMessage':''}`}>
            {!isOwn && (
                <strong>{info.user_name}</strong>
            )}
            {info.activity && (
                <ActivityLog activity={info.activity} active={info.streaming === true} writing={Boolean(info.text)}/>
            )}
            <div className="messageContent" ref={messageContent}>
                {info.kind == 'voice' && (
                    <VoiceMessage duration={info.voice?.duration}/>
                )}
                {info.kind == 'link' && (
                    <LinkPreviewMessage icon={info.link?.icon} title={info.link?.title} subtitle={info.link?.subtitle}/>
                )}
                {(info.kind == undefined || info.kind == 'text') && (
                    <TextMessage
                        text={info.text}
                        children={info.children}
                        markdown={info.markdown}
                        streaming={info.streaming}
                    />
                )}
            </div>
            {Array.isArray(info.documentQuestions) && onAnswerDocument && info.documentQuestions.map((item, index) => (
                <DocumentQuestions key={`${item.source_file}-${index}`} item={item} onSubmit={onAnswerDocument}/>
            ))}
            {Array.isArray(info.approvals) && onDecideAction && info.approvals.map(approval => (
                <ActionApproval
                    key={approval.id}
                    request={approval}
                    status={approval.status}
                    onDecision={({ decision }) => onDecideAction(info.message_id, approval, decision)}
                />
            ))}
            {(info.aborted || info.error) && (
                <div className="messageState">
                    <span>
                        <i className={`fa-solid ${info.error? 'fa-circle-exclamation':'fa-circle-stop'}`}/>
                        {info.error? 'No se pudo completar la respuesta':'Respuesta detenida'}
                    </span>
                    {onRetry != undefined && (
                        <button type="button" onClick={onRetry}>
                            <i className="fa-solid fa-rotate-right"/>Reintentar
                        </button>
                    )}
                </div>
            )}
            {info.reaction != undefined && (
                <div className="reactionBadge">
                    <span>{info.reaction}</span>
                </div>
            )}
        </div>
    );

    return (
        <div className={`ChatMessageGroup ${isOwn? 'ownGroup':''}`}>
            {attachments.length > 0 && (
                <ul className="messageAttachments" aria-label="Adjuntos del mensaje">
                    {attachments.map(attachment => (
                        <li key={attachment.id || attachment.name}>
                            <AttachmentCard attachment={attachment}/>
                        </li>
                    ))}
                </ul>
            )}
            {bubble}
            <div className="messageActions" role="group" aria-label="Opciones del mensaje">
                <div className="messageCopyControl">
                    <button type="button" className="messageCopyButton" onClick={handleCopy}
                        disabled={!canCopy} title={copyLabel} aria-label={copyLabel} aria-describedby={copyTooltipId}>
                        <i className={`fa-regular ${copyState === 'copied' ? 'fa-circle-check' : 'fa-copy'}`} aria-hidden="true"/>
                    </button>
                    <span className="messageCopyTooltip" id={copyTooltipId} role="tooltip">{copyLabel}</span>
                </div>
                {info.timestamp && <span className="timestamp">{formatMessageTime(info.timestamp)}</span>}
                <span className="messageCopyStatus" role="status" aria-live="polite">
                    {copyState === 'idle' ? '' : copyLabel}
                </span>
            </div>
        </div>
    )
}
