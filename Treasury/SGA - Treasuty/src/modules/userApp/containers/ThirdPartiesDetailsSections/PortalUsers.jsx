import { useCallback, useEffect, useMemo, useState } from "react";
import './PortalUsers.css'
import { FormButton } from "../../components/FormButton";
import { DescriptionSpan } from "../../components/DescriptionSpan";
import { SearchBar } from "../../components/SearchBar";
import { MoreOptions } from "../../components/MoreOptions";
import { FormNewPortalAccess } from "../forms/formNewPortalAccess";
import { UniversalTable } from "../universalTable";
import { FormNewExternalUserAccess } from "../forms/formNewExternalUserAccess";
import { FormExternalUserPassword } from "../forms/formExternalUserPassword";
import { ConfirmExternalUser } from "../Alerts/confirmExternalUser";
import { useAlert, useAppInfo } from "../../../../context/context";
import { postInfo } from "../../../../utils/functions";

const baseColumns = [
    { key:'full_name', label:'Nombre', flex:'1.4 1 12rem' },
    { key:'mail', label:'Correo', flex:'1.6 1 14rem' },
    { key:'portal', label:'Portal', flex:'1 1 11rem', minWidth:'11rem' },
    { key:'state', label:'Estado', flex:'0 1 10rem', minWidth:'10rem' },
    { key:'last_login_at', label:'Último ingreso', flex:'1 1 12rem', minWidth:'12rem', filterable:false }
];
const actionsColumn = { key:'actions', label:'Opciones', flex:'0 0 11rem', minWidth:'11rem', sortable:false, filterable:false };

// Los accesos se asignan según el tipo de tercero.
const portalByType = { client:'Clientes', supplier:'Proveedores', both:'Clientes y proveedores' };

