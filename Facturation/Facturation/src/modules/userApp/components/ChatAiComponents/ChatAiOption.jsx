
import './ChatAiOption.css'

export function ChatAiOption({
    children,
    label,
    action,
    active
}){
    return(
        <button
            type="button"
            className={`ChatAiOption ${active ? 'activeChatAiOption' : ''}`}
            onClick={action}
            aria-pressed={active === undefined ? undefined : active}
            title={label}
        >
            {children}
            <span>{label}</span>
        </button>
    )
}
