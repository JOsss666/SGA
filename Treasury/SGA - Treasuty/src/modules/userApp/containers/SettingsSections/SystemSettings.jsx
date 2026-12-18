
import { Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { useAppInfo } from "../../../../context/context"
import { SettingsGroup } from "../../components/SettingsGroup";

import './AccountSettings.css'
import { ElectronicFacturationSettingsControl } from "./ElectronicFacturationSettingsControl";
import { NoAccess } from "../NoAccess";
import { McpSettings } from "./McpSettings";

export function SystemSettings(){
    const navigate = useNavigate();
    const params= useParams();
    const {appInfo,appConfig} = useAppInfo();
    const now = new Date();
    const formatted = now.toLocaleString('es-CO');

    const handleNavigate = (path)=>{
        navigate(`/SGA_treasury/${params.company_key}/${params.user_key}/settings/System/${path}`)
    }

    const sec1 = [
        {text:'Información del sistema',path:'SystemInfo',value:'',type:'functionality',icon:<i className="fa-solid fa-circle-info"/>},
        {text:'Fecha y hora',path:'time',value:formatted,type:'functionality',icon:<i className="fa-solid fa-clock"/>},
        {text:'Idioma y región',path:'language',value:appInfo.country,type:'functionality',icon:<i className="fa-solid fa-earth-americas"/>},
        {text:'Actualización de software',path:'SoftwareUpdate',value:
            `${appConfig.system.software["version-name"]}    V_${appConfig.system.software["version"]}`,
            type:'system',icon:<i className="fa-solid fa-code"/>},
        {text:'Integraciones',path:'Devices',value:'',type:'functionality',icon:<i className="fa-solid fa-plug"/>},
        {text:'MCP',path:'mcp',value:'',type:'functionality',icon:<i className="bi bi-hdd-stack"/>},
        {text:'Automatizaciones',path:'ActivityRegister',value:'',type:'system',icon:<i className="fa-solid fa-robot"/>}
    ]

    const secF = [
        {text:'Facturación electrónica',path:'e_fact',value:'',type:'functionality',icon:<i className="fa-solid fa-plug"/>},
    ]

    const sec2 = [
        {text:'Mantenimiento',path:'BackUp',value:'Automatica',type:'system',icon:<i className="fa-solid fa-screwdriver-wrench"/>},
        {text:'Errores y estado de sistema',path:'AccessControl',value:'',type:'system',icon:<i className="fa-solid fa-bug"/>}
    ]

    return(
        <div className="AccountSettings">
            <Routes>
                <Route path="" element={
                    <>
                    <SettingsGroup options={sec1} onClick={handleNavigate}/>
                    <SettingsGroup options={secF} onClick={handleNavigate}/>
                    <SettingsGroup options={sec2}/>
                    </>
                }/>
                <Route path="mcp/*" element={<McpSettings/>}/>
                <Route path="e_fact/*" element={<ElectronicFacturationSettingsControl/>}/>
                <Route path="*" element={<NoAccess title={'Sección aún no disponible'} description={'Pronto habilitaremos esta sección'} noRedirect={true}/>}/>
            </Routes>
        </div>
    )
}
