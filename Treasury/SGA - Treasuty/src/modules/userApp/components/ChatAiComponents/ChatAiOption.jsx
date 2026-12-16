
import './ChatAiOption.css'

export function ChatAiOption({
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
