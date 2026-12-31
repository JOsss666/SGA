
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom';
import { ButtonMenu } from '../components/ButtonMenu'
import './ChatAi.css'
import {getAttached, postInfo} from '../../../utils/functions'
import { AI_AGENTS, listAgents, listModels, streamAgentPrompt, readDocument, classifyDocuments, answerDocumentQuestions, routeAgentPrompt, confirmAiAction, listConversations, createConversation, updateConversation, getConversation, getConversationMessages, getConversationPlan, listAiProjects, saveAiProject, moveConversationToProject } from '../../../services/aiPromptService';
import { useAiAssistant, useAlert, useAppInfo, useNotifications } from '../../../context/context';
import { ConfirmExternalUser } from './Alerts/confirmExternalUser';
import { ChatMessage } from '../components/ChatMessage';
import { ChatComposer } from '../components/ChatAiComponents/ChatComposer';
import { usePointerTrail } from '../hooks/usePointerTrail';
import { AiAddHandler } from '../components/ChatAiComponents/AiAddHandler';
import { AgentsSelector } from '../components/ChatAiComponents/AgentsSelector';
import { ChatsAiMenu } from '../components/ChatAiComponents/ChatsAiMenu';
import { ChatAiDropdown } from '../components/ChatAiComponents/chatAiDropdown';
import { buildAiAttachmentContext } from '../components/ChatAiComponents/aiAttachmentContext';
import { buildSearchGroups } from '../components/ChatAiComponents/chatSearchResults';
import {
    ANY_ACCEPT,
    IMAGE_ACCEPT,
    IMAGE_EXTENSIONS,
    formatFileSize,
    getExtension,
    getFileAttachmentId,
    getFileIcon,
    hasDraggedFiles,
    normalizePastedFile,
    validateAttachmentFile
} from '../components/ChatAiComponents/attachmentFiles';
import { TypingIndicator } from '../components/ChatAiComponents/ToolActivity';
import { PlanSummary } from '../components/ChatAiComponents/planSummary';
import { stripAgentDebugMarker } from '../components/ChatAiComponents/agentText';
import { ChatActionsContext } from '../components/ChatAiComponents/chatActionsContext';

// Debe coincidir con systemAIConfig.maxInputCharacters del backend.
const MAX_PROMPT_CHARACTERS = 12000;
// El backend recorta a maxHistoryMessages; se envía ya acotado para no gastar
// ancho de banda en turnos que se van a descartar.
const MAX_HISTORY_MESSAGES = 12;
const SCROLL_BOTTOM_THRESHOLD = 120;
// «/» busca en el backend a partir de este largo, como la búsqueda global.
const MIN_RECORD_SEARCH_LENGTH = 2;
const RECORD_SEARCH_DEBOUNCE_MS = 250;
// Portal para usuarios externos: no se ofrece buscar registros de la empresa.
const RECORD_SEARCH_ENABLED = false;
const getCommandQuery = (value, command) => value.match(new RegExp(`(?:^|\\s)\\${command}([^\\s@/]*)$`))?.[1] ?? null;
const removeActiveCommand = (value, command) => value.replace(new RegExp(`(?:^|\\s)\\${command}[^\\s@/]*$`), match => (
    match.startsWith(' ') ? ' ' : ''
));

const DOCUMENT_TYPE_LABELS = {
    SellInvoice: 'Factura de venta',
    CashReceipt: 'Recibo de caja',
    PurchaseInvoice: 'Factura de compra',
    Quote: 'Cotización',
    PaymentReceipt: 'Comprobante de egreso'
};
const ATTACHMENTS_ONLY_PROMPT = 'Analiza los adjuntos.';

const SUGGESTIONS = [
    { text: '¿Cuántas facturas de venta van este mes?', icon: 'fa-file-invoice-dollar' },
    { text: 'Resume los documentos de compra del último trimestre', icon: 'fa-cart-shopping' },
    { text: 'Muéstrame el balance de cuentas con saldo', icon: 'fa-scale-balanced' },
    { text: '¿Qué órdenes de producción están abiertas?', icon: 'fa-diagram-project' }
];

// Avatar que mostraban los agentes en el selector antes del rediseño.
const AGENT_AVATAR_URL = 'https://cdnmain.sga360.co/static/Gemini_Generated_Image_fx4nzmfx4nzmfx4n-2_fizk0g.webp';

const AUTO_AGENT_OPTION = {
    text: 'Automático',
    value: AI_AGENTS.AUTO,
    description: 'SGA entiende tu pedido y elige quién lo atiende.',
    icon: 'fa-wand-magic-sparkles',
    image: AGENT_AVATAR_URL,
    children: <img src={AGENT_AVATAR_URL} alt=""/>
};

const DEFAULT_AGENT_OPTION = {
    text: 'Asistente general SGA',
    value: AI_AGENTS.GENERAL_ASSISTANT,
    description: 'Asistente general de SGA360.',
    icon: 'fa-robot',
    image: AGENT_AVATAR_URL,
    children: <img src={AGENT_AVATAR_URL} alt=""/>
};

// Logos de marca de cada proveedor (paquete MIT @lobehub/icons-static-svg,
// versión fija para que no cambien sin aviso).
const MODEL_BRAND_ICON_BASE = 'https://unpkg.com/@lobehub/icons-static-svg@1.80.0/icons';
const MODEL_BRAND_ICONS = {
    openai: `${MODEL_BRAND_ICON_BASE}/openai.svg`,
    anthropic: `${MODEL_BRAND_ICON_BASE}/claude-color.svg`,
    google: `${MODEL_BRAND_ICON_BASE}/gemini-color.svg`,
    deepseek: `${MODEL_BRAND_ICON_BASE}/deepseek-color.svg`
};

// Sin modelo explícito el backend usa el modelo configurado para el modo de uso.
const AUTO_MODEL_OPTION = {
    text: 'Automático',
    value: '',
    description: 'Usa el modelo configurado para el modo de uso.',
    icon: 'fa-wand-magic-sparkles'
};

// Etiqueta corta del modo de uso para la pista gris junto al modelo.
const TIER_SHORT_LABELS = {
    'low-consume': 'Bajo',
    fast: 'Rápido',
    think: 'Razonamiento',
    pro: 'Pro'
};

const AI_TIER_OPTIONS = [
    { text:'Bajo consumo', value:'low-consume', description:'Usa el perfil de menor consumo configurado.', icon:'fa-leaf' },
    { text:'Rápido', value:'fast', description:'Prioriza una respuesta rápida.', icon:'fa-bolt' },
    { text:'Razonamiento', value:'think', description:'Dedica más capacidad a analizar la solicitud.', icon:'fa-lightbulb' },
    { text:'Pro', value:'pro', description:'Usa el perfil configurado para tareas exigentes.', icon:'fa-graduation-cap' }
];

