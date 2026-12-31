import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { AI_DESTINATIONS, sendPrompt as sendAiRequest } from '../services/aiPromptService';
import { postInfo } from '../utils/functions';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

const AppInfo = createContext();
const AppNotifications = createContext();
const AppAlerts = createContext();
const PreviewDocs = createContext();
const AiAssistant = createContext();

export function useAppInfo(){
    return useContext(AppInfo);
}

export function useNotifications(){
    return useContext(AppNotifications);
}

export function useAlert(){
    return useContext(AppAlerts);
}

export function usePreview(){
    return useContext(PreviewDocs);
}

export function useAiAssistant(){
    return useContext(AiAssistant);
}

export function NotificationsProvider({children}){
    const [notifications,setNotifications] = useState([]);
    
    const addNotification = (newNotification)=>{
        let C = []
        notifications.map((element)=>{
            C.push(element)
        })
        C.push(newNotification)
        setNotifications(C);
    }

    const deleteNotification = (indexDel)=>{
        let C = []
        notifications.map((element,index)=>{
            if(index != indexDel){
                C.push(element)
            }
        })
        setNotifications(C);
    }

    const clearNotifications = ()=>{
        setNotifications([])
    }

    const value = {
        notifications,
        addNotification,
        deleteNotification,
        clearNotifications
    }

    useEffect(()=>{
        console.log(notifications);
    },[notifications])

    return(
        <AppNotifications.Provider value={value}>
            {children}  
        </AppNotifications.Provider>
    )
}

export function AiAssistanProvider({children}){
    const [visibleChatAi,setVisibleChatAi] = useState(false);
    const [homeComposerRequest,setHomeComposerRequest] = useState(null);
    const [homePreferencesTarget,setHomePreferencesTarget] = useState(null);
    // Conversación que otra parte de la app (el buscador) pide abrir en el chat.
    const [requestedConversation,setRequestedConversation] = useState(null);
    const openConversation = useCallback(conversation => {
        setRequestedConversation(conversation);
        setVisibleChatAi(true);
    }, []);
    const [aiStatus,setAiStatus] = useState({
        active:false,
        loading:false,
        task:null,
        process:null,
        completed:false,
        success:null,
        result:null,
        error:null,
        startedAt:null,
        finishedAt:null
    });
    const [usedTokens,setUsedTokens] = useState(0);
    const {userInfo} = useAppInfo();
    const [chat,setChat] = useState([]);

    const startAiTask = useCallback(({task = null, process = null} = {}) => {
        setAiStatus({
            active:true,
            loading:true,
            task,
            process,
            completed:false,
            success:null,
            result:null,
            error:null,
            startedAt:new Date().toISOString(),
            finishedAt:null
        });
    }, []);

    const completeAiTask = useCallback((result = null) => {
        setAiStatus(current => ({
            ...current,
            active:false,
            loading:false,
            completed:true,
            success:true,
            result,
            error:null,
            finishedAt:new Date().toISOString()
        }));
    }, []);

    const updateAiTask = useCallback((changes) => {
        setAiStatus(current => ({
            ...current,
            ...changes
        }));
    }, []);

    const failAiTask = useCallback((error) => {
        setAiStatus(current => ({
            ...current,
            active:false,
            loading:false,
            completed:true,
            success:false,
            result:null,
            error:error?.message ?? String(error ?? 'La tarea de IA falló.'),
            finishedAt:new Date().toISOString()
        }));
    }, []);

    const cancelAiTask = useCallback(() => {
        setAiStatus(current => ({
            ...current,
            active:false,
            loading:false,
            completed:true,
            success:false,
            result:null,
            error:'La tarea fue cancelada.',
            finishedAt:new Date().toISOString()
        }));
    }, []);

    const resetAiTask = useCallback(() => {
        setAiStatus({
            active:false,
            loading:false,
            task:null,
            process:null,
            completed:false,
            success:null,
            result:null,
            error:null,
            startedAt:null,
            finishedAt:null
        });
    }, []);

    // Compatibilidad con los consumidores existentes que controlan `loading`.
    const setLoading = useCallback((value) => {
        setAiStatus(current => {
            const nextLoading = typeof value === 'function' ? value(current.loading) : value;
            return {
                ...current,
                loading:Boolean(nextLoading),
                active:Boolean(nextLoading),
                ...(nextLoading ? {
                    completed:false,
                    success:null,
                    result:null,
                    error:null,
                    startedAt:current.startedAt ?? new Date().toISOString(),
                    finishedAt:null
                } : {})
            };
        });
    }, []);

    const addMessage = (newMessage) => {
        setChat(prev => [...prev, newMessage]);
    };

    const sendPrompt = async(text,attached,onlyResponse)=>{
        // `onlyResponse` es una petición silenciosa en segundo plano (p. ej. el
        // "Resumen IA" de la home). No debe activar el estado de carga visible
        // del chat ni propagar errores que dejen el botón de enviar bloqueado.
        if(onlyResponse){
            try{
                let res = (await sendAiRequest({
                    destination: AI_DESTINATIONS.CONTROLLER,
                    target: '/processAiRequest',
                    content: { text, attached, userInfo },
                    companyId: userInfo.company_id
                })).data
                if(res.AI_response[0]){
                    return([true,JSON.parse(res.AI_response[1])])
                }
                return([false,[]])
            }catch(error){
                return([false,[]])
            }
        }

        setLoading(true)
        try{
            setVisibleChatAi(true);
            addMessage({
                text:text,
                user_id:userInfo.user_id,
                user_name:userInfo.user_name
            })
            let res = (await sendAiRequest({
                destination: AI_DESTINATIONS.CONTROLLER,
                target: '/processAiRequest',
                content: { text, attached, userInfo },
                companyId: userInfo.company_id
            })).data
            if(res.AI_response[0]){
                addMessage({
                    children:JSON.parse(res.AI_response[1]),
                    user_id:0
                })
            }else{
                addMessage({
                    text:`❌ Error, hubo un problema al intentar procesar tu solicitud, intentalo de nuevo.`,
                    user_id:0,
                    user_name:'Asistente AI'
                })
            }
        } finally {
            setLoading(false)
        }
    }

    const value = {
        chat,
        usedTokens,
        addMessage,
        setChat,
        setUsedTokens,
        sendPrompt,
        visibleChatAi,
        setVisibleChatAi,
        homeComposerRequest,
        setHomeComposerRequest,
        homePreferencesTarget,
        setHomePreferencesTarget,
        requestedConversation,
        setRequestedConversation,
        openConversation,
        aiStatus,
        active:aiStatus.active,
        task:aiStatus.task,
        process:aiStatus.process,
        completed:aiStatus.completed,
        success:aiStatus.success,
        result:aiStatus.result,
        error:aiStatus.error,
        loading:aiStatus.loading,
        setLoading,
        startAiTask,
        updateAiTask,
        completeAiTask,
        failAiTask,
        cancelAiTask,
        resetAiTask
    }

    useEffect(()=>{
        console.log(chat)
    },[chat])

    return (
        <AiAssistant.Provider value={value}>
        {children}
        </AiAssistant.Provider>
    );
}

