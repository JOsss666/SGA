import { useCallback, useEffect, useState } from "react"
import { getInfo, postInfo } from "../../../../utils/functions";
import { useAppInfo, useNotifications } from "../../../../context/context";
import { BoldTitle } from "../../components/BoldTitle";
import { DescriptionSpan } from "../../components/DescriptionSpan";
import { FormButton } from "../../components/FormButton";
import { TagIndicator } from "../../components/TagIndicator";
import { KeyRow } from "../../components/KeyRow";
import { McpClaudeGuide } from "@appGuides/mcp/McpClaudeGuide";
import './McpSettings.css'

const BASE = '/api/mcp/v1/settings';
const STATUS_LABELS = {
    active:{text:'Activo', type:'active'},
    suspended:{text:'Suspendido', type:'suspended'},
    revoked:{text:'Revocado', type:'disabled'}
};

export function McpSettings(){

    const {appInfo} = useAppInfo();
    const {addNotification} = useNotifications();
    const [overview,setOverview] = useState(null);
    const [confirming,setConfirming] = useState(false);
    const [busy,setBusy] = useState(false);

    const notifyError = (error)=>addNotification({
        type:'error',
        title:'Conexión MCP',
        description:error?.error?.message || error?.message || 'No fue posible completar la operación.'
    });

    const load = useCallback(async()=>{
        if(!appInfo?.company_id) return;
        try{
            const res = await getInfo(`${BASE}/`,{companyId:appInfo.company_id});
            setOverview(res.data);
        }catch(error){
            notifyError(error);
        }
    },[appInfo?.company_id]);

    useEffect(()=>{ load(); },[load]);

    // El backend guarda la llave cifrada y la devuelve en el overview, así que
    // la conexión se conserva al refrescar.
    const connection = overview?.connection;
    const client = overview?.client;
    const configured = Boolean(overview?.configured);
    const active = client?.status === 'active';

    const generateConnection = async()=>{
        // Si ya hay credenciales, generar una nueva llave desconecta la anterior:
        // se pide una segunda pulsación para confirmar.
        if(configured && !confirming){
            setConfirming(true);
            return;
        }
        setConfirming(false);
        setBusy(true);
        try{
            const res = await postInfo(`${BASE}/connection`,{company_id:appInfo.company_id});
            const generated = res.data.connection;
            setOverview(prev=>prev ? {...prev, connection:generated} : prev);
            addNotification({type:'aproved',title:'Conexión MCP generada',description:'Configúrala en Claude Code o Codex siguiendo la guía de esta pantalla.'});
            await load();
        }catch(error){
            notifyError(error);
        }finally{
            setBusy(false);
        }
    }

    // Mensaje para pegar en una sesión de la app Claude Code: Claude ejecuta el
    // registro por el usuario, que solo aprueba el permiso.
    const claudeAppMessage = connection?.claude_command
        ? `Conecta el servidor MCP de SGA360 ejecutando exactamente este comando y confirma cuando termine:\n\n${connection.claude_command}`
        : '';

    // Igual para la app de Codex: Codex agrega el bloque a ~/.codex/config.toml.
    const codexAppMessage = connection?.codex_config
        ? `Agrega este servidor MCP de SGA360 al final de mi archivo ~/.codex/config.toml (créalo si no existe), sin modificar lo demás, y confirma cuando termine:\n\n${connection.codex_config}`
        : '';

    const rows = [
        {label:'URL del servidor MCP', value:connection?.mcp_url || overview?.server?.url, sensitive:false},
        {label:'Llave MCP (no vence)', value:connection?.mcp_key, hint:'Genera la conexión para obtenerla'},
        {label:'Mensaje para la app Claude Code', value:claudeAppMessage, hint:'Se genera junto a la llave'},
        {label:'Comando para Claude Code (terminal)', value:connection?.claude_command, hint:'Se genera junto a la llave'},
        {label:'Mensaje para la app Codex', value:codexAppMessage, hint:'Se genera junto a la llave'},
        {label:'Configuración para Codex (~/.codex/config.toml)', value:connection?.codex_config, hint:'Se genera junto a la llave'}
    ];

    return(
        <div className="McpSettings">
            <div className="mainTtl">
                <BoldTitle text={'SGA 360 | MCP'}/>
                {configured && (
                    <>
                        <TagIndicator
                            title={STATUS_LABELS[client.status]?.text ?? client.status}
                            type={STATUS_LABELS[client.status]?.type}
                            desc={`Estado de las credenciales: ${client.status}`}
                        />
                        {client.last_used_at && (
                            <span className="lastUse">{`Último uso: ${new Date(client.last_used_at).toLocaleString('es-CO')}`}</span>
                        )}
                    </>
                )}
            </div>
            <DescriptionSpan text={'Conecte SGA360 a Claude Code o Codex, para utilizar nuestros servicios desde su proveedor de IA personal para una experiencia mejor.'}/>

            <div className="credentials">
                {rows.map(row=>(
                    <KeyRow key={row.label} info={row}/>
                ))}
            </div>

            <div className="mcpActions">
                <FormButton type="button" className="mcpButton primary"
                    text={confirming ? 'Confirmar: desconectar la anterior' : (configured ? 'Generar nueva conexión' : 'Generar conexión')}
                    disabled={busy || !overview || (configured && !active)} loading={busy} onClick={generateConnection}/>
                {confirming && (
                    <FormButton type="button" className="mcpButton" text="Cancelar"
                        disabled={busy} onClick={()=>setConfirming(false)}/>
                )}
            </div>
            {confirming && (
                <DescriptionSpan text={'Generar una nueva llave desconecta Claude o Codex configurados con la anterior.'}/>
            )}

            <McpClaudeGuide mcpUrl={connection?.mcp_url || overview?.server?.url}/>
        </div>
    )
}