export function ChatAi({visible}){
    const {
        chat,
        addMessage: appendMessage,
        setChat,
        setUsedTokens,
        loading,
        setLoading,
        startAiTask,
        updateAiTask,
        completeAiTask,
        failAiTask,
        cancelAiTask,
        requestedConversation,
        setRequestedConversation,
        homeComposerRequest,
        setHomeComposerRequest,
        homePreferencesTarget
    } = useAiAssistant();
    const addMessage = message => appendMessage({ ...message, timestamp: message.timestamp ?? new Date().toISOString() });
    const {addNotification} = useNotifications();
    const {popInAlert} = useAlert();
    const {userInfo,appInfo,appConfig,userConfig} = useAppInfo();
    const fileInput = useRef();
    const folderInput = useRef();
    const uploadControllersRef = useRef(new Map());
    const dragDepthRef = useRef(0);
    const chatScrollRef = useRef();
    const composerRef = useRef();
    const chatsMenuRef = useRef();
    const chatsMenuToggleRef = useRef();
    const abortRef = useRef();
    const addNotificationRef = useRef(addNotification);
    const addOptionsRef = useRef();
    const imagePreviewUrlsRef = useRef(new Set());
    const stickToBottomRef = useRef(true);
    const [visibleChatsMenu,setVisibleChatsMenu] = useState(false);
    const [hasOpenedChatsMenu,setHasOpenedChatsMenu] = useState(false);
    const [visibleAddOptions,setVisibleAddOptions] = useState(false);
    const [visibleAgentOptions,setVisibleAgentOptions] = useState(false);
    const [disabled,setDisable] = useState(false);
    const [attached,setAttached] = useState([]);
    const [dragActive,setDragActive] = useState(false);
    const [attachmentAnnouncement,setAttachmentAnnouncement] = useState('');
    const [recordSearch,setRecordSearch] = useState({query:'', results:[], loading:false, error:''});
    const [waitingFirstToken,setWaitingFirstToken] = useState(false);
    const [showScrollDown,setShowScrollDown] = useState(false);
    const [selectedAgentId,setSelectedAgentId] = useState(AI_AGENTS.AUTO);
    const [agentOptions,setAgentOptions] = useState([AUTO_AGENT_OPTION, DEFAULT_AGENT_OPTION]);
    const [activePlan,setActivePlan] = useState(null);
    const [tier,setTier] = useState('low-consume');
    const [selectedModelId,setSelectedModelId] = useState('');
    const [modelOptions,setModelOptions] = useState([AUTO_MODEL_OPTION]);
    const [conversations,setConversations] = useState([]);
    const [projects,setProjects] = useState([]);
    const [activeProjectId,setActiveProjectId] = useState(null);
    const [loadingProjects,setLoadingProjects] = useState(false);
    const [projectError,setProjectError] = useState('');
    const [conversationId,setConversationId] = useState(null);
    const [conversationArchived,setConversationArchived] = useState(false);
    const [conversationRevision,setConversationRevision] = useState(0);
    const [loadingConversations,setLoadingConversations] = useState(false);
    const [loadingConversation,setLoadingConversation] = useState(false);

    // Search Options
    const [searchVal,setSearchVal] = useState('');
    const [homePromptToSend,setHomePromptToSend] = useState(null);
    const handledHomeRequestRef = useRef(null);
    const sendAiPromptRef = useRef(null);

    useEffect(() => {
        if (!visible || !homeComposerRequest || handledHomeRequestRef.current === homeComposerRequest) return;
        handledHomeRequestRef.current = homeComposerRequest;
        const { text, submit, attachments } = homeComposerRequest;
        if (text || submit) setSearchVal(text);
        if (submit) setHomePromptToSend(text);
        if (attachments) {
            setSearchVal(previous => `${text || previous}${(text || previous) && !/\s$/.test(text || previous) ? ' ' : ''}/`);
            setVisibleAddOptions(true);
        }
        setHomeComposerRequest(null);
        requestAnimationFrame(() => composerRef.current?.focus());
    }, [visible, homeComposerRequest, setHomeComposerRequest]);

    useEffect(() => {
        addNotificationRef.current = addNotification;
    }, [addNotification]);

    // Las miniaturas siguen vivas tras enviar porque la burbuja del mensaje las
    // muestra; se liberan al desmontar el chat.
    useEffect(() => () => {
        imagePreviewUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
        imagePreviewUrlsRef.current.clear();
        uploadControllersRef.current.forEach(controller => controller.abort());
        uploadControllersRef.current.clear();
    }, []);

    useEffect(() => {
        if (!visibleChatsMenu && !visibleAddOptions && !visibleAgentOptions) return undefined;

        const closeOnOutsideClick = event => {
            const insideOpenPanel = addOptionsRef.current?.contains(event.target)
                || event.target.closest?.('.AgentsSelector');
            const insideChatsMenu = chatsMenuRef.current?.contains(event.target)
                || chatsMenuToggleRef.current?.contains(event.target)
                || event.target.closest?.('.ChatAiOptionMenu');
            if (!insideChatsMenu) setVisibleChatsMenu(false);
            if (!insideOpenPanel && !event.target.closest?.('.ChatComposer')) {
                setVisibleAddOptions(false);
                setVisibleAgentOptions(false);
            }
        };
        const closeOnEscape = event => {
            if (event.key === 'Escape') {
                setVisibleAddOptions(false);
                setVisibleAgentOptions(false);
                setVisibleChatsMenu(false);
            }
        };

        document.addEventListener('pointerdown', closeOnOutsideClick);
        window.addEventListener('keydown', closeOnEscape);
        return () => {
            document.removeEventListener('pointerdown', closeOnOutsideClick);
            window.removeEventListener('keydown', closeOnEscape);
        };
    }, [visibleChatsMenu, visibleAddOptions, visibleAgentOptions]);

    useEffect(() => {
        if (!visible) setVisibleChatsMenu(false);
    }, [visible]);

    useEffect(() => {
        if (appInfo.company_id == null) return undefined;

        const controller = new AbortController();

        const loadAvailableAgents = async() => {
            try {
                const agents = await listAgents({
                    companyId: appInfo.company_id,
                    signal: controller.signal
                });
                // Se listan todos los agentes habilitados, incluido el lector de
                // documentos, como antes del rediseño del selector.
                const options = agents.map(agent => ({
                    text: agent.name,
                    value: agent.id,
                    description: agent.description || 'Asistente de SGA360.',
                    icon: 'fa-robot',
                    image: AGENT_AVATAR_URL,
                    children: <img src={AGENT_AVATAR_URL} alt=""/>
                }));

                if (options.length > 0) {
                    const available = [AUTO_AGENT_OPTION, ...options];
                    setAgentOptions(available);
                    setSelectedAgentId(current => (
                        available.some(option => option.value === current)
                            ? current
                            : AI_AGENTS.AUTO
                    ));
                }
            } catch (error) {
                if (error?.name === 'AbortError') return;
                addNotificationRef.current?.({
                    title: 'No se pudieron cargar los agentes',
                    type: 'error',
                    description: error.message || 'Se usará el asistente general.'
                });
            }
        };

        const loadAvailableModels = async() => {
            try {
                const models = await listModels({
                    companyId: appInfo.company_id,
                    signal: controller.signal
                });
                setModelOptions([
                    AUTO_MODEL_OPTION,
                    ...models.map(model => ({
                        text: model.label,
                        value: model.id,
                        description: model.description,
                        icon: 'fa-microchip',
                        image: MODEL_BRAND_ICONS[model.brand],
                        imageVariant: 'logo'
                    }))
                ]);
                setSelectedModelId(current => (
                    !current || models.some(model => model.id === current) ? current : ''
                ));
            } catch (error) {
                if (error?.name === 'AbortError') return;
                // Si falla, se queda en Automático: el chat sigue funcionando.
                setModelOptions([AUTO_MODEL_OPTION]);
                setSelectedModelId('');
            }
        };

        loadAvailableAgents();
        loadAvailableModels();
        return () => controller.abort();
    }, [appInfo.company_id]);

    const loadFiles = (multiple,types)=>{
        if(types != undefined){
            fileInput.current.accept=types
        }
        fileInput.current.multiple = !!multiple;
        fileInput.current.value = '';
        fileInput.current.click();
    }

    const scrollToBottom = useCallback((behavior = 'smooth')=>{
        const node = chatScrollRef.current;
        if(!node) return;
        stickToBottomRef.current = true;
        setShowScrollDown(false);
        node.scrollTo({ top: node.scrollHeight, behavior });
    },[]);

    // Solo se sigue el scroll si el usuario ya estaba abajo: si subió a leer
    // una respuesta anterior, el stream no le arrastra la vista.
    const handleScroll = ()=>{
        const node = chatScrollRef.current;
        if(!node) return;
        const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < SCROLL_BOTTOM_THRESHOLD;
        stickToBottomRef.current = nearBottom;
        setShowScrollDown(!nearBottom);
    }

    const refreshConversations = async () => {
        const rows = await listConversations({ companyId: appInfo.company_id });
        setConversations(Array.isArray(rows) ? rows : []);
    };

    useEffect(() => {
        if (!appInfo.company_id || !userInfo.user_id) return undefined;
        const controller = new AbortController();
        setProjects([]);
        setActiveProjectId(null);
        setProjectError('');
        setLoadingProjects(true);
        listAiProjects({ companyId: appInfo.company_id, signal: controller.signal }).then(rows => {
            if (!controller.signal.aborted) setProjects(Array.isArray(rows) ? rows : []);
        }).catch(error => {
            if (!controller.signal.aborted) setProjectError(error.message || 'No se pudieron cargar los proyectos.');
        }).finally(() => {
            if (!controller.signal.aborted) setLoadingProjects(false);
        });
        return () => controller.abort();
    }, [appInfo.company_id, userInfo.user_id]);

    const saveProject = async (projectId, data) => {
        const project = await saveAiProject({ companyId: appInfo.company_id, projectId, data });
        setProjects(current => [project, ...current.filter(item => String(item.id) !== String(project.id))]);
        setProjectError('');
        return project;
    };

    const moveConversation = async (conversation, projectId) => {
        const updated = await moveConversationToProject({
            companyId: appInfo.company_id, conversationId: conversation.id, projectId
        });
        setConversations(current => current.map(item => String(item.id) === String(updated.id) ? updated : item));
        if (String(conversationId) === String(updated.id)) setActiveProjectId(updated.project_id ?? null);
        setConversationRevision(current => current + 1);
    };

    useEffect(() => {
        if (!appInfo.company_id) return;
        let active = true;
        setConversationId(null);
        setConversationArchived(false);
        setChat([]);
        setLoadingConversations(true);
        listConversations({ companyId: appInfo.company_id }).then(rows => {
            if (active) setConversations(Array.isArray(rows) ? rows : []);
        }).catch(error => {
            if (active) addNotificationRef.current?.({ type:'error', title:'No se pudieron cargar los chats', description:error.message });
        }).finally(() => { if (active) setLoadingConversations(false); });
        return () => { active = false; };
    }, [appInfo.company_id, userInfo.user_id, setChat]);

    const loadArchivedConversations = useCallback(signal =>
        listConversations({ companyId: appInfo.company_id, status: 'archived', signal }), [appInfo.company_id]);
    const loadProjectChats = useCallback((projectId, offset, signal) =>
        listConversations({ companyId: appInfo.company_id, projectId, offset, signal }), [appInfo.company_id]);

    const manageConversation = async (conversation, changes) => {
        const updated = await updateConversation({
            companyId: appInfo.company_id, conversationId: conversation.id, changes
        });
        setConversations(current => {
            const remaining = current.filter(item => String(item.id) !== String(conversation.id));
            if (!updated.deleted_at && updated.status === 'active') remaining.push(updated);
            return remaining.sort((a, b) =>
                (Date.parse(b.pinned_at || '') || 0) - (Date.parse(a.pinned_at || '') || 0)
                || (Date.parse(b.last_message_at || '') || 0) - (Date.parse(a.last_message_at || '') || 0)
                || Number(b.id) - Number(a.id));
        });
        setConversationRevision(current => current + 1);
        if (String(conversationId) === String(conversation.id)) {
            if (changes.deleted || changes.status === 'archived') startNewConversation();
            else if (changes.status === 'active') setConversationArchived(false);
        }
        if (!changes.deleted) {
            addNotification?.({ type: 'aproved', title: 'Conversación actualizada', description: 'Los cambios quedaron guardados.' });
        }
    };

    const confirmDeleteConversation = conversation => {
        const alertId = `deleteConversation-${conversation.id}`;
        popInAlert(
            <ConfirmExternalUser
                alertId={alertId}
                title="Eliminar conversación"
                description={`«${conversation.title || 'Chat sin título'}» dejará de aparecer en tus conversaciones.`}
                confirmText="Eliminar"
                successTitle="Conversación eliminada"
                danger
                onConfirm={() => manageConversation(conversation, { deleted: true })}
            />,
            { id: alertId, closeLabel: 'Cancelar' }
        );
    };

    const selectConversation = async (selectedId, archived = false) => {
        if (disabled || loadingConversation) return;
        setLoadingConversation(true);
        setVisibleChatsMenu(false);
        try {
            const [rows, savedPlan, metadata] = await Promise.all([
                getConversationMessages({ companyId: appInfo.company_id, conversationId: selectedId }),
                // Las tareas son un complemento: sin ellas el chat abre igual.
                getConversationPlan({ companyId: appInfo.company_id, conversationId: selectedId }).catch(() => null),
                getConversation({ companyId: appInfo.company_id, conversationId: selectedId }).catch(() =>
                    conversations.find(item => String(item.id) === String(selectedId)) ?? null)
            ]);
            setChat(rows.map(message => ({
                message_id: `saved-${message.id}`,
                text: message.content,
                user_id: message.role === 'assistant' ? 0 : userInfo.user_id,
                user_name: message.role === 'assistant' ? 'Asistente AI' : userInfo.user_name,
                markdown: message.role === 'assistant',
                timestamp: message.created_at ?? message.timestamp,
                error: message.status === 'failed',
                aborted: message.status === 'cancelled'
            })));
            setConversationId(selectedId);
            setActiveProjectId(metadata?.project_id ?? null);
            setConversationArchived(archived);
            setActivePlan(null);
            // El plan guardado se muestra en la última respuesta, como cuando se ejecutó.
            if (savedPlan) {
                const activity = { plan: savedPlan.plan, orchestrated: true, statuses: savedPlan.statuses, steps: [] };
                setChat(previous => {
                    const last = previous.findLastIndex(message => message.user_id === 0);
                    return previous.map((message, index) => index === last ? { ...message, activity } : message);
                });
            }
            setVisibleChatsMenu(false);
        } catch (error) {
            addNotification?.({ type:'error', title:'No se pudo abrir el chat', description:error.message });
        } finally { setLoadingConversation(false); }
    };

    useEffect(() => {
        if (!requestedConversation || loadingConversation) return;
        setRequestedConversation(null);
        if (disabled) {
            addNotification?.({ type:'error', title:'No se pudo abrir el chat', description:'Espera a que termine la respuesta actual y vuelve a intentarlo.' });
            return;
        }
        selectConversation(requestedConversation.id, requestedConversation.status === 'archived');
    }, [requestedConversation, loadingConversation]);

    // Los adjuntos viajan en el historial: sin esto, una respuesta de seguimiento
    // ("es de compra") llega al agente sin el contenido del documento y lo busca
    // por su cuenta en el sistema.
    const buildHistory = (conversation)=> conversation
        .filter(message => typeof message.text === 'string' && message.text.trim() && !message.error)
        .map(message => {
            const text = stripAgentDebugMarker(message.text).trim();
            const isUser = message.user_id !== 0;
            const attachments = isUser && Array.isArray(message.attachments)
                ? message.attachments.filter(attachment => attachment.content != null)
                : [];
            return {
                role: isUser ? 'user' : 'assistant',
                content: attachments.length
                    ? `${text}${buildAiAttachmentContext({ attachments, prompt: text, maxInputCharacters: MAX_PROMPT_CHARACTERS })}`
                    : text
            };
        })
        .filter(message => message.content)
        .slice(-MAX_HISTORY_MESSAGES);

    const runPrompt = async(prompt, priorChat, promptAttachments = [], agentId = selectedAgentId)=>{
        const trimmed = (prompt || '').trim();
        if (!trimmed || disabled || conversationArchived) return;

        const controller = new AbortController();
        abortRef.current = controller;
        setDisable(true);
        // En Automático el agente real llega con el evento `plan`.
        let runningAgentId = agentId;
        setActivePlan(null);
        startAiTask({
            task:trimmed,
            process:agentId
        });

        const history = buildHistory(priorChat);
        const responseMessageId = `ai-${Date.now()}-${Math.random()}`;
        addMessage({
            message_id: responseMessageId,
            text: '',
            user_id: 0,
            user_name: 'Asistente AI',
            markdown: true,
            streaming: true,
            activity: { statuses: [], steps: [] }
        });

        const patchResponse = patch => setChat(previous => previous.map(message =>
            message.message_id === responseMessageId ? { ...message, ...patch } : message
        ));
        const patchActivity = change => setChat(previous => previous.map(message =>
            message.message_id === responseMessageId ? { ...message, activity: change(message.activity) } : message
        ));

        try {
            const context = buildAiAttachmentContext({
                attachments:promptAttachments,
                prompt:trimmed,
                maxInputCharacters:MAX_PROMPT_CHARACTERS
            });
            let activeConversationId = conversationId;
            if (!activeConversationId) {
                const created = await createConversation({
                    companyId: appInfo.company_id, title: trimmed.split('\n')[0].slice(0, 72), projectId: activeProjectId
                });
                activeConversationId = created.id;
                setConversationId(activeConversationId);
                setConversations(current => [created, ...current]);
            }
            const result = await streamAgentPrompt({
                target: agentId,
                conversationId: activeConversationId,
                content: `${trimmed}${context}`,
                history,
                tier,
                model: selectedModelId || undefined,
                companyId: appInfo.company_id,
                signal: controller.signal,
                onDelta: chunk => {
                    setChat(previous => previous.map(message =>
                        message.message_id === responseMessageId
                            ? { ...message, text: `${message.text || ''}${chunk}` }
                            : message
                    ));
                },
                onPlan: ({ agent_id, plan, orchestrated }) => {
                    runningAgentId = agent_id;
                    const agentName = agentOptions.find(option => option.value === agent_id)?.text || 'Asistente de SGA360';
                    patchActivity(activity => ({ ...activity, agentName, plan, orchestrated }));
                    updateAiTask({process:agent_id});
                },
                onTask: ({ index, status }) => {
                    patchActivity(activity => {
                        const statuses = [...activity.statuses];
                        statuses[index] = status;
                        return { ...activity, statuses };
                    });
                },
                onTool: ({ name, arguments: toolArguments }) => {
                    updateAiTask({process:name});
                    patchActivity(activity => {
                        // Las tareas van una tras otra: la consulta es de la que está en curso.
                        const taskIndex = activity.statuses.indexOf('running');
                        const step = { id: `${name}-${activity.steps.length}`, name, args: toolArguments, taskIndex, status: 'running' };
                        return { ...activity, steps: [...activity.steps, step] };
                    });
                },
                onApproval: proposal => {
                    setChat(previous => previous.map(message =>
                        message.message_id === responseMessageId
                            ? { ...message, approvals: [...(message.approvals || []).filter(item => item.id !== proposal.id), { ...proposal, status: 'pending' }] }
                            : message
                    ));
                },
                onToolResult: ({ name, ok, total_count }) => {
                    updateAiTask({process:runningAgentId});
                    patchActivity(activity => {
                        const index = activity.steps.findLastIndex(step => step.name === name && step.status === 'running');
                        if (index === -1) return activity;
                        const steps = [...activity.steps];
                        steps[index] = { ...steps[index], status: ok === false ? 'failed' : 'done', total_count };
                        return { ...activity, steps };
                    });
                }
            });

            if (result?.aborted) {
                patchResponse({ streaming: false, aborted: true });
                cancelAiTask();
                return;
            }

            patchResponse({ streaming: false });
            const spent = Number(result?.usage?.total_tokens);
            if (Number.isFinite(spent) && spent > 0) {
                setUsedTokens(previous => (Number(previous) || 0) + spent);
            }
            completeAiTask(result);
            refreshConversations().catch(() => {});
        } catch (error) {
            // El motivo queda escrito en el propio mensaje: la notificación se pierde fácil.
            setChat(previous => previous.map(message =>
                message.message_id === responseMessageId
                    ? {
                        ...message,
                        streaming: false,
                        error: true,
                        text: message.text || `No pude completar la respuesta: ${error.message || 'error inesperado.'}`
                    }
                    : message
            ));
            failAiTask(error);
            addNotification?.({
                title: 'Error del asistente',
                type: 'error',
                description: error.message || 'Error al consultar el agente de IA.'
            });
        } finally {
            abortRef.current = undefined;
            setLoading(false);
            setDisable(false);
        }
    }

    // La tarjeta de aprobación: solo "Permitir" llama al servidor, que es quien crea.
    const handleDecideAction = async (messageId, approval, decision) => {
        const setStatus = status => setChat(previous => previous.map(message =>
            message.message_id === messageId
                ? { ...message, approvals: message.approvals.map(item => item.id === approval.id ? { ...item, status } : item) }
                : message
        ));
        const reply = text => addMessage({
            message_id: `ai-${Date.now()}-${Math.random()}`,
            text,
            user_id: 0,
            user_name: 'Asistente AI',
            markdown: true
        });
        if (decision === 'deny') {
            setStatus('denied');
            reply(`No se creó ${approval.noun || 'el documento'}.`);
            return;
        }
        try {
            const result = await confirmAiAction({ token: approval.token, companyId: appInfo.company_id });
            setStatus('approved');
            reply(result.message);
            addNotification?.({ type: 'aproved', title: approval.title, description: result.message });
        } catch (error) {
            if (error.code === 'ACTION_PROPOSAL_EXPIRED') setStatus('expired');
            addNotification?.({ type: 'error', title: `No se creó ${approval.noun || 'el documento'}`, description: error.message });
            throw error;
        }
        scrollToBottom();
    }

    // Convierte la respuesta del clasificador en el texto del chat: JSON para lo
    // validado, explicación para lo demás y preguntas para lo que depende del usuario.
    const presentDocuments = (documents, errors = []) => {
        const withJson = documents.filter(item => item.data && (item.status === 'ready to aply' || item.validated));
        const pending = documents.filter(item => item.questions?.length);
        const attention = documents.filter(item => item.status !== 'ready to aply' || (item.notes || []).length);
        const parts = [];
        if (withJson.length) {
            parts.push('```json\n' + JSON.stringify(withJson.map(({ validated, notes, questions, resume, ...document }) => document), null, 2) + '\n```');
        }
        if (attention.length) {
            parts.push([
                withJson.length ? 'Antes de registrar, revisa:' : 'No pude dejar listo para registrar:',
                ...attention.map(item => {
                    const label = DOCUMENT_TYPE_LABELS[item.documentType] || 'Documento no identificado';
                    const reason = item.questions?.length
                        ? 'necesito que me confirmes unos datos para continuar.'
                        : item.status === 'unsupported'
                            ? 'este tipo de documento aún no se puede registrar desde el chat.'
                            : item.status === 'ready to aply'
                                ? 'listo, con observaciones.'
                                : item.validated ? 'requiere tu confirmación.' : 'necesita revisión antes de registrarse.';
                    const notes = (item.notes || []).map(note => `  - ${note}`);
                    return [`- ${item.source_file || 'Documento'} (${label}): ${reason}`, ...notes].join('\n');
                })
            ].join('\n'));
        }
        if (errors.length) {
            parts.push([
                errors.length === 1 ? 'No pude procesar este archivo:' : 'No pude procesar estos archivos:',
                ...errors.map(item => `- ${item.source_file}: ${item.message}`)
            ].join('\n'));
        }
        return {
            text: parts.join('\n\n') || 'No se encontró ningún documento para clasificar.',
            pending
        };
    }

    // El usuario eligió tienda/centro de costo/etc.: se continúa el documento en el
    // servidor (sin volver a leer el archivo) y la respuesta llega como mensaje nuevo.
    const handleAnswerDocument = async (item, answers) => {
        try {
            const document = await answerDocumentQuestions({ item, answers, companyId: appInfo.company_id });
            const presented = presentDocuments(document ? [document] : []);
            addMessage({
                message_id: `ai-${Date.now()}-${Math.random()}`,
                text: presented.text,
                documentQuestions: presented.pending,
                user_id: 0,
                user_name: 'Asistente AI',
                markdown: true
            });
            scrollToBottom();
        } catch (error) {
            addNotification?.({
                title: 'No se pudo continuar con el documento',
                type: 'error',
                description: error.message || 'Inténtalo nuevamente.'
            });
            throw error;
        }
    }

    // Lee todos los archivos y responde SOLO con el código del arreglo de documentos.
    const runClassification = async(promptAttachments)=>{
        const files = promptAttachments.map(attachment => attachment.file).filter(Boolean);
        const controller = new AbortController();
        abortRef.current = controller;
        setDisable(true);
        setWaitingFirstToken(true);
        const responseMessageId = `ai-${Date.now()}-${Math.random()}`;
        addMessage({
            message_id: responseMessageId,
            text: '',
            user_id: 0,
            user_name: 'Asistente AI',
            markdown: true,
            streaming: true
        });
        const patchResponse = patch => setChat(previous => previous.map(message =>
            message.message_id === responseMessageId ? { ...message, ...patch } : message
        ));
        try {
            const { documents, errors } = await classifyDocuments({
                files,
                companyId: appInfo.company_id,
                signal: controller.signal
            });
            // Solo los documentos listos salen como JSON; todo lo que no funcionó
            // (tipo sin soporte, falta de datos, errores) se explica como texto.
            const presented = presentDocuments(documents, errors);
            patchResponse({
                text: presented.text,
                documentQuestions: presented.pending,
                streaming: false
            });
            return true;
        } catch (error) {
            if (controller.signal.aborted || error?.name === 'AbortError') {
                patchResponse({ streaming: false, aborted: true });
                return false;
            }
            patchResponse({
                text: `No pude clasificar los documentos: ${error.message || 'error inesperado.'}`,
                streaming: false
            });
            addNotification?.({
                title: 'Error al clasificar documentos',
                type: 'error',
                description: error.message || 'No fue posible clasificar los documentos.'
            });
            return false;
        } finally {
            abortRef.current = undefined;
            setWaitingFirstToken(false);
            setLoading(false);
            setDisable(false);
        }
    }

    const pendingAttachments = attached.filter(element => element.status === 'loading');
    const readyAttachments = attached.filter(element => element.status === 'ready');
    const hasPendingAttachments = pendingAttachments.length > 0;
    const canSendPrompt = !disabled && !loadingConversation && !conversationArchived
        && !hasPendingAttachments
        && (searchVal.trim().length > 0 || readyAttachments.length > 0);

    const sendAiPrompt = async()=>{
        if (!canSendPrompt) {
            if (hasPendingAttachments) {
                setAttachmentAnnouncement('Espera a que terminen de cargar los adjuntos.');
            }
            return;
        }
        const isClassifier = selectedAgentId === AI_AGENTS.DOCUMENT_CLASSIFIER;
        // Archivos añadidos con el clasificador y enviados a otro agente: se leen primero.
        const deferredAttachments = readyAttachments.filter(element => element.deferred && element.file);
        const autoWithFiles = selectedAgentId === AI_AGENTS.AUTO
            && readyAttachments.some(element => element.file);
        if (!isClassifier && !autoWithFiles && deferredAttachments.length) {
            deferredAttachments.forEach(readAttachmentFile);
            return;
        }
        if (isClassifier && !readyAttachments.some(element => element.file)) {
            addNotification?.({
                title: 'Adjunta un documento',
                type: 'warning',
                description: 'El clasificador necesita al menos un archivo (PDF, imagen, CSV o Markdown).'
            });
            return;
        }
        const prompt = searchVal.trim() || ATTACHMENTS_ONLY_PROMPT;
        const priorChat = chat;
        const promptAttachments = readyAttachments;
        const userMessageId = `user-${Date.now()}-${Math.random()}`;
        addMessage({
            message_id: userMessageId,
            text: prompt,
            user_id: userInfo.user_id,
            // Se conserva el File en memoria para poder abrir su vista previa.
            attachments: promptAttachments
        });
        // Los adjuntos con error no se envían: se descartan con el resto.
        attached
            .filter(element => element.status !== 'ready' && element.preview)
            .forEach(element => {
                URL.revokeObjectURL(element.preview);
                imagePreviewUrlsRef.current.delete(element.preview);
            });
        setAttached([]);
        setSearchVal('');
        scrollToBottom();
        if (isClassifier) {
            await runClassification(promptAttachments);
            return;
        }
        if (autoWithFiles) {
            await runAutoWithFiles(prompt, priorChat, promptAttachments, userMessageId);
            return;
        }
        await runPrompt(prompt, priorChat, promptAttachments);
    }

    useEffect(() => {
        sendAiPromptRef.current = sendAiPrompt;
    });

    useEffect(() => {
        if (homePromptToSend === null || searchVal !== homePromptToSend) return;
        setHomePromptToSend(null);
        if (canSendPrompt) sendAiPromptRef.current();
    }, [homePromptToSend, searchVal, canSendPrompt]);

    // Automático con archivos: primero se decide quién los atiende; el asistente
    // necesita su contenido extraído y el clasificador recibe los originales.
    const runAutoWithFiles = async(prompt, priorChat, promptAttachments, userMessageId)=>{
        const controller = new AbortController();
        abortRef.current = controller;
        setDisable(true);
        setActivePlan(null);
        setWaitingFirstToken(true);
        startAiTask({ task:prompt, process:AI_AGENTS.AUTO });

        let prepared;
        try {
            const route = await routeAgentPrompt({
                content: prompt,
                history: buildHistory(priorChat),
                files: promptAttachments.filter(attachment => attachment.file).map(attachment => attachment.name),
                companyId: appInfo.company_id,
                signal: controller.signal
            });
            setActivePlan({ agentId: route.agent_id, plan: route.plan });
            if (route.agent_id === AI_AGENTS.DOCUMENT_CLASSIFIER) {
                updateAiTask({ process:route.agent_id });
                if (await runClassification(promptAttachments)) completeAiTask();
                else failAiTask(new Error('No se completó la clasificación de documentos.'));
                return;
            }
            prepared = await Promise.all(promptAttachments.map(async attachment => {
                if (!attachment.file || attachment.content != null) return attachment;
                const extraction = await readDocument({
                    file: attachment.file,
                    companyId: appInfo.company_id,
                    signal: controller.signal
                });
                return { ...attachment, deferred:false, content: extraction?.output ?? null };
            }));
        } catch (error) {
            // No se pierde el envío: el texto y los archivos vuelven al cuadro.
            setSearchVal(current => current || prompt);
            setAttached(current => current.length ? current : promptAttachments);
            setChat(previous => previous.filter(message => message.message_id !== userMessageId));
            if (controller.signal.aborted || error?.name === 'AbortError') {
                cancelAiTask();
            } else {
                failAiTask(error);
                addNotification?.({
                    title: 'No se pudieron procesar los adjuntos',
                    type: 'error',
                    description: error.message || 'Inténtalo nuevamente.'
                });
            }
            abortRef.current = undefined;
            setWaitingFirstToken(false);
            setLoading(false);
            setDisable(false);
            return;
        }

        // Con el contenido en el mensaje, el historial y «Reintentar» lo conservan.
        setChat(previous => previous.map(message => message.message_id === userMessageId
            ? { ...message, attachments: prepared }
            : message
        ));
        await runPrompt(prompt, priorChat, prepared, AI_AGENTS.GENERAL_ASSISTANT);
    }

    // Reintentar reutiliza el último mensaje del usuario y descarta la
    // respuesta fallida en lugar de acumular burbujas de error.
    const retryLastPrompt = ()=>{
        const lastUserIndex = chat.findLastIndex(message => message.user_id !== 0);
        if (lastUserIndex === -1) return;
        const prompt = chat[lastUserIndex].text;
        const priorChat = chat.slice(0, lastUserIndex);
        setChat(chat.slice(0, lastUserIndex + 1));
        runPrompt(prompt, priorChat, chat[lastUserIndex].attachments || []);
    }

    const stopStreaming = ()=>{
        abortRef.current?.abort();
    }

    const patchAttachment = (id, patch) => setAttached(previous => previous.map(element => (
        element.id === id ? { ...element, ...patch } : element
    )));

    // Envía el archivo al lector de documentos; el resultado (o el error) queda
    // en la propia tarjeta para poder reintentar sin volver a elegir el archivo.
    const readAttachmentFile = async attachment => {
        // El clasificador lee los archivos al enviar (todos juntos); no hay extracción previa.
        // En Automático aún no se sabe quién los atenderá, así que también se espera.
        if (selectedAgentId === AI_AGENTS.DOCUMENT_CLASSIFIER || selectedAgentId === AI_AGENTS.AUTO) {
            patchAttachment(attachment.id, { status:'ready', content:null, deferred:true });
            setAttachmentAnnouncement(`${attachment.label} listo.`);
            return;
        }
        uploadControllersRef.current.get(attachment.id)?.abort();
        const controller = new AbortController();
        uploadControllersRef.current.set(attachment.id, controller);
        patchAttachment(attachment.id, { status:'loading', error:undefined });
        try {
            const extraction = await readDocument({
                file: attachment.file,
                companyId: appInfo.company_id,
                signal: controller.signal
            });
            if (controller.signal.aborted) return;
            patchAttachment(attachment.id, { status:'ready', content:extraction?.output ?? null });
            setAttachmentAnnouncement(`${attachment.label} listo.`);
        } catch (error) {
            if (controller.signal.aborted || error?.name === 'AbortError') return;
            const message = error?.message || `No fue posible procesar ${attachment.label}.`;
            patchAttachment(attachment.id, { status:'error', error:message });
            setAttachmentAnnouncement(`Error al leer ${attachment.label}: ${message}`);
        } finally {
            if (uploadControllersRef.current.get(attachment.id) === controller) {
                uploadControllersRef.current.delete(attachment.id);
            }
        }
    }

    // Punto único de entrada para «+», «/», carpeta, arrastrar y pegar.
    const addFiles = (fileList, { pasted = false } = {}) => {
        const files = Array.from(fileList || []).map((file, index) => (
            pasted ? normalizePastedFile(file, index) : file
        ));
        if (!files.length) return;
        setVisibleAddOptions(false);

        const knownIds = new Set(attached.map(element => element.id));
        const rejected = [];
        const created = [];
        for (const file of files) {
            const reason = validateAttachmentFile(file);
            if (reason) {
                rejected.push(reason);
                continue;
            }
            const id = getFileAttachmentId(file);
            if (knownIds.has(id)) continue;
            knownIds.add(id);
            const extension = getExtension(file.name);
            const isImage = IMAGE_EXTENSIONS.includes(extension);
            const preview = isImage ? URL.createObjectURL(file) : undefined;
            if (preview) imagePreviewUrlsRef.current.add(preview);
            created.push({
                id,
                name:file.name,
                label:file.name,
                kind:isImage ? 'image' : 'document',
                type:isImage ? 'image' : 'document',
                icon:getFileIcon(extension),
                badge:`${extension.toUpperCase()} · ${formatFileSize(file.size)}`,
                preview,
                file,
                status:'loading'
            });
        }

        if (rejected.length) {
            addNotification?.({
                title: rejected.length === 1 ? 'Archivo no admitido' : `${rejected.length} archivos no admitidos`,
                type: 'warning',
                description: rejected.slice(0, 3).join(' ')
            });
        }
        if (!created.length) return;
        setAttached(previous => [...previous, ...created]);
        setAttachmentAnnouncement(created.length === 1
            ? `Cargando ${created[0].label}.`
            : `Cargando ${created.length} archivos.`);
        created.forEach(readAttachmentFile);
        requestAnimationFrame(() => composerRef.current?.focus());
    }

    const handleFilesSelected = event => {
        addFiles(event.target.files);
        event.target.value = '';
    }

    const dictinaryPathType = {
        'reportOPS':'report',
        'reportOCS':'report',
        'reportDCS':'report',
        'reportFVS':'report',
        'reportCIS':'report',
        'reportTRS':'report',
        'reportBalance':'report',
        'reportKardex':'report',
        'reportProcesses':'report',
        'reportEficiency':'report',
        'reportBriefCases':'report',
        'reportCashBoxesClose':'report',
        'reportProcessInstanceHistorial':'report',
        'reportZjClicks':'report',
        'reportZjServices':'report',
        'reportZjClicksAudit':'report',
        'reportSales':'report',
        'reportAdvances':'report'
    }

    let chatAppInfo = {
        company_id:appInfo.company_id,
        user_id:appInfo.user_id,
        user_name:appInfo.user_name,
        typePlanAccount:appInfo.accountPlanType
    }

    const loadReportAttachment = async attachment => {
        patchAttachment(attachment.id, { status:'loading', error:undefined });
        try {
            const content = await getAttached(dictinaryPathType[attachment.name], attachment.name, chatAppInfo);
            patchAttachment(attachment.id, { status:'ready', content });
            setAttachmentAnnouncement(`${attachment.label} listo.`);
        } catch (error) {
            const message = error?.message || 'Inténtalo nuevamente.';
            patchAttachment(attachment.id, { status:'error', error:message });
            setAttachmentAnnouncement(`Error al adjuntar ${attachment.label}: ${message}`);
        }
    }

    const handleAddAttahced = (path, option)=>{
        setVisibleAddOptions(false);
        const id = `report:${path}`;
        if (attached.some(element => element.id === id)) return;
        const attachment = {
            id,
            name:path,
            label:option?.title || path,
            icon:option?.icon,
            kind:'report',
            type:dictinaryPathType[path],
            badge:'Informe',
            status:'loading'
        };
        setAttached(previous => [...previous, attachment]);
        loadReportAttachment(attachment);
    }

    const retryAttachment = attachment => {
        if (attachment.kind === 'report') loadReportAttachment(attachment);
        else if (attachment.file) readAttachmentFile(attachment);
    }

    const deleteAttached = id => {
        const deleted = attached.find(element => element.id === id);
        uploadControllersRef.current.get(id)?.abort();
        uploadControllersRef.current.delete(id);
        if (deleted?.preview) {
            URL.revokeObjectURL(deleted.preview);
            imagePreviewUrlsRef.current.delete(deleted.preview);
        }
        setAttached(previous => previous.filter(element => element.id !== id));
        if (deleted) setAttachmentAnnouncement(`${deleted.label} quitado.`);
        requestAnimationFrame(() => composerRef.current?.focus());
    }

    // Arrastrar y soltar sobre todo el panel. El contador evita parpadeos al
    // pasar por encima de elementos hijos (dragleave se dispara en cada uno).
    const handleDragEnter = event => {
        if (!hasDraggedFiles(event)) return;
        event.preventDefault();
        dragDepthRef.current += 1;
        setDragActive(true);
    }

    const handleDragOver = event => {
        if (!hasDraggedFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
    }

    const handleDragLeave = event => {
        if (!hasDraggedFiles(event)) return;
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragActive(false);
    }

    const handleDrop = event => {
        if (!hasDraggedFiles(event)) return;
        event.preventDefault();
        dragDepthRef.current = 0;
        setDragActive(false);
        addFiles(event.dataTransfer.files);
    }

    // Mismos informes que muestra la página de Informes (Reports.jsx), cada uno
    // solo si la empresa/rol tiene el módulo del que salen sus datos. Así no se
    // ofrece, p. ej., órdenes de producción donde no existe el módulo de procesos.
    const modules = userConfig?.access?.modules;
    const hasModule = key => modules?.[key]?.use === true;
    const reportCatalog = [
        {path:'reportTRS', title:'Transacciones (TR)', description:'Agrega el informe de transacciones', icon:'fa-magnifying-glass-chart', enabled:hasModule('contability')},
        {path:'reportProcesses', title:'Informe de procesos', description:'Agrega las instancias activas y pendientes', icon:'fa-diagram-project', enabled:hasModule('process')},
        {path:'reportBriefCases', title:'Informe de cartera', description:'Agrega el estado de cartera por tercero', icon:'fa-wallet', enabled:hasModule('facturation') || hasModule('treasury')},
        {path:'reportSales', title:'Informe de ventas', description:'Agrega las facturas de venta del mes en curso', icon:'fa-file-invoice-dollar', enabled:hasModule('facturation')},
        {path:'reportAdvances', title:'Saldos a favor', description:'Agrega los anticipos de tus terceros', icon:'fa-hand-holding-dollar', enabled:hasModule('treasury') || hasModule('facturation')},
        {path:'reportCashBoxesClose', title:'Informe de cierres de caja', description:'Agrega los cierres de caja', icon:'fa-cash-register', enabled:hasModule('facturation')},
        {path:'reportProcessInstanceHistorial', title:'Historial de procesos', description:'Agrega el historial de acciones', icon:'fa-clock-rotate-left', enabled:hasModule('process')},
        {path:'reportBalance', title:'Balance de prueba', description:'Agrega el balance contable', icon:'fa-scale-balanced', enabled:hasModule('contability')},
        ...(appConfig?.access?.services?.personalized?.['custom-modules']?.['z&j_clicksControl']?.access ? [
            {path:'reportZjClicks', title:'Informe de clicks', description:'Agrega el historial de clicks', icon:'fa-computer-mouse', enabled:true},
            {path:'reportZjServices', title:'Informe de servicios', description:'Agrega los movimientos de servicios', icon:'fa-screwdriver-wrench', enabled:true},
            {path:'reportZjClicksAudit', title:'Auditoría de clicks', description:'Agrega la auditoría de clicks', icon:'fa-clipboard-check', enabled:true}
        ] : [])
    ];
    const reportOptions = reportCatalog
        .filter(report => report.enabled)
        .map(({path, title, description, icon}) => ({key:path, title, description, icon, action:selected=>handleAddAttahced(path, selected)}));

    // Registros encontrados con «/texto»: se adjuntan tal como los devuelve la
    // búsqueda global (POST /search), sin volver a consultarlos.
    const addRecordAttachment = record => {
        setVisibleAddOptions(false);
        if (attached.some(element => element.id === record.id)) return;
        setAttached(previous => [...previous, {
            id:record.id,
            name:record.id,
            label:record.label,
            icon:record.icon,
            kind:'record',
            type:record.category,
            badge:record.badge,
            status:'ready',
            content:record.record
        }]);
        setAttachmentAnnouncement(`${record.label} adjuntado.`);
    }

    const addOptionGroups = [
        {
            title:'Archivos',
            options:[
                {title:'Imagen', description:'Adjunta imágenes PNG o JPG', icon:'fa-image', action:()=>loadFiles(true,IMAGE_ACCEPT)},
                {title:'Archivo', description:'Adjunta PDF, CSV, Markdown o imágenes (máx. 10 MB)', icon:'fa-paperclip', action:()=>loadFiles(true,ANY_ACCEPT)},
                {title:'Carpeta', description:'Adjunta los archivos compatibles de una carpeta', icon:'fa-folder-open', action:()=>{
                    folderInput.current.value = '';
                    folderInput.current.click();
                }}
            ]
        },
        {
            title:'Informes',
            options:reportOptions
        },
        {
            title:'Estadísticas',
            options:[
                {title:'Productividad de la empresa', description:'Indicadores generales de productividad', icon:'fa-chart-simple'},
                {title:'Eficiencia de procesos', description:'Indicadores de eficiencia operacional', icon:'fa-gauge-high'},
                {title:'Estadísticas de usuarios', description:'Indicadores de actividad por usuario', icon:'fa-users'}
            ]
        }
    ];

    const addQuery = getCommandQuery(searchVal, '/') ?? '';
    const agentQuery = getCommandQuery(searchVal, '@') ?? '';
    const recordQuery = visibleAddOptions ? addQuery.trim() : '';
    const searchRecords = RECORD_SEARCH_ENABLED && recordQuery.length >= MIN_RECORD_SEARCH_LENGTH;
    const searchGroups = searchRecords && recordSearch.query === recordQuery
        ? buildSearchGroups(recordSearch.results, addRecordAttachment)
        : [];
    const menuGroups = [...addOptionGroups, ...searchGroups];
    const filteredAddOptionGroups = AiAddHandler.filterGroups(menuGroups, addQuery);
    const filteredAgentOptions = AgentsSelector.filterOptions(agentOptions, agentQuery);

    useEffect(() => {
        if (!searchRecords || !appInfo?.company_id) return undefined;
        let current = true;
        setRecordSearch(previous => ({...previous, query:recordQuery, loading:true, error:''}));
        const timer = setTimeout(async () => {
            try {
                const response = await postInfo('/search', {
                    searchValue:recordQuery,
                    company_id:appInfo.company_id,
                    user_id:userInfo.user_id
                });
                if (current) setRecordSearch({query:recordQuery, results:Array.isArray(response) ? response : [], loading:false, error:''});
            } catch {
                if (current) setRecordSearch({query:recordQuery, results:[], loading:false, error:'No se pudo buscar en documentos, procesos y terceros.'});
            }
        }, RECORD_SEARCH_DEBOUNCE_MS);
        return () => {
            current = false;
            clearTimeout(timer);
        };
    }, [searchRecords, recordQuery, appInfo?.company_id, userInfo?.user_id]);

    const selectAddOption = option => {
        if (!option.action) return;
        setVisibleAddOptions(false);
        setSearchVal(previous => removeActiveCommand(previous, '/'));
        option.action(option);
        requestAnimationFrame(() => composerRef.current?.focus());
    };

    const handleComposerChange = value => {
        setSearchVal(value);
        setVisibleAddOptions(getCommandQuery(value, '/') != null);
        setVisibleAgentOptions(getCommandQuery(value, '@') != null);
    };

    const selectMentionedAgent = option => {
        setSelectedAgentId(option.value);
        setVisibleAgentOptions(false);
        setSearchVal(previous => removeActiveCommand(previous, '@'));
        requestAnimationFrame(() => composerRef.current?.focus());
    };

    const handleComposerKeyDown = event => {
        if (!visibleAddOptions && !visibleAgentOptions) return false;
        if (event.key === 'Escape') {
            event.preventDefault();
            setVisibleAddOptions(false);
            setVisibleAgentOptions(false);
            setSearchVal(previous => visibleAgentOptions
                ? removeActiveCommand(previous, '@')
                : removeActiveCommand(previous, '/')
            );
            return true;
        }
        if (event.key === 'Enter' && !event.shiftKey) {
            if (visibleAgentOptions) {
                const firstAgent = filteredAgentOptions[0];
                if (firstAgent) selectMentionedAgent(firstAgent);
                event.preventDefault();
                return true;
            }
            const firstOption = filteredAddOptionGroups
                .flatMap(group => group.options)
                .find(option => option.action);
            if (!firstOption) return true;
            event.preventDefault();
            selectAddOption(firstOption);
            return true;
        }
        return false;
    };

    const openAddOptions = () => {
        if (visibleAddOptions) {
            setVisibleAddOptions(false);
            setSearchVal(previous => removeActiveCommand(previous, '/'));
            return;
        }
        setSearchVal(previous => `${previous}${previous && !/\s$/.test(previous) ? ' ' : ''}/`);
        setVisibleAddOptions(true);
        setVisibleAgentOptions(false);
        requestAnimationFrame(() => composerRef.current?.focus());
    };

    useEffect(() => {
        if (!stickToBottomRef.current) return;
        const frame = requestAnimationFrame(() => {
            chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: 'smooth' });
        });
        return () => cancelAnimationFrame(frame);
    }, [chat]);

    const startNewConversation = (projectId = null) => {
        if (disabled || loadingConversation) return;
        setConversationId(null);
        setActiveProjectId(projectId);
        setConversationArchived(false);
        setChat([]);
        setActivePlan(null);
        uploadControllersRef.current.forEach(controller => controller.abort());
        uploadControllersRef.current.clear();
        imagePreviewUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
        imagePreviewUrlsRef.current.clear();
        setAttached([]);
        setSearchVal('');
        setVisibleChatsMenu(false);
    };

    const isEmpty = !loadingConversation && chat.length === 0;
    const trailCanvasRef = usePointerTrail({ active: visible && isEmpty, colorToken: '--descriptionText' });
    const activeProject = projects.find(project => String(project.id) === String(activeProjectId));
    const firstName = String(userInfo?.user_name ?? '').trim().split(/\s+/)[0];
    const agentSelector = (
        <AgentsSelector
            onChange={setSelectedAgentId}
            options={agentOptions}
            value={selectedAgentId}
            disabled={loading}
            showChevron={isEmpty}
        />
    );
    // El proyecto solo se elige antes del primer mensaje; después queda fijo.
    const projectLocked = Boolean(conversationId) || chat.length > 0 || loadingConversation;
    const projectIcon = <i className="fa-regular fa-folder" aria-hidden="true"/>;
    const projectOptions = [
        { value: '', text: 'Sin proyecto', children: projectIcon },
        ...projects.map(project => ({
            value: String(project.id), text: project.title, description: project.objective, children: projectIcon
        }))
    ];
    const projectSelector = (projectLocked ? activeProject : projects.length > 0) && (
        <AgentsSelector
            className="chatProjectSelector"
            label="Proyecto del chat"
            title={projectLocked ? 'El proyecto no se puede cambiar una vez iniciado el chat' : 'Proyecto del chat'}
            options={projectOptions}
            value={activeProject ? String(activeProject.id) : ''}
            onChange={value => setActiveProjectId(projects.find(project => String(project.id) === value)?.id ?? null)}
            disabled={projectLocked}
            showChevron={!projectLocked}
        />
    );
    const modelSelector = (
        <ChatAiDropdown
            label="Modelo de IA"
            value={selectedModelId}
            options={modelOptions}
            onChange={setSelectedModelId}
            hint={TIER_SHORT_LABELS[tier]}
            variant="inline"
        />
    );

    return(
        <div
            className={`ChatAi ${visible? 'appearChatAi':'desapearChatAi'} ${isEmpty ? 'chatAiEmpty' : ''}`}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            <canvas ref={trailCanvasRef} className="chatAiTrail" aria-hidden="true" />
            {!visible && homePreferencesTarget && createPortal(
                <>
                    <AgentsSelector
                        onChange={setSelectedAgentId}
                        options={agentOptions}
                        value={selectedAgentId}
                        disabled={loading}
                        showChevron
                    />
                    {modelSelector}
                </>,
                homePreferencesTarget
            )}
            <button
                ref={chatsMenuToggleRef}
                type="button"
                className="chatsAiMenuToggle"
                aria-label={visibleChatsMenu ? 'Ocultar menú de chats' : 'Mostrar menú de chats'}
                aria-expanded={visibleChatsMenu}
                aria-controls="chats-ai-menu"
                onClick={() => {
                    setHasOpenedChatsMenu(true);
                    setVisibleChatsMenu(value => !value);
                }}
            >
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <rect x="3.5" y="4" width="17" height="16" rx="2.5"/>
                    <path d="M9 4v16"/>
                </svg>
            </button>
            {hasOpenedChatsMenu && (
                <ChatsAiMenu
                    key={`${appInfo.company_id}-${userInfo.user_id}`}
                    ref={chatsMenuRef}
                    visible={visibleChatsMenu}
                    currentAgentId={selectedAgentId}
                    currentTier={tier}
                    currentModelId={selectedModelId}
                    conversations={conversations}
                    conversationId={conversationId}
                    loadingConversations={loadingConversations}
                    busy={disabled || loadingConversation}
                    onSelectConversation={selectConversation}
                    onUpdateConversation={manageConversation}
                    onDeleteConversation={confirmDeleteConversation}
                    onLoadArchived={loadArchivedConversations}
                    projects={projects}
                    activeProjectId={activeProjectId}
                    loadingProjects={loadingProjects}
                    projectError={projectError}
                    onSaveProject={saveProject}
                    onMoveConversation={moveConversation}
                    onNewProjectChat={startNewConversation}
                    onLoadProjectChats={loadProjectChats}
                    conversationRevision={conversationRevision}
                    agents={agentOptions}
                    tiers={AI_TIER_OPTIONS}
                    models={modelOptions}
                    onSelectModel={setSelectedModelId}
                    onNewChat={() => startNewConversation(activeProjectId)}
                    onSelectTier={setTier}
                    onClose={() => setVisibleChatsMenu(false)}
                />
            )}
            {loadingConversation && (
                <div className="chatConversationLoading" role="status" aria-live="polite" aria-busy="true">
                    <span className="chatConversationLoadingLabel">Cargando conversación…</span>
                    <div className="chatConversationSkeleton" aria-hidden="true">
                        <div className="chatSkeletonMessage chatSkeletonOwn"><span/><span/></div>
                        <div className="chatSkeletonMessage"><span/><span/><span/></div>
                        <div className="chatSkeletonMessage chatSkeletonOwn"><span/></div>
                        <div className="chatSkeletonMessage"><span/><span/></div>
                    </div>
                </div>
            )}
            {!loadingConversation && chat.length >0 && (
                <div className="chatScrollArea">
                    <div ref={chatScrollRef} onScroll={handleScroll} className="spaceChatAi">
                    <ChatActionsContext.Provider value={{ fillPrompt: value => {
                        setSearchVal(value);
                        composerRef.current?.focus();
                    } }}>
                        {chat.map((element,index)=>(
                            <ChatMessage
                                info={element}
                                key={element.message_id || index}
                                onRetry={(element.error || element.aborted)? retryLastPrompt:undefined}
                                onAnswerDocument={handleAnswerDocument}
                                onDecideAction={handleDecideAction}
                            />
                        ))}
                        {(activePlan || waitingFirstToken) && (
                            <div className="agentActivity">
                                <PlanSummary
                                    plan={activePlan?.plan}
                                    orchestrated={activePlan?.orchestrated}
                                    statuses={activePlan?.statuses}
                                    active={disabled}
                                    agentName={agentOptions.find(option => option.value === activePlan?.agentId)?.text || 'Asistente de SGA360'}
                                />
                                {waitingFirstToken && <TypingIndicator/>}
                            </div>
                        )}
                    </ChatActionsContext.Provider>
                    </div>
                    {showScrollDown && (
                        <button type="button" className="scrollDownChat" onClick={()=>scrollToBottom()} title="Ir al final">
                            <i className="fa-solid fa-arrow-down"/>
                        </button>
                    )}
                </div>
            )}
            {isEmpty && (
                <h2 className="chatAiWelcomeHeading">
                    {firstName ? `¿Qué sigue, ${firstName}?` : '¿Qué sigue?'}
                </h2>
            )}

            <div className={`chatAiInput ${chat.length >0 ? 'fullWidthChat':''}`}>
                {visibleAddOptions && (
                    <AiAddHandler
                        ref={addOptionsRef}
                        fitViewport={isEmpty}
                        groups={menuGroups}
                        searching={searchRecords && recordSearch.loading}
                        searchError={searchRecords ? recordSearch.error : ''}
                        query={addQuery}
                        onSelect={selectAddOption}
                    />
                )}
                {visibleAgentOptions && (
                    <AgentsSelector
                        popup
                        options={agentOptions}
                        value={selectedAgentId}
                        query={agentQuery}
                        onSelect={selectMentionedAgent}
                    />
                )}
                {conversationArchived && (
                    <div className="chatArchivedNotice" role="status">
                        <span>Esta conversación está archivada.</span>
                        <button type="button" disabled={disabled} onClick={async () => {
                            const conversation = { id: conversationId };
                            try { await manageConversation(conversation, { status: 'active' }); }
                            catch (error) { addNotification?.({ type: 'error', title: 'No se pudo desarchivar', description: error.message }); }
                        }}>Desarchivar para continuar</button>
                    </div>
                )}
                <ChatComposer
                    inputRef={composerRef}
                    value={searchVal}
                    onChange={handleComposerChange}
                    onKeyDown={handleComposerKeyDown}
                    onSubmit={sendAiPrompt}
                    disabled={disabled || loadingConversation || conversationArchived}
                    maxLength={MAX_PROMPT_CHARACTERS}
                    placeholder={isEmpty ? 'Describe una tarea o haz una pregunta' : 'Pregunta lo que necesites'}
                    attachments={attached}
                    onRemoveAttachment={deleteAttached}
                    onRetryAttachment={retryAttachment}
                    onPasteFiles={files => addFiles(files, { pasted:true })}
                    canSubmit={canSendPrompt}
                />
                <div className="toolsOptions">
                    {isEmpty
                        ? <button type="button" className="chatEmptyAddButton" aria-label="Agregar" onClick={openAddOptions}>
                            <i className="fa-solid fa-plus" aria-hidden="true"/>
                        </button>
                        : <ButtonMenu onClick={openAddOptions} noRotate={true} title={'Agregar'}><i className="fa-solid fa-plus"/></ButtonMenu>}
                    {!isEmpty && agentSelector}
                    {!isEmpty && projectSelector}
                    <div className="rightAlOptions">
                        {!isEmpty && modelSelector}
                        <button
                            type="button"
                            className="chatAiIconButton"
                            aria-label="Dictar por voz (próximamente)"
                            title="Dictar por voz (próximamente)"
                            onClick={() => addNotification({
                                title: 'Dictado por voz',
                                type: 'info',
                                description: 'El dictado por voz estará disponible pronto.'
                            })}
                        >
                            <i className="bi bi-mic" aria-hidden="true"/>
                        </button>
                        {loading
                            ? <button
                                type="button"
                                className="chatAiSendButton"
                                aria-label="Detener respuesta"
                                title="Detener"
                                onClick={stopStreaming}
                            ><i className="fa-solid fa-stop" aria-hidden="true"/></button>
                            : <button
                                type="button"
                                className="chatAiSendButton"
                                aria-label={hasPendingAttachments ? 'Esperando adjuntos' : 'Enviar mensaje'}
                                title={hasPendingAttachments ? 'Esperando adjuntos…' : 'Enviar'}
                                disabled={!canSendPrompt}
                                onClick={sendAiPrompt}
                            ><i className="fa-solid fa-arrow-up" aria-hidden="true"/></button>
                        }
                    </div>
                </div>
            </div>
            {isEmpty && (
                <div className="chatEmptyPreferences">
                    <div className="chatEmptyContext">
                        {agentSelector}
                        {projectSelector}
                    </div>
                    {modelSelector}
                </div>
            )}
            {isEmpty && (
                <div className="chatSuggestions" role="group" aria-label="Acciones sugeridas">
                    {SUGGESTIONS.map(suggestion => (
                        <button
                            type="button"
                            key={suggestion.text}
                            title={suggestion.text}
                            onClick={() => {
                                setSearchVal(suggestion.text);
                                composerRef.current?.focus();
                            }}
                        >
                            <i className={`fa-solid ${suggestion.icon}`} aria-hidden="true"/>
                            <span>{suggestion.text}</span>
                        </button>
                    ))}
                </div>
            )}
            {/* Fuera del panel desplegable: si se desmonta antes de que el
                usuario elija el archivo, el evento change nunca llega. */}
            <input type="file" hidden ref={fileInput} onChange={handleFilesSelected}/>
            <input type="file" hidden ref={folderInput} onChange={handleFilesSelected} webkitdirectory="" multiple/>
            {dragActive && (
                <div className="chatDropOverlay" aria-hidden="true">
                    <div>
                        <i className="fa-solid fa-cloud-arrow-up"/>
                        <strong>Suelta para adjuntar</strong>
                        <span>PDF, CSV, Markdown, PNG o JPG · máx. 10 MB</span>
                    </div>
                </div>
            )}
            <span className="srOnly" role="status" aria-live="polite">{attachmentAnnouncement}</span>
        </div>
    )
}
