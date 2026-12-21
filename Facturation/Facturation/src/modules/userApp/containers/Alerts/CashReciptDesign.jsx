import { useEffect, useState, useMemo } from 'react';
import { isElectron } from '../../../../App';
import { useAppInfo } from '../../../../context/context';
import './CashReciptDesign.css';
import { BoldTitle } from '../../components/BoldTitle';
import { postInfo, printCashRecipt, getDocumentPrintConcept, getDocumentPrintProcess } from '../../../../utils/functions';
import { SearchinList } from '../../components/SearchInList';
import { ButtonMenu } from '../../components/ButtonMenu';
import { cashReceiptData } from '../../../../printing/documentData.js';
import { PrintTemplatePreview } from '../../components/printTemplatePreview';

export function CashReciptDesign({doc_id}){

    // requirements
    const {appInfo} = useAppInfo();
    const [instances,setInstances] = useState([]);
    const [cashRecipts,setCashRecipts] = useState([]);
    const [instance_id,setInstaceId] = useState();
    const [instanceOwnSerial,setInstanceOwnSerial] = useState();
    const [docInfo,setDocInfo] = useState({});
    const [paymentMethods,setPaymentMethods] = useState([]);
    const total = useMemo(() => {
        return paymentMethods.length
            ? paymentMethods.reduce((acc, el) => acc + Number(el.value || 0), 0)
            : Number(docInfo.total ?? 0);
    }, [paymentMethods, docInfo.total]);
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
            allowedTypes:['Cash recipt'],
            instance_id
        })
        let res = await postInfo('/getDocuments',{
            company_id:appInfo.company_id,
            allowedTypes:['Cash Recipt'],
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
            setCashRecipts(C)
        }else(
            setCashRecipts([])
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

    useEffect(()=>{
        if(doc_id){
            let active = true;
            setLoading(true);
            setLoadError('');
            postInfo('/getDocuments', {
                company_id: appInfo.company_id, id: doc_id, allowedTypes: ['Cash Recipt']
            }).then(res => {
                if(!active) return;
                if(res?.[0] && res[1]?.[0]) handleSelectDoc(res[1][0]);
                else setLoadError('No se encontró el recibo de caja seleccionado.');
            }).catch(() => {
                if(active) setLoadError('No fue posible cargar el recibo de caja.');
            }).finally(() => { if(active) setLoading(false); });
            return () => { active = false; };
        }
        getInstances();
        getAttachedDocuments();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    },[doc_id, appInfo.company_id])


    useEffect(() => {
        if (docInfo.id == null) return;
        let active = true;
        Promise.all([
            postInfo('/getTransactionDetails', { company_id: appInfo.company_id, doc_id: docInfo.id }),
            docInfo.thirdParty_id == null ? Promise.resolve([true, []])
                : postInfo('/getThirdParties', { company_id: appInfo.company_id, id: docInfo.thirdParty_id }),
            getDocumentPrintConcept(docInfo, appInfo.company_id)
                .then(name => ({ name })).catch(() => ({ error: true })),
            getDocumentPrintProcess(docInfo.instance_id, appInfo.company_id).catch(() => null)
        ]).then(([transactions, thirdParties, concept, process]) => {
            if (!active) return;
            const emptyTransactions = transactions?.[0] === false && Array.isArray(transactions[1]) && !transactions[1].length;
            if ((!transactions?.[0] && !emptyTransactions) || !Array.isArray(transactions[1]) || !thirdParties?.[0])
                throw new Error('No se pudieron cargar los datos del recibo.');
            setPaymentMethods(transactions[1].filter(element => String(element.type).toLowerCase() === 'payment')
                .map(element => ({ name: element.payment_name, value: element.total })));
            setThirdPartyInfo(thirdParties[1]?.[0] ?? {});
            setPreviewState({ id: docInfo.id, conceptName: concept.name, conceptError: concept.error, process });
        }).catch(error => {
            if (active) setPreviewState({ id: docInfo.id, error: error.message || 'No se pudo cargar el recibo.' });
        });
        return () => { active = false; };
    }, [docInfo, appInfo.company_id]);

    const receiptInfo = useMemo(() => ({
        doc_id: docInfo.id, created_at: docInfo.created_at, business_time_zone: docInfo.business_time_zone,
        doc_type: docInfo.document_type, instance_id,
        instanceOwnSerial: instanceOwnSerial ?? previewState?.process?.serial,
        processCode: previewState?.process?.code ?? null,
        thirdParty_name: thirdPartyInfo?.names ?? docInfo.thirdParty_name,
        concept_name: previewState && previewState.id === docInfo.id ? previewState.conceptName : null,
        description: docInfo.description, ownSerial: docInfo.ownSerial, total, paymentMethod: paymentMethods
    }), [docInfo, instance_id, instanceOwnSerial, thirdPartyInfo, previewState, total, paymentMethods]);
    const previewData = useMemo(() => cashReceiptData(receiptInfo, appInfo, false), [receiptInfo, appInfo]);
    const previewReady = docInfo.id != null && previewState?.id === docInfo.id && !previewState?.error;

    if(loading && doc_id)return (
        <div className="documentLoading" role="status" aria-label="Cargando recibo de caja">
            <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />
        </div>
    );
    if(stage == 0)return(
        doc_id ? <div role="alert">{loadError || 'No fue posible abrir el recibo de caja.'}</div> :
        <div className="SelectCashRecipt">
            <BoldTitle text={'Seleccione recibo a imprimir'} />
            {loading && <div className="documentLoading" role="status" aria-label="Cargando recibos">
                <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />
            </div>}
            <SearchinList title={'Proceso adjunto'} placeHolder={'(Opcional)'} action={handleSelectinstance} list={instances} disabled={disabled}/>
            <SearchinList title={'Recibo de caja'} placeHolder={'Seleccione el recibo de caja a imprimir'} action={handleSelectDoc} list={cashRecipts} disabled={disabled}/>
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
                    await printCashRecipt(receiptInfo, appInfo, true);
                    await printCashRecipt(receiptInfo, appInfo, false);
                }}><i className="fa-solid fa-print"/></ButtonMenu>
            )}
            <ButtonMenu title="Compartir" noRotate><i className="fa-solid fa-arrow-up-from-bracket"/></ButtonMenu>
            <ButtonMenu title="Descargar" noRotate><i className="fa-solid fa-download"/></ButtonMenu>
        </div>
        <PrintTemplatePreview template="cashReceipt" data={previewData} ready={previewReady}
            error={previewState?.id === docInfo.id ? previewState?.error : undefined} hasBarcode={Boolean(instance_id)}
            notice={previewState?.conceptError ? 'No se pudo cargar el concepto. Reintenta antes de imprimir.' : undefined}
            onRetry={() => { setPreviewState(null); setDocInfo(previous => ({ ...previous })); }} />
        </>
    )
}
