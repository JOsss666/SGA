
import { forwardRef, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ButtonMenu } from '../components/ButtonMenu'
import './ChatAi.css'
import {getAttached, postInfo, formatDate, moneyFormat} from '../../../utils/functions'
import { AI_AGENTS, DOCUMENT_ACCEPTED_EXTENSIONS, DOCUMENT_MAX_BYTES, listAgents, listModels, streamAgentPrompt, readDocument, listConversations, createConversation, getConversationMessages } from '../../../services/aiPromptService';
import { useAiAssistant, useAppInfo, useNotifications } from '../../../context/context';
import { ChatMessage } from '../components/ChatMessage';
import { MainTitleAi } from '../components/ChatAiComponents/MainTitleAi';
import { ChatComposer } from '../components/ChatAiComponents/ChatComposer';
import { AiAddHandler } from '../components/ChatAiComponents/AiAddHandler';
import { AgentsSelector } from '../components/ChatAiComponents/AgentsSelector';
import { buildAiAttachmentContext } from '../components/ChatAiComponents/aiAttachmentContext';
import { ToolActivity, TypingIndicator } from '../components/ChatAiComponents/ToolActivity';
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
const getCommandQuery = (value, command) => value.match(new RegExp(`(?:^|\\s)\\${command}([^\\s@/]*)$`))?.[1] ?? null;
const removeActiveCommand = (value, command) => value.replace(new RegExp(`(?:^|\\s)\\${command}[^\\s@/]*$`), match => (
    match.startsWith(' ') ? ' ' : ''
));

const ATTACHMENTS_ONLY_PROMPT = 'Analiza los adjuntos.';

const SUGGESTIONS = [
    { text: '¿Cuántas facturas de venta van este mes?', icon: 'fa-file-invoice-dollar' },
    { text: 'Resume los documentos de compra del último trimestre', icon: 'fa-cart-shopping' },
    { text: 'Muéstrame el balance de cuentas con saldo', icon: 'fa-scale-balanced' },
    { text: '¿Qué órdenes de producción están abiertas?', icon: 'fa-diagram-project' }
];

// Avatar que mostraban los agentes en el selector antes del rediseño.
const AGENT_AVATAR_URL = 'https://cdnmain.sga360.co/static/Gemini_Generated_Image_fx4nzmfx4nzmfx4n-2_fizk0g.webp';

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


// Debe coincidir con DOCUMENT_MIME_BY_EXTENSION del backend (systemAIController).
const IMAGE_EXTENSIONS = Object.freeze(['png', 'jpg', 'jpeg']);
const IMAGE_ACCEPT = 'image/png,image/jpeg';
const ANY_ACCEPT = DOCUMENT_ACCEPTED_EXTENSIONS.map(extension => `.${extension}`).join(',');

const MIME_EXTENSION = { 'image/png': 'png', 'image/jpeg': 'jpg' };

const FILE_ICONS = {
    pdf: 'fa-file-pdf',
    csv: 'fa-file-csv',
    md: 'fa-file-lines',
    png: 'fa-file-image',
    jpg: 'fa-file-image',
    jpeg: 'fa-file-image'
};

const getExtension = name => (name?.includes('.') ? name.split('.').pop().toLowerCase() : '');

const getFileIcon = extension => FILE_ICONS[extension] || 'fa-file';

