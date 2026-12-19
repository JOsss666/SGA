import { useRef, useState } from 'react';
import { useAppInfo, useNotifications } from '../../../context/context'
import { copyToClipBoard } from '../../../utils/functions';
import { TextMessage } from './ChatBubbleTypes/TextMessage';
import { VoiceMessage } from './ChatBubbleTypes/VoiceMessage';
import { LinkPreviewMessage } from './ChatBubbleTypes/LinkPreviewMessage';
import { AttachmentCard } from './ChatAiComponents/AttachmentCard';
import { DocumentQuestions } from './ChatAiComponents/DocumentQuestions';
import { ActivityLog } from './ChatAiComponents/activityLog';
import { ActionApproval } from './ChatAiComponents/actionApproval';
import './ChatMessage.css'

export function ChatMessage({info,onRetry,onAnswerDocument,onDecideAction}){

    const {userInfo} = useAppInfo();
    const {addNotification} = useNotifications();
    const [visibleOptions,setVisibleOptions] = useState(false);
    const messageBox = useRef()
    const isOwn = userInfo.user_id == info.user_id;
    const attachments = Array.isArray(info.attachments) ? info.attachments : [];

    const bubble = (
        <div
            ref={messageBox}
            className={`ChatMessage ${isOwn? 'OwnMessage':''} ${info.error? 'ErrorMessage':''}`}
        >
            {!isOwn && (
                <strong>{info.user_name}</strong>
            )}
            {info.activity && (
                <ActivityLog activity={info.activity} active={info.streaming === true} writing={Boolean(info.text)}/>
            )}
            <div className="messageContent">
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
            {info.timestamp != undefined && (
                <div className="messageFooter">
                    <span className="timestamp">{info.timestamp}</span>
                </div>
            )}
            {info.reaction != undefined && (
                <div className="reactionBadge">
                    <span>{info.reaction}</span>
                </div>
            )}
            {visibleOptions &&(
                <div className="optionsMessage">
                    <ul>
                        <li onClick={()=>{
                            copyToClipBoard(info.text != undefined? info.text:messageBox.current.innerText);
                            addNotification({
                                title:'Copiado al portapapeles',
                                type:'info',
                                description:`Se copío "${info.text != undefined? info.text:messageBox.current.innerText}" en el porta papeles.`
                            })
                        }}><span>Copiar</span> <i className="fa-regular fa-copy"/></li>
                        <li><span>Responder</span> <i className="fa-solid fa-reply"/></li>
                        {isOwn && (
                            <>
                                <li><span>Eliminar</span> <i className="fa-regular fa-trash-can"/></li>
                                <li><span>Editar</span> <i className="fa-solid fa-pen"/></li>
                                <li><span>Información</span> <i className="fa-solid fa-circle-info"/></li>
                            </>
                        )}
                    </ul>
                </div>
            )}
        </div>
    );

    if (!attachments.length) return bubble;

    // Los adjuntos van por fuera de la burbuja, encima del texto que los acompaña.
    return (
        <div className={`ChatMessageGroup ${isOwn? 'ownGroup':''}`}>
            <ul className="messageAttachments" aria-label="Adjuntos del mensaje">
                {attachments.map(attachment => (
                    <li key={attachment.id || attachment.name}>
                        <AttachmentCard attachment={attachment}/>
                    </li>
                ))}
            </ul>
            {bubble}
        </div>
    )
}