export function AlertProvider({ children }) {
    const [openAlert, setOpenAlert] = useState(false);
    const [tailAlerts, setTailAlerts] = useState([]);
    
    const popInAlert = (child) => {
        console.log('Abriendo alerta')
        setTailAlerts(prev => [...prev, {alert:child}]);
        setOpenAlert(true);
    }

    const popOutAlert = () => {
        if(tailAlerts.length >1){
            let C = []
            tailAlerts.map((element,index)=>{
                if(index != tailAlerts.length -1){
                    C.push(element);
                }
            });
            setTailAlerts(C);
        }else{
        setOpenAlert(false)
        setTailAlerts([])
        }
    }

    const value = {
        openAlert,
        setOpenAlert,
        tailAlerts,
        setTailAlerts,
        popInAlert,
        popOutAlert
    };

    useEffect(()=>{
        if(openAlert == false){
            setTailAlerts([])
        }
    },[openAlert])

    return (
        <AppAlerts.Provider value={value}>
        {children}
        </AppAlerts.Provider>
    );
}

export function PreviewProvider({children}){

    const [openPreview,setOpenPreview] = useState(false);
    const [previewInfo,setPreviewInfo] = useState({});

    const value = {
        openPreview,
        setOpenPreview,
        previewInfo,
        setPreviewInfo
    }

    return(
        <PreviewDocs.Provider value={value}>
        {children}
        </PreviewDocs.Provider>
    )
}