const formatFileSize = bytes => {
    if (!Number.isFinite(bytes)) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const getFileAttachmentId = file => `file:${file.name}:${file.size}:${file.lastModified}`;

/**
 * Valida un archivo antes de subirlo. Devuelve el motivo del rechazo o null.
 */
const validateAttachmentFile = file => {
    const extension = getExtension(file.name);
    if (!DOCUMENT_ACCEPTED_EXTENSIONS.includes(extension)) {
        return `«${file.name}» no es compatible. Usa ${DOCUMENT_ACCEPTED_EXTENSIONS.join(', ').toUpperCase()}.`;
    }
    if (file.size > DOCUMENT_MAX_BYTES) {
        return `«${file.name}» pesa ${formatFileSize(file.size)}; el máximo es ${formatFileSize(DOCUMENT_MAX_BYTES)}.`;
    }
    if (file.size === 0) return `«${file.name}» está vacío.`;
    return null;
};

/**
 * Las capturas pegadas llegan como "image.png" (o sin extensión). Se les da un
 * nombre único y legible para que no colisionen entre sí.
 */
const normalizePastedFile = (file, index = 0) => {
    const extension = getExtension(file.name) || MIME_EXTENSION[file.type];
    const isGeneric = !file.name || /^image\.\w+$/i.test(file.name) || !getExtension(file.name);
    if (!isGeneric || !extension) return file;
    const now = new Date();
    const stamp = [now.getHours(), now.getMinutes(), now.getSeconds()]
        .map(part => String(part).padStart(2, '0'))
        .join('');
    const suffix = index > 0 ? `-${index + 1}` : '';
    return new File([file], `captura-${stamp}${suffix}.${extension}`, {
        type: file.type,
        lastModified: Date.now() + index
    });
};

const hasDraggedFiles = event => Array.from(event.dataTransfer?.types || []).includes('Files');


// Mismas categorías y textos que SearchResultsPannel (búsqueda global), para
// que «/» liste los resultados con el mismo vocabulario.
const CATEGORY_INFO = {
    thirdParties: { title: 'Terceros', badge: 'Tercero', icon: 'fa-user' },
    documents: { title: 'Documentos', badge: 'Documento', icon: 'fa-file-lines' },
    electronicDocuments: { title: 'Documentos electrónicos', badge: 'Doc. electrónico', icon: 'fa-file-invoice' },
    processes: { title: 'Procesos', badge: 'Proceso', icon: 'fa-diagram-project' },
    transactions: { title: 'Transacciones', badge: 'Transacción', icon: 'fa-arrow-right-arrow-left' },
    accounts: { title: 'Cuentas', badge: 'Cuenta', icon: 'fa-book-bookmark' }
};

const CATEGORY_ORDER = ['thirdParties', 'documents', 'processes', 'electronicDocuments', 'transactions', 'accounts'];

const THIRD_PARTY_TYPES = {
    client: 'Cliente',
    supplier: 'Proveedor',
    employee: 'Empleado',
    contractor: 'Contratista',
    partner: 'Socio',
    other: 'Otro',
    both: 'Cliente y Proveedor'
};

const DOCUMENT_TYPES = {
    'Sell Invoice': 'Factura de venta',
    'Institutional Sell Invoice': 'Factura de venta institucional',
    'Purchase Invoice': 'Factura de compra',
    'Purchase Document': 'Documento de compra',
    'Purchase Order': 'Orden de compra',
    'Equivalent Purchase Document': 'Documento equivalente de compra',
    'Cash Recipt': 'Recibo de caja',
    'Client Order': 'Orden de cliente',
    'Credit Note': 'Nota crédito',
    'Debit Note': 'Nota débito',
    'Accounting Recipt': 'Comprobante contable',
    'Transaction': 'Transacción'
};

const joinText = (...parts) => parts
    .map(part => (part == null ? '' : String(part).trim()))
    .filter(Boolean)
    .join(' · ');

const personName = (names, lastNames) => `${names ?? ''} ${lastNames ?? ''}`.trim();
const money = value => (value == null || value === '' ? '' : `$ ${moneyFormat(value)}`);
const date = value => (value ? formatDate(value, true) : '');

const describeResult = (category, result) => {
    switch (category) {
        case 'thirdParties': return {
            title: personName(result.names, result.lastNames) || result.indentification_number,
            description: joinText(THIRD_PARTY_TYPES[result.type] ?? result.type, result.indentification_number, result.mail)
        };
        case 'documents': return {
            title: joinText(DOCUMENT_TYPES[result.document_type] ?? result.document_type, result.ownSerial ? `#${result.ownSerial}` : result.electronicNumber),
            description: joinText(personName(result.thirdPartyNames, result.thirdPartyLastNames), money(result.total), date(result.created_at), result.description)
        };
        case 'electronicDocuments': return {
            title: joinText(result.number, DOCUMENT_TYPES[result.document_type] ?? result.document_type),
            description: joinText(personName(result.thirdPartyNames, result.thirdPartyLastNames), result.ownSerial ? `#${result.ownSerial}` : '', date(result.created_at))
        };
        case 'processes': return {
            title: joinText(result.processCode, result.ownSerial ? `#${result.ownSerial}` : ''),
            description: joinText(personName(result.thirdPartyNames, result.thirdPartyLastNames), money(result.totalValue), date(result.created_at), result.processDescription)
        };
        case 'transactions': return {
            title: joinText(DOCUMENT_TYPES[result.doc_type] ?? result.doc_type, money(result.total)),
            description: joinText(result.conceptName, personName(result.thirdPartyNames, result.thirdPartyLastNames), date(result.doc_date ?? result.created_at))
        };
        case 'accounts': return {
            title: joinText(result.code, result.name),
            description: 'Cuenta contable'
        };
        default: return {
            title: result.name ?? result.description ?? String(result.id ?? ''),
            description: ''
        };
    }
};

/**
 * Convierte la respuesta de POST /search ([{title, results}]) en grupos del
 * menú «/». Cada opción adjunta el registro encontrado como contexto.
 */
const buildSearchGroups = (categories, onSelect) => (Array.isArray(categories) ? categories : [])
    .filter(category => CATEGORY_INFO[category?.title] && category.results?.length)
    .sort((a, b) => CATEGORY_ORDER.indexOf(a.title) - CATEGORY_ORDER.indexOf(b.title))
    .map(category => {
        const info = CATEGORY_INFO[category.title];
        return {
            title: info.title,
            remote: true,
            options: category.results.map((result, index) => {
                const { title, description } = describeResult(category.title, result);
                return {
                    key: `${category.title}:${result.id ?? index}`,
                    title: title || info.badge,
                    description,
                    icon: info.icon,
                    action: () => onSelect({
                        id: `record:${category.title}:${result.id ?? `${title}-${index}`}`,
                        label: title || info.badge,
                        badge: info.badge,
                        icon: info.icon,
                        category: category.title,
                        record: result
                    })
                };
            })
        };
    });



function ChatAiOption({
    children,
    label,
    action,
    active,
    disabled = false
}){
    return(
        <button
            type="button"
            className={`ChatAiOption ${active ? 'activeChatAiOption' : ''}`}
            onClick={action}
            disabled={disabled}
            aria-pressed={active === undefined ? undefined : active}
            title={label}
        >
            {children}
            <span>{label}</span>
        </button>
    )
}


function ChatAiDropdown({
    label,
    value,
    options = [],
    onChange,
    variant = 'default',
    hint = ''
}){
    const [open, setOpen] = useState(false);
    const [placement, setPlacement] = useState('bottom');
    const rootRef = useRef();
    const triggerRef = useRef();
    const menuRef = useRef();
    const optionRefs = useRef([]);
    const menuId = `chatAiDropdown-${useId().replaceAll(':', '')}`;
    const selectedOption = options.find(option => option.value === value) || options[0];

    useLayoutEffect(() => {
        if (!open) return undefined;

        const updatePlacement = () => {
            const trigger = triggerRef.current;
            const menu = menuRef.current;
            if (!trigger || !menu) return;

            const triggerRect = trigger.getBoundingClientRect();
            const menuHeight = menu.getBoundingClientRect().height;
            let clipTop = 0;
            let clipBottom = window.innerHeight;
            let ancestor = rootRef.current?.parentElement;

            while (ancestor && ancestor !== document.body) {
                const overflowY = window.getComputedStyle(ancestor).overflowY;
                if (['auto', 'scroll', 'hidden', 'clip'].includes(overflowY)) {
                    const bounds = ancestor.getBoundingClientRect();
                    const innerTop = bounds.top + ancestor.clientTop;
                    clipTop = Math.max(clipTop, innerTop);
                    clipBottom = Math.min(clipBottom, innerTop + ancestor.clientHeight);
                }
                ancestor = ancestor.parentElement;
            }

            const gap = 8;
            const spaceAbove = Math.max(0, triggerRect.top - clipTop);
            const spaceBelow = Math.max(0, clipBottom - triggerRect.bottom);
            const fitsAbove = spaceAbove >= menuHeight + gap;
            const fitsBelow = spaceBelow >= menuHeight + gap;

            if (fitsBelow || (!fitsAbove && spaceBelow >= spaceAbove)) {
                setPlacement('bottom');
            } else {
                setPlacement('top');
            }
        };

        updatePlacement();
        window.addEventListener('resize', updatePlacement);
        window.addEventListener('scroll', updatePlacement, true);

        const resizeObserver = typeof ResizeObserver === 'undefined'
            ? null
            : new ResizeObserver(updatePlacement);
        if (resizeObserver && triggerRef.current && menuRef.current) {
            resizeObserver.observe(triggerRef.current);
            resizeObserver.observe(menuRef.current);
        }

        return () => {
            window.removeEventListener('resize', updatePlacement);
            window.removeEventListener('scroll', updatePlacement, true);
            resizeObserver?.disconnect();
        };
    }, [open, options.length, selectedOption?.value]);

    useEffect(() => {
        if (!open) return undefined;

        const closeOnOutsideClick = event => {
            if (!rootRef.current?.contains(event.target)) setOpen(false);
        };
        document.addEventListener('pointerdown', closeOnOutsideClick);
        optionRefs.current[options.findIndex(option => option.value === selectedOption?.value)]?.focus();

        return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
    }, [open, options, selectedOption?.value]);

    const focusOption = index => {
        const count = options.length;
        if (!count) return;
        const nextIndex = (index + count) % count;
        optionRefs.current[nextIndex]?.focus();
    };

    const handleMenuKeyDown = event => {
        const currentIndex = optionRefs.current.indexOf(document.activeElement);
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            triggerRef.current?.focus();
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            focusOption(currentIndex + 1);
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            focusOption(currentIndex - 1);
        } else if (event.key === 'Home') {
            event.preventDefault();
            focusOption(0);
        } else if (event.key === 'End') {
            event.preventDefault();
            focusOption(options.length - 1);
        }
    };

    const selectOption = option => {
        onChange?.(option.value);
        setOpen(false);
        requestAnimationFrame(() => triggerRef.current?.focus());
    };

    if (!selectedOption) return null;

    return(
        <div className={`chatAiDropdown ${variant === 'compact' ? 'compactChatAiDropdown' : ''} ${variant === 'inline' ? 'inlineChatAiDropdown' : ''}`} ref={rootRef}>
            <span className="chatAiDropdownLabel">{label}</span>
            <button
                ref={triggerRef}
                type="button"
                className="chatAiDropdownTrigger"
                aria-label={`${label}: ${selectedOption.text}${hint ? ` · ${hint}` : ''}`}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={menuId}
                onClick={() => setOpen(current => !current)}
                onKeyDown={event => {
                    if (event.key === 'ArrowDown' && !open) {
                        event.preventDefault();
                        setOpen(true);
                    }
                }}
            >
                <span className="chatAiDropdownSelected">
                    {selectedOption.image
                        ? <img className={`chatAiDropdownImage ${selectedOption.imageVariant === 'logo' ? 'chatAiDropdownLogo' : ''}`} src={selectedOption.image} alt="" aria-hidden="true"/>
                        : selectedOption.icon && <i className={`fa-solid ${selectedOption.icon}`} aria-hidden="true"/>}
                    <span className="chatAiDropdownSelectedCopy">
                        <strong>{selectedOption.text}</strong>
                        {hint && <span className="chatAiDropdownHint">{hint}</span>}
                    </span>
                </span>
                <i className={`fa-solid ${open ? 'fa-chevron-up' : 'fa-chevron-down'} chatAiDropdownChevron`} aria-hidden="true"/>
            </button>

            {open && (
                <div
                    ref={menuRef}
                    id={menuId}
                    className={`chatAiDropdownOptions ${placement === 'top' ? 'chatAiDropdownOptionsTop' : ''}`}
                    role="menu"
                    aria-label={label}
                    onKeyDown={handleMenuKeyDown}
                >
                    {options.map((option, index) => {
                        const isSelected = option.value === selectedOption.value;
                        return (
                            <button
                                ref={node => { optionRefs.current[index] = node; }}
                                key={option.value}
                                type="button"
                                className={`chatAiDropdownOption ${isSelected ? 'selectedChatAiDropdownOption' : ''}`}
                                role="menuitemradio"
                                aria-checked={isSelected}
                                onClick={() => selectOption(option)}
                            >
                                {option.image
                                    ? <img className={`chatAiDropdownImage ${option.imageVariant === 'logo' ? 'chatAiDropdownLogo' : ''}`} src={option.image} alt="" aria-hidden="true"/>
                                    : option.icon && <i className={`fa-solid ${option.icon}`} aria-hidden="true"/>}
                                <span className="chatAiDropdownOptionCopy">
                                    <strong>{option.text}</strong>
                                    {option.description && <small>{option.description}</small>}
                                </span>
                                {isSelected && <i className="fa-solid fa-check chatAiDropdownCheck" aria-hidden="true"/>}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}


const ChatsAiMenu = forwardRef(function ChatsAiMenu({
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

export function ChatAi({visible}){
    const {
        chat,
        addMessage,
        setChat,
        setUsedTokens,
        loading,
        setLoading,
        startAiTask,
        updateAiTask,
        completeAiTask,
        failAiTask,
        cancelAiTask
    } = useAiAssistant();
    const {addNotification} = useNotifications();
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
    const [visibleAddOptions,setVisibleAddOptions] = useState(false);
    const [visibleAgentOptions,setVisibleAgentOptions] = useState(false);
    const [disabled,setDisable] = useState(false);
    const [attached,setAttached] = useState([]);
    const [dragActive,setDragActive] = useState(false);
    const [attachmentAnnouncement,setAttachmentAnnouncement] = useState('');
    const [recordSearch,setRecordSearch] = useState({query:'', results:[], loading:false, error:''});
    const [toolActivities,setToolActivities] = useState([]);
    const [waitingFirstToken,setWaitingFirstToken] = useState(false);
    const [showScrollDown,setShowScrollDown] = useState(false);
    const [selectedAgentId,setSelectedAgentId] = useState(AI_AGENTS.GENERAL_ASSISTANT);
    const [agentOptions,setAgentOptions] = useState([DEFAULT_AGENT_OPTION]);
    const [tier,setTier] = useState('low-consume');
    const [selectedModelId,setSelectedModelId] = useState('');
    const [modelOptions,setModelOptions] = useState([AUTO_MODEL_OPTION]);
    const [conversations,setConversations] = useState([]);
    const [conversationId,setConversationId] = useState(null);
    const [loadingConversations,setLoadingConversations] = useState(false);
    const [loadingConversation,setLoadingConversation] = useState(false);

    // Search Options
    const [searchVal,setSearchVal] = useState('');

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
                || chatsMenuToggleRef.current?.contains(event.target);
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
                    setAgentOptions(options);
                    setSelectedAgentId(current => (
                        options.some(option => option.value === current)
                            ? current
                            : options[0].value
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
        if (!appInfo.company_id) return;
        let active = true;
        setConversationId(null);
        setChat([]);
        setLoadingConversations(true);
        listConversations({ companyId: appInfo.company_id }).then(rows => {
            if (active) setConversations(Array.isArray(rows) ? rows : []);
        }).catch(error => {
            if (active) addNotificationRef.current?.({ type:'error', title:'No se pudieron cargar los chats', description:error.message });
        }).finally(() => { if (active) setLoadingConversations(false); });
        return () => { active = false; };
    }, [appInfo.company_id, userInfo.user_id, setChat]);

    const selectConversation = async selectedId => {
        if (disabled || loadingConversation) return;
        setLoadingConversation(true);
        setVisibleChatsMenu(false);
        try {
            const rows = await getConversationMessages({ companyId: appInfo.company_id, conversationId: selectedId });
            setChat(rows.map(message => ({
                message_id: `saved-${message.id}`,
                text: message.content,
                user_id: message.role === 'assistant' ? 0 : userInfo.user_id,
                user_name: message.role === 'assistant' ? 'Asistente AI' : userInfo.user_name,
                markdown: message.role === 'assistant',
                error: message.status === 'failed',
                aborted: message.status === 'cancelled'
            })));
            setConversationId(selectedId);
            setToolActivities([]);
            setVisibleChatsMenu(false);
        } catch (error) {
            addNotification?.({ type:'error', title:'No se pudo abrir el chat', description:error.message });
        } finally { setLoadingConversation(false); }
    };

    const buildHistory = (conversation)=> conversation
        .filter(message => typeof message.text === 'string' && message.text.trim() && !message.error)
        .map(message => ({
            role: message.user_id === 0 ? 'assistant' : 'user',
            content: stripAgentDebugMarker(message.text).trim()
        }))
        .filter(message => message.content)
        .slice(-MAX_HISTORY_MESSAGES);

    const runPrompt = async(prompt, priorChat, promptAttachments = [])=>{
        const trimmed = (prompt || '').trim();
        if (!trimmed || disabled) return;

        const controller = new AbortController();
        abortRef.current = controller;
        setDisable(true);
        startAiTask({
            task:trimmed,
            process:selectedAgentId
        });
        setToolActivities([]);
        setWaitingFirstToken(true);

        const history = buildHistory(priorChat);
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
            const context = buildAiAttachmentContext({
                attachments:promptAttachments,
                prompt:trimmed,
                maxInputCharacters:MAX_PROMPT_CHARACTERS
            });
            let activeConversationId = conversationId;
            if (!activeConversationId) {
                const created = await createConversation({ companyId: appInfo.company_id, title: trimmed.split('\n')[0].slice(0, 72) });
                activeConversationId = created.id;
                setConversationId(activeConversationId);
                setConversations(current => [created, ...current]);
            }
            const result = await streamAgentPrompt({
                target: selectedAgentId,
                conversationId: activeConversationId,
                content: `${trimmed}${context}`,
                history,
                tier,
                model: selectedModelId || undefined,
                companyId: appInfo.company_id,
                signal: controller.signal,
                onDelta: chunk => {
                    setWaitingFirstToken(false);
                    setChat(previous => previous.map(message =>
                        message.message_id === responseMessageId
                            ? { ...message, text: `${message.text || ''}${chunk}` }
                            : message
                    ));
                },
                onTool: ({ name }) => {
                    setWaitingFirstToken(false);
                    updateAiTask({process:name});
                    setToolActivities(previous => [
                        ...previous,
                        { id: `${name}-${previous.length}`, name, status: 'running' }
                    ]);
                },
                onToolResult: ({ name, total_count }) => {
                    updateAiTask({process:selectedAgentId});
                    setToolActivities(previous => {
                        const index = previous.findLastIndex(
                            activity => activity.name === name && activity.status === 'running'
                        );
                        if (index === -1) return previous;
                        const next = [...previous];
                        next[index] = { ...next[index], status: 'done', total_count };
                        return next;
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
            patchResponse({ streaming: false, error: true });
            failAiTask(error);
            addNotification?.({
                title: 'Error del asistente',
                type: 'error',
                description: error.message || 'Error al consultar el agente de IA.'
            });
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
    const canSendPrompt = !disabled && !loadingConversation
        && !hasPendingAttachments
        && (searchVal.trim().length > 0 || readyAttachments.length > 0);

    const sendAiPrompt = async()=>{
        if (!canSendPrompt) {
            if (hasPendingAttachments) {
                setAttachmentAnnouncement('Espera a que terminen de cargar los adjuntos.');
            }
            return;
        }
        const prompt = searchVal.trim() || ATTACHMENTS_ONLY_PROMPT;
        const priorChat = chat;
        const promptAttachments = readyAttachments;
        addMessage({
            text: prompt,
            user_id: userInfo.user_id,
            // Sin el File original: el mensaje solo necesita datos de vista y contenido.
            attachments: promptAttachments.map(attachment => ({ ...attachment, file: undefined }))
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
        await runPrompt(prompt, priorChat, promptAttachments);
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
    const searchRecords = recordQuery.length >= MIN_RECORD_SEARCH_LENGTH;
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

    const startNewConversation = () => {
        if (disabled || loadingConversation) return;
        setConversationId(null);
        setChat([]);
        setToolActivities([]);
        uploadControllersRef.current.forEach(controller => controller.abort());
        uploadControllersRef.current.clear();
        imagePreviewUrlsRef.current.forEach(url => URL.revokeObjectURL(url));
        imagePreviewUrlsRef.current.clear();
        setAttached([]);
        setSearchVal('');
        setVisibleChatsMenu(false);
    };

    return(
        <div
            className={`ChatAi ${visible? 'appearChatAi':'desapearChatAi'}`}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            <button
                ref={chatsMenuToggleRef}
                type="button"
                className="chatsAiMenuToggle"
                aria-label={visibleChatsMenu ? 'Ocultar menú de chats' : 'Mostrar menú de chats'}
                aria-expanded={visibleChatsMenu}
                aria-controls="chats-ai-menu"
                onClick={() => setVisibleChatsMenu(value => !value)}
            >
                <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <rect x="3.5" y="4" width="17" height="16" rx="2.5"/>
                    <path d="M9 4v16"/>
                </svg>
            </button>
            {visibleChatsMenu && (
                <ChatsAiMenu
                    ref={chatsMenuRef}
                    currentAgentId={selectedAgentId}
                    currentTier={tier}
                    currentModelId={selectedModelId}
                    conversations={conversations}
                    conversationId={conversationId}
                    loadingConversations={loadingConversations}
                    busy={disabled || loadingConversation}
                    onSelectConversation={selectConversation}
                    agents={agentOptions}
                    tiers={AI_TIER_OPTIONS}
                    models={modelOptions}
                    onSelectModel={setSelectedModelId}
                    onNewChat={startNewConversation}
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
                            />
                        ))}
                        {(toolActivities.length > 0 || waitingFirstToken) && (
                            <div className="agentActivity">
                                <ToolActivity activities={toolActivities}/>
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
            {!loadingConversation && chat.length == 0 && (
                <div className={`noChatIMg`}>
                    <img src="https://cdnmain.sga360.co/static/ChatGPT_Image_29_sept_2025_16_21_31_shjyfv.webp" alt="" />
                    <div className="mainChatWelcome">
                        <span>😎 Hola {userInfo.user_name}</span>
                        <MainTitleAi text={`¿ Listo para empezar ?`}/>
                        <div className="chatSuggestions">
                            {SUGGESTIONS.map(suggestion => (
                                <button
                                    type="button"
                                    key={suggestion.text}
                                    onClick={()=>{
                                        setSearchVal(suggestion.text);
                                        composerRef.current?.focus();
                                    }}
                                >
                                    <i className={`fa-solid ${suggestion.icon}`}/>
                                    {suggestion.text}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            <div className={`chatAiInput ${chat.length >0 ? 'fullWidthChat':''}`}>
                {visibleAddOptions && (
                    <AiAddHandler
                        ref={addOptionsRef}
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
                <ChatComposer
                    inputRef={composerRef}
                    value={searchVal}
                    onChange={handleComposerChange}
                    onKeyDown={handleComposerKeyDown}
                    onSubmit={sendAiPrompt}
                    disabled={disabled || loadingConversation}
                    maxLength={MAX_PROMPT_CHARACTERS}
                    placeholder={'Pregunta lo que necesites'}
                    attachments={attached}
                    onRemoveAttachment={deleteAttached}
                    onRetryAttachment={retryAttachment}
                    onPasteFiles={files => addFiles(files, { pasted:true })}
                    canSubmit={canSendPrompt}
                />
                <div className="toolsOptions">
                    <ButtonMenu onClick={openAddOptions} noRotate={true} title={'Agregar'}><i className="fa-solid fa-plus"/></ButtonMenu>
                    <AgentsSelector
                        onChange={setSelectedAgentId}
                        options={agentOptions}
                        value={selectedAgentId}
                        disabled={loading}
                    />
                    <div className="rightAlOptions">
                        <ChatAiDropdown
                            label="Modelo de IA"
                            value={selectedModelId}
                            options={modelOptions}
                            onChange={setSelectedModelId}
                            hint={TIER_SHORT_LABELS[tier]}
                            variant="inline"
                        />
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
