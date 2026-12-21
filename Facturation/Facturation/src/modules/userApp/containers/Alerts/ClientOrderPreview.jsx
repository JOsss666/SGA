import { useEffect, useState, useMemo } from 'react';
import { isElectron } from '../../../../App';
import { useAppInfo } from '../../../../context/context';
import './CashReciptDesign.css'
import { BoldTitle } from '../../components/BoldTitle';
import { postInfo, printClientOrder, getClientOrderConcept } from '../../../../utils/functions';
import { SearchinList } from '../../components/SearchInList';
import { ButtonMenu } from '../../components/ButtonMenu';
import { clientOrderData } from '../../../../printing/documentData.js';
import { clientOrderTemplate } from '../../../../printing/index.js';
import { PrintTemplatePreview } from '../../components/printTemplatePreview';

function ClientOrderLoading({ label }) {
    return (
        <div className="clientOrderLoading" role="status" aria-label={label}>
            <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />
        </div>
    );
}

export function ClientOrderPreview({doc_id}){

    // requirements
    const {appInfo} = useAppInfo();
    const [instances,setInstances] = useState([]);
    const [clientOrders,setclientOrders] = useState([]);
    const [instance_id,setInstaceId] = useState();
    const [instanceOwnSerial,setInstanceOwnSerial] = useState();
    const [docInfo,setDocInfo] = useState({});
    const [services,setServices] = useState([]);
    const total = useMemo(() => {
        return services.reduce((acc, el) => {
            // Convertimos a número (parseFloat o el operador +)
            const units = parseFloat(el.units) || 0;
            const value = parseFloat(el.value) || 0;
            
            return acc + (units * value);
        }, 0);
    }, [services]);
    const [thirdPartyInfo,setThirdPartyInfo] = useState({});

    // Control
    const [previewState,setPreviewState] = useState(null);
    const [stage,setStage] = useState(0);
    const [loading,setLoading] = useState(false);
    const [loadError,setLoadError] = useState('');
    const [disabled,setDisabled] = useState(false);


    // Getters of info

    const getInstances = async()=>{
        let res = await postInfo('/process/getProcessInstances',{
            company_id:appInfo.company_id,
            status:['active']
        })
        console.log(res);
        if(res[0]){
            let C = [];
            res[1].forEach(element => {
                C.push({
                    text:`${element.process_code}#${element.ownSerial}`,
                    value:element
                })
            });
            setInstances(C);
        }
    }

    const getAttachedDocuments = async()=>{
        setDisabled(true)
        setLoading(true)
        console.log({
            company_id:appInfo.company_id,
            allowedTypes:['Client Order'],
            instance_id
        })
        let res = await postInfo('/getDocuments',{
            company_id:appInfo.company_id,
            allowedTypes:['Client Order'],
            instance_id
        })
        console.log(res)
        if(res[0]){
            let C = [];
            res[1].forEach(element => {
                C.push({
                    text:`${element.document_type} #${element.ownSerial}`,
                    value:element
                })
            });
            if(C.length == 1){
                handleSelectDoc(C[0].value)
            }
            setclientOrders(C)
        }else(
            setclientOrders([])
        )
        setLoading(false)
        setDisabled(false)
    }

    // Functions

    const handleSelectinstance = (element)=>{
        if(element.id != undefined){
            setInstaceId(element.id)
            setInstanceOwnSerial(element.ownSerial)
        }
    }

    const handleSelectDoc = (element)=>{
        console.log(element)
        if(element.id == undefined) return;
        setPreviewState(null);
        setDocInfo(element);
        setInstaceId(element.instance_id)
        setInstanceOwnSerial(element.instanceOwnSerial)
        setStage(1);
    }

    useEffect(()=>{
        console.log(instance_id)
        if(doc_id || stage === 1 || instance_id == null || instance_id === '') return;
        getAttachedDocuments();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    },[instance_id])

    // En la vista de una orden concreta se resuelve el documento por su ID;
    // el flujo de selección conserva sus getters originales.
    useEffect(()=>{
        if(doc_id){
            setLoading(true);
            setLoadError('');
            postInfo('/getDocuments',{
                company_id:appInfo.company_id,
                id:doc_id,
                allowedTypes:['Client Order']
            }).then(res=>{
                if(res?.[0] && res[1]?.[0]){
                    handleSelectDoc(res[1][0]);
                }else{
                    setStage(0);
                    setclientOrders([]);
                    setLoadError('No se encontró la orden de cliente seleccionada.');
                }
            }).catch(error=>{
                console.error('No fue posible cargar la orden de cliente:',error);
                setStage(0);
                setLoadError('No fue posible cargar la orden de cliente.');
            }).finally(()=>setLoading(false));
            return;
        }
        getInstances();
        getAttachedDocuments();
        // Estos getters son estables respecto al company_id del documento.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    },[doc_id,appInfo.company_id])


    useEffect(() => {
        if (docInfo.id == null) return;
        let active = true;
        Promise.all([
            postInfo('/getServiceMovements', { company_id: appInfo.company_id, doc_id: docInfo.id }),
            docInfo.thirdParty_id == null ? Promise.resolve([true, []])
                : postInfo('/getThirdParties', { company_id: appInfo.company_id, id: docInfo.thirdParty_id }),
            getClientOrderConcept(docInfo, appInfo.company_id)
                .then(name => ({ name })).catch(() => ({ error: true }))
        ]).then(([movements, thirdParties, concept]) => {
            if (!active) return;
            if (!movements?.[0] || !thirdParties?.[0]) throw new Error('No se pudieron cargar los datos de la orden.');
            setServices((movements[1] ?? []).map(element => ({
                name: element.service_name, units: element.units, value: element.unit_value
            })));
            setThirdPartyInfo(thirdParties[1]?.[0] ?? {});
            setPreviewState({ id: docInfo.id, conceptName: concept.name, conceptError: concept.error });
        }).catch(error => {
            if (active) setPreviewState({ id: docInfo.id, error: error.message || 'No se pudo cargar la orden.' });
        });
        return () => { active = false; };
    }, [docInfo, appInfo.company_id]);

    const orderInfo = useMemo(() => ({
        doc_id: docInfo.id, created_at: docInfo.created_at, business_time_zone: docInfo.business_time_zone,
        doc_type: docInfo.document_type, instance_id, instanceOwnSerial,
        thirdParty_name: thirdPartyInfo?.names ?? docInfo.thirdParty_name,
        concept_name: previewState && previewState.id === docInfo.id ? previewState.conceptName : null,
        description: docInfo.description, ownSerial: docInfo.ownSerial, total, services
    }), [docInfo, instance_id, instanceOwnSerial, thirdPartyInfo, previewState, total, services]);
    const previewData = useMemo(() => clientOrderData(orderInfo, appInfo, false), [orderInfo, appInfo]);
    const previewReady = docInfo.id != null && previewState?.id === docInfo.id && !previewState?.error;
    const retryPreview = () => { setPreviewState(null); setDocInfo(previous => ({ ...previous })); };

    if(loading && doc_id)return <ClientOrderLoading label="Cargando orden de cliente" />;
    if(stage == 0)return(
        doc_id ? <div className="ClientOrderPreview_loading" role="alert">{loadError || 'No fue posible abrir la orden de cliente.'}</div> :
        <div className="SelectCashRecipt">
            <BoldTitle text={'Seleccione orden de cliente a imprimir'} />
            {loading && <ClientOrderLoading label="Cargando órdenes" />}
            <SearchinList title={'Proceso adjunto'} placeHolder={'(Opcional)'} action={handleSelectinstance} list={instances} disabled={disabled}/>
            <SearchinList title={'Orden de cliente'} placeHolder={'Seleccione la orden de cliente a imprimir'} action={handleSelectDoc} list={clientOrders} disabled={disabled}/>
        </div>
    )
    if(stage == 1)return(
        <>
        {!doc_id && <span className='CashReciptDesign_goBackBtn' onClick={()=>{
            setStage(0);
        }}><i className="fa-solid fa-arrow-left"/>Volver</span>}
        <div className="CashReciptDesign_suitElectronOptions">
            {isElectron && (
                <ButtonMenu title="Imprimir" noRotate disabled={!previewReady || Boolean(previewState?.conceptError)} onClick={async () => {
                    await printClientOrder(orderInfo, appInfo, true);
                    await printClientOrder(orderInfo, appInfo, false);
                }}><i className="fa-solid fa-print"/></ButtonMenu>
            )}
            <ButtonMenu title="Compartir" noRotate><i className="fa-solid fa-arrow-up-from-bracket"/></ButtonMenu>
            <ButtonMenu title="Descargar" noRotate><i className="fa-solid fa-download"/></ButtonMenu>
        </div>
        <PrintTemplatePreview template={clientOrderTemplate} data={previewData} ready={previewReady}
            error={previewState?.id === docInfo.id ? previewState?.error : undefined} hasBarcode={Boolean(instance_id)}
            notice={previewState?.conceptError ? 'No se pudo cargar el concepto. Reintenta antes de imprimir.' : undefined}
            onRetry={retryPreview} />
        </>
    )
}
