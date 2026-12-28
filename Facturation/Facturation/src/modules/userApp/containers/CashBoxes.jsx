import { useEffect, useState } from "react";
import { BoldTitle } from "../components/BoldTitle";
import { DescriptionSpan } from "../components/DescriptionSpan";
import { SearchBar } from "../components/SearchBar";
import { SelectOptions } from "../components/SelectOptions";
import { ButtonMenu } from "../components/ButtonMenu";
import { CashBoxCard } from "../components/CashBoxCard";
import { moneyFormat, postInfo } from "../../../utils/functions";
import { useAlert, useAppInfo, useNotifications } from "../../../context/context";
import { TableCashBoxes } from "./TableCashBoxes";
import { CashRegisterReport } from "./reports/CashRegisterReport";
import './CashBoxes.css'
import { useNavigate, useParams } from "react-router-dom";
import { LoadingSpace } from "./LoadingSpace";

const shiftStatus = {
    open: { label: 'Abierta', type: 'success' },
    closed: { label: 'Cerrada', type: '' }
};

// "YYYY-MM-DDTHH:mm:ss" ya viene en hora de la compañía: solo se le da formato.
const formatLocalDate = (value) => value ? value.slice(0, 16).replace('T', ' ') : '—';

const toCashBoxRow = (cashBox) => ({
    ...cashBox,
    status_label: shiftStatus[cashBox.shift_status]?.label ?? 'Sin turnos',
    opening_label: formatLocalDate(cashBox.opening_time_local),
    closing_label: formatLocalDate(cashBox.closing_time_local)
        + (cashBox.closing_time_estimated ? ' (aprox.)' : '')
});

export function CashBoxes(){

    // requierement control
    const {appInfo,userInfo,userConfig} = useAppInfo();
    const navigate = useNavigate();
    const {popInAlert} = useAlert();
    const {addNotification} = useNotifications();
    const params = useParams();

    // control
    const [loading,setLoading] = useState(false);
    const [disabled,setDisabled] = useState(false);
    const [cashBoxes,setCashBoxes] = useState([]);
    const [searchValue,setSearchVal] = useState('');
    const [displayMode,setDisplayMode] = useState('grid')

    const getCashBoxes = async()=>{
        setDisabled(true);
        setLoading(true);
        let res = await postInfo('/facturation/getCashBoxes',{
            company_id:appInfo.company_id,
            allowedCashBoxes:userConfig.access.sections.cashBoxes.overAll ? undefined:userConfig.access.sections.cashBoxes.enabled
            //user_id:userInfo.user_id
        })
        if(res[0]){
            setCashBoxes(res[1].map(toCashBoxRow));
        }
        setLoading(false);
        setDisabled(false);
    }

    const handleNavigate = (path)=>{
        navigate(`/SGA_management/${params.company_key}/${params.user_key}/cashBoxes/${path}`);
    }

    useEffect(()=>{
        getCashBoxes();
    },[])

    // Mismo permiso por rol que da acceso a la sección: todas las cajas o solo las habilitadas.
    const canOperateCashBox = (cashBoxId)=>{
        const access = userConfig.access.sections.cashBoxes;
        return access.overAll === true
            || (access.enabled ?? []).some((id)=>String(id) === String(cashBoxId));
    };

    const toggleCashRegister = async(cashBox)=>{
        const closing = cashBox.shift_status === 'open';
        const errorTitle = `Error al ${closing ? 'cerrar' : 'abrir'} la caja ${cashBox.name}`;
        setLoading(true);
        try{
            const now = new Date();
            // opening_time se guarda en hora local, igual que en el detalle de la caja.
            const openingTime = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
            const res = closing
                ? await postInfo('/facturation/closeCashRegister',{
                    company_id:appInfo.company_id,
                    id:cashBox.shift_id
                })
                : await postInfo('/facturation/openCashRegister',{
                    company_id:appInfo.company_id,
                    cashBox_id:cashBox.id,
                    user_id:userInfo.user_id,
                    opening_time:openingTime
                });
            addNotification(res?.status
                ? {
                    type:'aproved',
                    title:`Se ${closing ? 'cerró' : 'abrió'} la caja ${cashBox.name}`,
                    description:`La caja ${cashBox.name} quedó ${closing ? 'cerrada' : 'abierta'}`
                }
                : {
                    type:'error',
                    title:errorTitle,
                    description:res?.message || 'No fue posible completar la operación'
                });
            await getCashBoxes();
        }catch{
            addNotification({ type:'error', title:errorTitle, description:'No fue posible conectar con el servidor' });
            setLoading(false);
        }
    };

    const search = searchValue.trim().toLocaleLowerCase('es-CO');
    const visibleCashBoxes = cashBoxes.filter((cashBox)=>(
        !search || `${cashBox.name} ${cashBox.responsable ?? ''}`.toLocaleLowerCase('es-CO').includes(search)
    ));

    const cashBoxOptions = (cashBox)=>[
        {
            text:'Ver detalle', icon:'bi bi-box-arrow-up-right',
            action:()=>handleNavigate(cashBox.id)
        },
        ...(canOperateCashBox(cashBox.id) ? [{
            text:cashBox.shift_status === 'open' ? 'Cerrar caja' : 'Abrir caja',
            icon:cashBox.shift_status === 'open' ? 'bi bi-lock' : 'bi bi-unlock',
            action:()=>toggleCashRegister(cashBox)
        }] : []),
        {
            text:'Informe del último turno', icon:'bi bi-file-earmark-text',
            disabled:cashBox.shift_id == null,
            action:()=>popInAlert(<CashRegisterReport shift_id={cashBox.shift_id}/>)
        }
    ];

    return (
        <div className="CashBoxes">
            <div className="headC">
                <BoldTitle text={'Cajas POS'}/>
                <DescriptionSpan text={'Administra las cajas POS de tu empresa'}/>
            </div>
            <div className="searchOptions">
                <SearchBar placeholder={'Buscar'} action={setSearchVal} />
                <SelectOptions title={'Filtro'} options={['ninguno']}/>
                <SelectOptions title={'Orden'} options={['Alfabetico','Fecha de Creación','Categoría']}/>
                <ButtonMenu noRotate={true} onClick={()=>{
                        setDisplayMode(displayMode == 'grid'? 'table':'grid')
                    }} title={displayMode == 'grid'? 'Ver como tabla':'Ver como tarjetas'}><i className={displayMode == 'grid'? 'fa-solid fa-border-all':'fa-solid fa-table-list'}/>
                </ButtonMenu>
            </div>
            {!loading && displayMode == 'grid' && (
                <div className="gridCashBoxes">
                    {visibleCashBoxes.map((element)=>(
                        <CashBoxCard
                            key={element.id}
                            info={{
                                name:element.name,
                                value:moneyFormat(element.collected_value ?? 0),
                                status:element.status_label,
                                statusType:shiftStatus[element.shift_status]?.type,
                                responsable:element.responsable
                            }}
                            options={cashBoxOptions(element)}
                            onClick={()=>handleNavigate(element.id)}
                        />
                    ))}
                </div>
            )}
            {!loading && displayMode == 'table' && (
                <TableCashBoxes
                    rows={cashBoxes}
                    searchValue={searchValue}
                    loading={loading}
                    onRowClick={(row)=>handleNavigate(row.id)}
                />
            )}
            {loading && (
                <LoadingSpace title={'Cargando cajas'} description={'Esto no debe tardar mucho...'}/>
            )}
        </div>
    )
}