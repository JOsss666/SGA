import { useEffect, useState } from "react"
import { useAlert, useAppInfo, useNotifications } from "../../../context/context";
import { moneyFormat, postInfo } from "../../../utils/functions";
import { useParams } from "react-router-dom";
import { BoldTitle } from "../components/BoldTitle";
import { DescriptionSpan } from "../components/DescriptionSpan";
import { PathLocation } from "../components/PathLocation";
import './CashBoxesDetail.css'
import { TagIndicator } from "../components/TagIndicator";
import { CashBoxesCloseReport } from "./reports/CashBoxesCloseReport";
import { LoadingSpace } from "./LoadingSpace";
import { CashRegisterReport } from "./reports/CashRegisterReport";

export function CashBoxesDeetail(){

    // requierements
    const params = useParams();
    const {popInAlert} = useAlert();
    const {addNotification} = useNotifications();
    const [info,setInfo] = useState({});
    const [lastRegister,setLastRegister] = useState({});
    const {appInfo,userConfig,userInfo} = useAppInfo();
    
    // Control
    const [loading,setLoading] = useState(true);
    const [disabled,setDisabled] = useState(false);

    // getters of info
    
    const getCashBoxInfo = async()=>{
        setDisabled(true);
        setLoading(true);
        let res = await postInfo('/facturation/getCashBoxes',{
            company_id:appInfo.company_id,
            id:params.cashBox_id
        })
        if(res[0]){
            setInfo(res[1][0]);
            getLastRegisterShift();
        }
        setLoading(false);
        setDisabled(false);
    }

    useEffect(()=>{
        getCashBoxInfo();
    },[])


    const getLastRegisterShift= async()=>{
        let res = await postInfo('/facturation/getRegisterShift',{
            company_id:appInfo.company_id,
            cashBox_id:params.cashBox_id,
            limit:1
        })
        if(res[0]){
            setLastRegister(res[1][0] ?? {});
        }
    };

        // Functions for controll the status od the cash register
        
        const openCashRegister = async()=>{
            if(lastRegister.status == 'open'){
                console.warn('Ya esta abierta una instancia')
                addNotification({
                    type:'error',
                    title:`Error al abrir la caja ${info.name}`,
                    description:`Ya hay una instancia abierta para ${info.name}`
                });
                return;
            }
            setDisabled(true);
            setLoading(true);
            const nowDate = new Date();
            const offset = nowDate.getTimezoneOffset() * 60000;
            const localISOTime = new Date(nowDate - offset).toISOString().slice(0, 19);
            let res = await postInfo('/facturation/openCashRegister',{
                company_id:appInfo.company_id,
                cashBox_id:params.cashBox_id,
                user_id:userInfo.user_id,
                opening_time:localISOTime
            })
            if(res.status === true){
                addNotification({
                    type:'aproved',
                    title:`Se abrio la caja ${info.name} exitosamente`,
                    description:`Se abrio correctamente la caja ${info.name}`
                })
            }else{
                addNotification({
                    type:'error',
                    title:`Error al abrir la caja ${info.name}`,
                    description:res?.message || `No fue posible abrir la caja ${info.name}`
                })
            }
            setLoading(false);
            setDisabled(false);
            getCashBoxInfo();
        }

        const closeCashRegister = async()=>{
            setDisabled(true);
            setLoading(true)
            let res = await postInfo('/facturation/closeCashRegister',{
                company_id:appInfo.company_id,
                id:lastRegister.id
            });
            if(res.status){
                addNotification({
                    type:'aproved',
                    title:`Se cerro la caja ${info.name} exitosamente`,
                    description:`Se cerro correctamente la caja ${info.name}`
                })
            }
            getCashBoxInfo();
            setLoading(false);
            setDisabled(false);
        }

        const generateReportCashRegister = ()=>{
            popInAlert(<CashRegisterReport shift_id={lastRegister.id} />);
        }

    // Mismo permiso por rol que da acceso a la sección: todas las cajas o solo las habilitadas.
    const access = userConfig.access.sections.cashBoxes;
    const canOperate = access.overAll === true
        || (access.enabled ?? []).some((id)=>String(id) === String(params.cashBox_id));
    const isOpen = lastRegister.status == 'open';
    const [openingDate, openingHour] = lastRegister.opening_time_local?.split('T') ?? [];

    const actions = [
        {
            title:'Abrir caja', action:openCashRegister, disabled:disabled || isOpen || !canOperate,
            img:'https://cdnmain.sga360.co/static/Gemini_Generated_Image_mjegonmjegonmjeg-2_nmyqul.webp'
        },
        {
            title:'Cerrar caja', action:closeCashRegister, disabled:disabled || !isOpen || !canOperate,
            img:'https://cdnmain.sga360.co/static/Gemini_Generated_Image_ddi13yddi13yddi1-2_cehfsk.webp'
        },
        {
            title:'Generar informe de cierre de caja', action:generateReportCashRegister, disabled:lastRegister.id == undefined,
            img:'https://cdnmain.sga360.co/static/Gemini_Generated_Image_8f3lkr8f3lkr8f3l-2_awzvoa.webp'
        }
    ];

    return(
        <div className="CashBoxesDeetail">
                {!loading && (<div className="CashBoxesDeetailC">
                    <div className="headS">
                        <PathLocation/>
                        <BoldTitle text={info.name}/>
                        <DescriptionSpan text={info.description}/>
                    </div>
                    <div className="optionsCashBox">
                        <div className="CashBoxOption lastShift">
                            {lastRegister.id != undefined ? (
                                <>
                                    <div className="lastShiftHead">
                                        <h5 className="TitleCard">Último turno</h5>
                                        <TagIndicator title={isOpen ? 'Abierta':'Cerrada'} type={isOpen ? 'success':''} icon={null}/>
                                    </div>
                                    <dl>
                                        <div><dt>Abrió</dt><dd title={lastRegister.responsable}>{lastRegister.responsable ?? '—'}</dd></div>
                                        <div><dt>Fecha y hora</dt><dd>{openingDate ? `${openingDate} ${openingHour.slice(0,5)}` : '—'}</dd></div>
                                        <div><dt>Saldo inicial</dt><dd>{moneyFormat(lastRegister.initialBalance)}</dd></div>
                                        <div><dt>Saldo final</dt><dd>{moneyFormat(lastRegister.expectedBalance)}</dd></div>
                                    </dl>
                                </>
                            ) : (
                                <span>No hay info disponible</span>
                            )}
                        </div>
                        {actions.map((option)=>(
                            <button type="button" key={option.title} className="CashBoxOption cashAction"
                                disabled={option.disabled} onClick={option.action}>
                                <img src={option.img} alt=""/>
                                <strong>{option.title}</strong>
                            </button>
                        ))}
                    </div>
                    <CashBoxesCloseReport cashBoxId={params.cashBox_id} cashBoxName={info.name}/>
                </div>)}
                {loading && (
                    <LoadingSpace title={'Cargando información de la caja'} description={'Esto no debe tardar mucho.'}/>
                )}
        </div>
    )
}