// Personas de un tercero que pueden entrar a su portal con su propia contraseña.
export function PortalUsers({info}){

    const {appInfo,userConfig} = useAppInfo();
    const {popInAlert} = useAlert();
    const canEdit = userConfig?.access?.sections?.thirdparties?.can_edit;

    const [data,setData] = useState(null);
    const [loadError,setLoadError] = useState('');
    const [searchValue,setSearchValue] = useState('');

    const request = useCallback((action,body={})=>postInfo(action === 'createAccess' ? '/externalAccess/create' : `/externalAccess/users/${action}`,{
        company_id:appInfo.company_id,
        thirdParty_id:info.id,
        ...body
    }),[appInfo.company_id,info.id]);

    const loadUsers = useCallback(async()=>{
        if(!info?.id) return;
        setLoadError('');
        try{
            const response = await request('list');
            setData(response.data);
        }catch(error){
            setLoadError(error?.message ?? 'No fue posible consultar los usuarios.');
        }
    },[info?.id,request]);

    useEffect(()=>{ loadUsers(); },[loadUsers]);

    const openNewUser = ()=>popInAlert(
        <FormNewExternalUserAccess request={request} reloadFun={loadUsers} alertId="portalUserForm"/>,
        { id:'portalUserForm', closeLabel:'Cerrar formulario de usuario' }
    );

    const portal = portalByType[info?.type];
    const hasAccess = Boolean(data?.access);

    const openNewAccess = ()=>popInAlert(
        <FormNewPortalAccess request={request} reloadFun={loadUsers} alertId="portalAccessForm"
            portal={portal} defaultMail={info?.mail ?? ''} responsibles={data?.responsibles ?? []}
            currentUserId={data?.currentUserId}/>,
        { id:'portalAccessForm', closeLabel:'Cerrar formulario de acceso' }
    );

    const columns = useMemo(()=>canEdit ? [...baseColumns,actionsColumn] : baseColumns,[canEdit]);

    const rows = useMemo(()=>(data?.users ?? []).map(user=>({
        ...user,
        portal:portal ?? 'Sin definir',
        state:user.enabled ? 'Activo' : 'Desactivado'
    })),[data,portal]);

    // Se memoriza para que las celdas no se vuelvan a montar y conserven el foco.
    const renderers = useMemo(()=>{
        const openPassword = (user)=>popInAlert(
            <FormExternalUserPassword user={user} request={request} reloadFun={loadUsers} alertId="portalUserPassword"/>,
            { id:'portalUserPassword', closeLabel:'Cerrar cambio de contraseña' }
        );

        const openConfirm = (props)=>popInAlert(
            <ConfirmExternalUser {...props} alertId="portalUserConfirm"/>,
            { id:'portalUserConfirm', closeLabel:'Cancelar' }
        );

        const toggleState = (user)=>openConfirm({
            title:user.enabled ? 'Desactivar usuario' : 'Activar usuario',
            description:user.enabled
                ? `${user.full_name} dejará de poder ingresar al portal.`
                : `${user.full_name} podrá volver a ingresar con su contraseña.`,
            confirmText:user.enabled ? 'Desactivar' : 'Activar',
            successTitle:user.enabled ? 'Usuario desactivado' : 'Usuario activado',
            onConfirm:async()=>{
                await request('setEnabled',{ external_user_id:user.id, enabled:!user.enabled });
                await loadUsers();
            }
        });

        const removeUser = (user)=>openConfirm({
            title:'Eliminar usuario definitivamente',
            description:`Se eliminará a ${user.full_name} (${user.mail}). No se puede deshacer. Si solo quieres quitarle el ingreso, desactívalo.`,
            confirmText:'Eliminar',
            successTitle:'Usuario eliminado',
            danger:true,
            onConfirm:async()=>{
                await request('delete',{ external_user_id:user.id });
                await loadUsers();
            }
        });

        const formatDate = (value)=>value
            ? new Date(value).toLocaleString('es-CO',{ dateStyle:'medium', timeStyle:'short', timeZone:appInfo?.time_zone || undefined })
            : 'Nunca ha ingresado';

        return {
            state:({info:user})=>(
                <span className={`stateTag ${user.enabled ? 'activeTag' : 'inactiveTag'}`}>{user.state}</span>
            ),
            last_login_at:({value})=><span>{formatDate(value)}</span>,
            actions:({info:user})=>(
                <MoreOptions options={[
                    {
                        text:user.enabled ? 'Desactivar' : 'Activar',
                        icon:<i className={`fa-solid ${user.enabled ? 'fa-user-slash' : 'fa-user-check'}`} aria-hidden="true"/>,
                        action:()=>toggleState(user)
                    },
                    {
                        text:'Cambiar contraseña',
                        icon:<i className="fa-solid fa-key" aria-hidden="true"/>,
                        action:()=>openPassword(user)
                    },
                    {
                        text:'Eliminar',
                        icon:<i className="fa-solid fa-trash" aria-hidden="true"/>,
                        action:()=>removeUser(user)
                    }
                ]}/>
            )
        };
    },[popInAlert,request,loadUsers,appInfo?.time_zone]);

    if(loadError){
        return (
            <div className="PortalUsers">
                <p className="errorText" role="alert">{loadError}</p>
                <FormButton type="button" text="Reintentar" onClick={loadUsers}/>
            </div>
        );
    }

    return (
        <div className="PortalUsers sgaTreasury">
            {data?.access && (!data.access.enabled || data.access.expired) && (
                <p className="errorText" role="alert">
                    El acceso de este tercero está {data.access.expired ? 'vencido' : 'deshabilitado'}: ningún usuario podrá ingresar.
                </p>
            )}

            <div className="filterSettings">
                <SearchBar placeholder="Buscar usuario" value={searchValue} action={setSearchValue}/>
                {canEdit && (
                    <div className="portalActions">
                        <FormButton type="button" negative text="Crear acceso portal" onClick={openNewAccess}
                            disabled={!data || hasAccess || !portal}
                            title={hasAccess ? 'Este tercero ya tiene acceso al portal' : undefined}>
                            <i className="fa-solid fa-door-open" aria-hidden="true"/>
                        </FormButton>
                        <FormButton type="button" text="Nuevo usuario" disabled={!hasAccess} onClick={openNewUser}>
                            <i className="fa-solid fa-plus" aria-hidden="true"/>
                        </FormButton>
                    </div>
                )}
            </div>

            <UniversalTable
                columns={columns}
                results={rows}
                loading={!data}
                searchValue={searchValue}
                height="45vh"
                rowProps={{ renderers }}
                emptyMessage={searchValue ? 'Ningún usuario coincide con la búsqueda' : hasAccess ? 'Aún no hay usuarios. El tercero entra con su acceso general.' : 'Sin usuarios: falta el acceso al portal.'}
            />
        </div>
    );
}