export function AppInfoProvider({children}){
    const [appInfo,setAppInfo] = useState({});
    const [appConfig,setAppConfig] = useState({});
    const [darkMode,setDarkMode] = useState(false);
    const [userInfo,setUserInfo] = useState({});
    const [userConfig,setUserConfig] = useState({});
    const [loadingAppData,setLoadingAppData] = useState(true);
    const location = useLocation();
    const params = useParams();
    const navigate = useNavigate();

    const handleRedirect = ()=>{
        navigate('/SGA_management/logIn')
    }

    const handleNavigate = (path)=>{
        navigate(`/SGA_management/${params.company_key}/${params.user_key}/${path}`)
    }

    const optionsMenu = [
        {text:'Inicio',path:'',icon:<img src='https://cdnmain.sga360.co/static/LogoInicio1_nsuzaj.webp' />,action:handleNavigate},
        {text:'Crear',path:'new',icon:<i className="fa-solid fa-plus"/>,action:handleNavigate},
        {text:'Mi empresa',path:'myBussines',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_26_oct_2025_16_03_39_d7hmbb.webp'/>,action:handleNavigate},
        {text:'Panel de control',path:'controlPanel',icon:<img src='https://cdnmain.sga360.co/static/InformesLogo1_iisxav.webp'/>,action:handleNavigate},
        {text:'Modulos',path:'modules',icon:<img src='https://cdnmain.sga360.co/static/CarpetaLogo1_zzjnut.webp'/>,action:handleNavigate},
        {text:'Servicios',path:'services',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_6_dic_2025_13_01_36_1_adicoi.webp'/>,action:handleNavigate},
        {text:'Facturación',path:'billing',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_7_sept_2025_16_22_25_vtvxph.webp'/>,action:handleNavigate},
        {text:'Mensajes',path:'messages',icon:<img src='https://cdnmain.sga360.co/static/MensajesLogo2_y4fjoa.webp'/>,action:handleNavigate},
        {text:'Terceros',path:'thirdparties',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_27_oct_2025_10_28_59_3_juwusq.webp'/>,action:handleNavigate},
        {text:'Usuarios',path:'users',icon:<img src='https://cdnmain.sga360.co/static/CuentaLogo1_aqqot5.webp'/>,action:handleNavigate},
        {text:'Informes',path:'reports',icon:<img src='https://cdnmain.sga360.co/static/InformesLogo1_iisxav.webp'/>,action:handleNavigate},
        {text:'Estadisticas',path:'analytics',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_27_oct_2025_10_28_59_2_u5cama.webp'/>,action:handleNavigate},
        {text:'Calendario',path:'calendar',icon:<img src='https://cdnmain.sga360.co/static/LogoCalendario1_ig0avt.webp'/>,action:handleNavigate},
        {text:'Conceptos e impuestos',path:'concepts',icon:<img src='https://cdnmain.sga360.co/static/LogoConceptosImpuestos_w0klzj.webp'/>,action:handleNavigate},
        {text:'PLan de Cuentas',path:'accounts',icon:<img src='https://cdnmain.sga360.co/static/3d-business-wallet-finance-illustration-free-png_vr9tvx.webp'/>,action:handleNavigate},
    ]

    const secondOptionsMenu = [
        {text:'Configuración',path:'settings',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_27_oct_2025_10_28_59_1_vfix8g.webp'/>,action:handleNavigate},
        {text:'Tutoriales',path:'tutorials',icon:<img src='https://cdnmain.sga360.co/static/Grupo5logos_4_rhapbp.webp'/>,action:handleNavigate},
        {text:'Ayuda',path:'help',icon:<img src='https://cdnmain.sga360.co/static/AyudaLogo1_v362of.webp'/>,action:handleNavigate},
        {text:'Cerrar Sesión',path:'logOut',icon:<img src='https://cdnmain.sga360.co/static/CerrarSesionLogo1_moghr7.webp'/>,action:handleNavigate},
        //{text:'Registro',path:'../../signUp',icon:<i className="fa-solid fa-user-plus"/>},
    ]

    const routesApp = [
        {text:'Inicio',path:'',icon:<img src='https://cdnmain.sga360.co/static/LogoInicio1_nsuzaj.webp' />,action:handleNavigate},
        {text:'Mi empresa',path:'myBussines',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_26_oct_2025_16_03_39_d7hmbb.webp'/>,action:handleNavigate},
        {text:'Panel de control',path:'controlPanel',icon:<img src='https://cdnmain.sga360.co/static/InformesLogo1_iisxav.webp'/>,action:handleNavigate},
        {text:'Modulos',path:'modules',icon:<img src='https://cdnmain.sga360.co/static/CarpetaLogo1_zzjnut.webp'/>,action:handleNavigate},
        {text:'Servicios',path:'services',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_6_dic_2025_13_01_36_1_adicoi.webp'/>,action:handleNavigate},
        {text:'Facturación',path:'billing',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_7_sept_2025_16_22_25_vtvxph.webp'/>,action:handleNavigate},
        {text:'Mensajes',path:'messages',icon:<img src='https://cdnmain.sga360.co/static/MensajesLogo2_y4fjoa.webp'/>,action:handleNavigate},
        {text:'Usuarios',path:'users',icon:<img src='https://cdnmain.sga360.co/static/CuentaLogo1_aqqot5.webp'/>,action:handleNavigate},
        {text:'Terceros',path:'users',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_27_oct_2025_10_28_59_3_juwusq.webp'/>,action:handleNavigate},
        {text:'Informes',path:'reports',icon:<img src='https://cdnmain.sga360.co/static/InformesLogo1_iisxav.webp'/>,action:handleNavigate},
            {text:'Informe Ordenes de Cliente',path:'reports/OCS',icon:<img src='https://cdnmain.sga360.co/static/InformesLogo1_iisxav.webp'/>,action:handleNavigate},
            {text:'Informe Ordenes de Producción',path:'reports/OPS',icon:<img src='https://cdnmain.sga360.co/static/InformesLogo1_iisxav.webp'/>,action:handleNavigate},
            {text:'Informe Documentos de Compra',path:'reports/DCS',icon:<img src='https://cdnmain.sga360.co/static/InformesLogo1_iisxav.webp'/>,action:handleNavigate},
            {text:'Informe Facturas de Venta',path:'reports/FVS',icon:<img src='https://cdnmain.sga360.co/static/InformesLogo1_iisxav.webp'/>,action:handleNavigate},
            {text:'Informe Consumos de Inventario',path:'reports/CIS',icon:<img src='https://cdnmain.sga360.co/static/InformesLogo1_iisxav.webp'/>,action:handleNavigate},
            {text:'Informe Transacciónes',path:'reports/TRS',icon:<img src='https://cdnmain.sga360.co/static/InformesLogo1_iisxav.webp'/>,action:handleNavigate},
        {text:'Estadisticas',path:'analytics',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_27_oct_2025_10_28_59_2_u5cama.webp'/>,action:handleNavigate},
            {text:'Estadisticas Ordenes de Cliente (OCS)',path:'analytics/OCS',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_27_oct_2025_10_28_59_2_u5cama.webp'/>,action:handleNavigate},
            {text:'Estadisticas Ordenes de Producción (OPS)',path:'analytics/OPS',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_27_oct_2025_10_28_59_2_u5cama.webp'/>,action:handleNavigate},
            {text:'Estadisticas Documentos de Compra (DCS)',path:'analytics/DCS',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_27_oct_2025_10_28_59_2_u5cama.webp'/>,action:handleNavigate},
            {text:'Estadisticas Facturas de Venta (FVS)',path:'analytics/FVS',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_27_oct_2025_10_28_59_2_u5cama.webp'/>,action:handleNavigate},
            {text:'Estadisticas  Consumos de inventarios (CIS)',path:'analytics/CIS',icon:<img src='https://cdnmain.sga360.co/static/ChatGPT_Image_27_oct_2025_10_28_59_2_u5cama.webp'/>,action:handleNavigate},
        {text:'Conceptos e impuestos',path:'concepts',icon:<img src='https://cdnmain.sga360.co/static/LogoConceptosImpuestos_w0klzj.webp'/>,action:handleNavigate},
        {text:'Calendario',path:'calendar',icon:<img src='https://cdnmain.sga360.co/static/LogoCalendario1_ig0avt.webp'/>,action:handleNavigate},
        {text:'Conceptos e impuestos',path:'concepts',icon:<img src='https://cdnmain.sga360.co/static/LogoConceptosImpuestos_w0klzj.webp'/>,action:handleNavigate},
        {text:'Plan de Cuentas',path:'accounts',icon:<img src='https://cdnmain.sga360.co/static/3d-business-wallet-finance-illustration-free-png_vr9tvx.webp'/>,action:handleNavigate},
    ]


    const getAppData = async()=>{
        let data = location.pathname.split('/')
        setLoadingAppData(true);
        let appI = await postInfo('/getCompanyInfo',data[2]);
        console.log('///: ',appI)
        if(appI[0]){
            setAppInfo(appI[1][0]);
            setAppConfig(appI[1][0].config);
        }else{
            handleRedirect();
        }
        let userI = await postInfo('/getUserInfo',data[3]);
        console.log(userI);
        if(userI[0] && userI[1][0].user_session == 1){
            setUserInfo(userI[1][0])
            if(userI[1][0].config != undefined){
                setUserConfig(userI[1][0].config)
            }
        }else{
            handleRedirect();
        }
        setLoadingAppData(false);
    }

    useEffect(()=>{
        if(userConfig.account != undefined){
            setDarkMode(userConfig.styles.theme.default != 'light')
        }
    },[userConfig])

    useEffect(()=>{
        if(location.pathname != '/SGA_management/logIn' && location.pathname != '/SGA_management/SignUp' && location.pathname != '/'){
            getAppData();
        }
    },[])

        const value = {
        appInfo,
        appConfig,
        setAppInfo,
        userInfo,
        userConfig,
        setUserInfo,
        darkMode,
        setDarkMode,
        loadingAppData,
        setLoadingAppData,
        getAppData,
        optionsMenu,
        secondOptionsMenu,
        routesApp
    }

    return(
        <AppInfo.Provider value={value}>
        {children}
        </AppInfo.Provider>
    )
}