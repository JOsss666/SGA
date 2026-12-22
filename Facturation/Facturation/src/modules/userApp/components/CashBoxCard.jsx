import './CashBoxCard.css'
import { TagIndicator } from './TagIndicator'
import { ChatAiOption } from './ChatAiComponents/ChatAiOption'

export function CashBoxCard({
    info = {
        name:'',
        responsable:'',
        value:'',
        status:'',
        statusType:'',
    },
    options = [],
    onClick
}){
    return(
        <div className="CashBoxCard">
            {/* Capa clicable hermana del menú: evita anidar botones. */}
            <button type="button" className="openCard" onClick={onClick} aria-label={`Abrir ${info.name}`}/>
            <div className="contentCard">
                <h4 title={info.name}>{info.name}</h4>
                <strong>{info.value}</strong>
                <div className="statusTags">
                    <TagIndicator title={info.status} type={info.statusType} icon={`bi ${info.status == 'Abierta' ? 'bi-unlock-fill':'bi-lock-fill'}`} />
                    {info.responsable && (
                        <TagIndicator desc={info.responsable} title={info.responsable} icon="bi bi-person"/>
                    )}
                </div>
            </div>
            <ChatAiOption label={info.name} options={options} triggerOnly triggerIcon="fa-solid fa-ellipsis-vertical"/>
        </div>
    )
}
