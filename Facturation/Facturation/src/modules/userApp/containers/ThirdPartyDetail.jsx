import { useEffect, useState } from 'react'
import { BoldTitle } from '../components/BoldTitle'
import { ButtonMenu } from '../components/ButtonMenu'
import { CardRankingAnalytics } from '../components/CardRankingAnalytics'
import { TagIndicator } from '../components/TagIndicator'
import './ThirdPartyDetail.css'
import { FormNewUser } from './forms/FormNewUser'
import { GeneralInfo } from './ThirdPartiesDetailsSections/GeneralInfo'
import { ComercialInfo } from './ThirdPartiesDetailsSections/ComercialInfo'
import { postInfo } from '../../../utils/functions'
import { useParams } from 'react-router-dom'
import { useAppInfo, useNotifications } from '../../../context/context'
import { LoadingSpace } from './LoadingSpace'
import { TaxInfo } from './ThirdPartiesDetailsSections/TaxInfo'
import { RetentionsInfo } from './ThirdPartiesDetailsSections/RetentionsInfo'
import { AttachedDocuments } from './ThirdPartiesDetailsSections/AttachedDocuments'
import { PathLocation } from '../components/PathLocation'
import { PortalUsers } from './ThirdPartiesDetailsSections/PortalUsers'

export function ThirdPartyDetail(){

    // dependencias
    const params = useParams();
    const {appInfo} = useAppInfo();
    const {addNotification} = useNotifications();

    // Copia un dato de contacto del tercero al portapapeles y notifica el resultado
    const copyContactToClipboard = async(value,label)=>{
        if(value == undefined || value == null || `${value}`.trim() == ''){
            addNotification({
                type:'error',
                title:`${label} no disponible`,
                description:`Este tercero no tiene un ${label.toLowerCase()} registrado.`
            });
            return;
        }
        try{
            await navigator.clipboard.writeText(`${value}`);
            addNotification({
                type:'aproved',
                title:`${label} copiado exitosamente`,
                description:`${value}`
            });
        }catch(error){
            addNotification({
                type:'error',
                title:`No fue posible copiar el ${label.toLowerCase()}`,
                description:error?.message ?? 'Intenta nuevamente.'
            });
        }
    }

    // control 
    const [loading,setLoading] = useState(false);
    const [disabled,setDisabled] = useState(false);
    const [thirdPartyInfo,setThirdPartyInfo] = useState({})
    const [actualSection,setActualSection] = useState(0)

    const menuSections = [
        "Información General",
        "Información Comercial",
        "Infrmación Tributaria",
        "Retenciones",
        "Documentos Adjuntos",
        "Actividad",
        "Usuarios del portal"
    ]

    const dictionaryWords = {
        supplier:'Proveedor',
        client:'Cliente',
        employee:'Empleado',
        contractor:'Contratista',
        partner:'Socio',
        other:'Otro'
    }

    // información

    const getThirdPartyInfo = async()=>{
        setDisabled(true);
        setLoading(true)
        let res = await postInfo('/getThirdParties',{
            company_id:appInfo.company_id,
            comercialInfo:true,
            id:params.thirdparty_id,
        });
        console.log(res);
        if(res[0]){
            setThirdPartyInfo(res[1][0])
        }
        setLoading(false)
        setDisabled(false)
    }

    useEffect(()=>{
        getThirdPartyInfo();
    },[])


    return(
        <div className="ThirdPartyDetail">
            <div className="headerThirdParty">
                <div className="bgImage">
                    <PathLocation/>
                    <img className='bgImgTag' src="https://i.pinimg.com/1200x/d9/b1/a1/d9b1a1416f466987cc2491c8ce5f83a3.jpg" alt="" />
                    <div className="userCard">
                        <img
                            src={thirdPartyInfo.userPhoto ?? thirdPartyInfo.img ?? 'https://cdnmain.sga360.co/static/noUserImg_p817rb.webp'}
                            onError={(e)=>{ e.currentTarget.src = 'https://cdnmain.sga360.co/static/noUserImg_p817rb.webp' }}
                            alt={thirdPartyInfo.names ?? 'Foto del tercero'}
                        />
                        <BoldTitle text={thirdPartyInfo.names}/>
                        <div className="RelationThirdPartyC">
                            <h5>{dictionaryWords[thirdPartyInfo.type]}</h5>
                        </div>
                    </div>
                </div>
                <div className="scoreAndContact">
                    <div className="scoreContainer">
                        <CardRankingAnalytics value={10} title={'Documentos'} icon={<i className="fa-regular fa-file"/>}/>
                        <CardRankingAnalytics value={10} title={'Transacciones'} icon={<i className="fa-regular fa-file"/>}/>
                        <CardRankingAnalytics value={10} title={'Posición'} icon={<i className="fa-regular fa-file"/>}/>
                    </div>
                    <div className="contactContainer">
                        <ButtonMenu title={'Correo'} onClick={()=>copyContactToClipboard(thirdPartyInfo.mail,'Correo')} children={<i className="bi bi-envelope"/>}/>
                        <ButtonMenu title={'Telefono'} onClick={()=>copyContactToClipboard(thirdPartyInfo.phone,'Número')} children={<i className="bi bi-telephone"/>}/>
                        <ButtonMenu title={'Compartir'} children={<i className="fa-solid fa-share-nodes"/>}/>
                        <ButtonMenu title={'Eliminar'} children={<i className="fa-solid fa-trash-can"/>}/>
                    </div>
                </div>
                <div className="bodyThirdPartyDetails">
                    <div className="menuSectionBody">
                        {menuSections.map((element,index)=>(
                            <h4 onClick={()=>{
                                setActualSection(index)
                            }} className={index == actualSection? 'selectedSecMenu':''} key={index}>{element}</h4>
                        ))}
                        <div className="selectedIndicator" style={{left:`${((actualSection/menuSections.length)*100)}%`}}/>
                    </div>
                    <div className="contentSection">
                        {/* Usuarios del portal ya se identifica con la pestaña. */}
                        {actualSection != 6 && <BoldTitle text={`${menuSections[actualSection]}`}/>}
                        <div className="variableContent">
                            {!loading && actualSection == 0 && (
                                <GeneralInfo info={thirdPartyInfo} reloadFun={getThirdPartyInfo}/>
                            )}
                            {!loading && actualSection == 1 && (
                                <ComercialInfo info={thirdPartyInfo} reloadFun={getThirdPartyInfo}/>
                            )}
                            {!loading && actualSection == 2 && (
                                <TaxInfo info={thirdPartyInfo} reloadFun={getThirdPartyInfo}/>
                            )}
                            {!loading && actualSection == 3 && (
                                <RetentionsInfo info={thirdPartyInfo} reloadFun={getThirdPartyInfo}/>
                            )}
                            {!loading && actualSection == 4 && (
                                <AttachedDocuments info={thirdPartyInfo} reloadFun={getThirdPartyInfo}/>
                            )}
                            {!loading && actualSection == 6 && thirdPartyInfo.id != undefined && (
                                <PortalUsers info={thirdPartyInfo}/>
                            )}
                            {loading && (
                                <LoadingSpace title={'Cargando información del tercero'} description={'Esto no debe tardar mucho...'}/>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    )
}
