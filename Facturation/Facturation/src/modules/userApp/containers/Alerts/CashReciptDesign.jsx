import { useEffect, useState, useMemo } from 'react';
import { isElectron } from '../../../../App';
import { useAppInfo } from '../../../../context/context';
import './CashReciptDesign.css';
import { BoldTitle } from '../../components/BoldTitle';
import { postInfo, printCashRecipt } from '../../../../utils/functions';
import { SearchinList } from '../../components/SearchInList';
import { ButtonMenu } from '../../components/ButtonMenu';
import { cashReceiptData } from '../../../../printing/documentData.js';
import { PrintTemplatePreview } from '../../components/printTemplatePreview';

export function CashReciptDesign(){

    // requirements
    const {appInfo} = useAppInfo();
    const [instances,setInstances] = useState([]);
    const [cashRecipts,setCashRecipts] = useState([]);
    const [instance_id,setInstaceId] = useState();
    const [instanceOwnSerial,setInstanceOwnSerial] = useState();
    const [docInfo,setDocInfo] = useState({});
    const [paymentMethods,setPaymentMethods] = useState([]);
    const total = useMemo(() => {
        return paymentMethods.reduce((acc, el) => acc + parseFloat(el.value || 0), 0);
    }, [paymentMethods]);
    const [thirdPartyInfo,setThirdPartyInfo] = useState({});

    // Control
    const [previewState,setPreviewState] = useState(null);
    const [stage,setStage] = useState(0);
    const [loading,setLoading] = useState(false);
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
        if(stage === 1 || instance_id == null || instance_id === '') return;
        getAttachedDocuments();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    },[instance_id])

    useEffect(()=>{
        getInstances();
        getAttachedDocuments();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    },[])


    useEffect(() => {
        if (docInfo.id == null) return;
        let active = true;
        Promise.all([
            postInfo('/facturation/getTransactionsOfCashRecord', { company_id: appInfo.company_id, doc_id: docInfo.id }),
            docInfo.thirdParty_id == null ? Promise.resolve([true, []])
                : postInfo('/getThirdParties', { company_id: appInfo.company_id, id: docInfo.thirdParty_id })
        ]).then(([transactions, thirdParties]) => {
            if (!active) return;
            if (!transactions?.[0] || !thirdParties?.[0]) throw new Error('No se pudieron cargar los datos del recibo.');
            setPaymentMethods((transactions[1] ?? []).map(element => ({ name: element.payment_name, value: element.total })));
            setThirdPartyInfo(thirdParties[1]?.[0] ?? {});
            setPreviewState({ id: docInfo.id });
        }).catch(error => {
            if (active) setPreviewState({ id: docInfo.id, error: error.message || 'No se pudo cargar el recibo.' });
        });
        return () => { active = false; };
    }, [docInfo, appInfo.company_id]);

    const receiptInfo = useMemo(() => ({
        doc_id: docInfo.id, created_at: docInfo.created_at, business_time_zone: docInfo.business_time_zone,
        doc_type: docInfo.document_type, instance_id, instanceOwnSerial,
        thirdParty_name: thirdPartyInfo?.names ?? docInfo.thirdParty_name,
        description: docInfo.description, ownSerial: docInfo.ownSerial, total, paymentMethod: paymentMethods
    }), [docInfo, instance_id, instanceOwnSerial, thirdPartyInfo, total, paymentMethods]);
    const previewData = useMemo(() => cashReceiptData(receiptInfo, appInfo, false), [receiptInfo, appInfo]);
    const previewReady = docInfo.id != null && previewState?.id === docInfo.id && !previewState?.error;

    if(stage == 0)return(
        <div className="SelectCashRecipt">
            <BoldTitle text={'Seleccione recibo a imprimir'} />
            {loading && <p role="status">Cargando recibos…</p>}
            <SearchinList title={'Proceso adjunto'} placeHolder={'(Opcional)'} action={handleSelectinstance} list={instances} disabled={disabled}/>
            <SearchinList title={'Recibo de caja'} placeHolder={'Seleccione el recibo de caja a imprimir'} action={handleSelectDoc} list={cashRecipts} disabled={disabled}/>
        </div>
    )
    if(stage == 1)return(
        <>
        <span className='CashReciptDesign_goBackBtn' onClick={()=>{
            setStage(0);
        }}><i className="fa-solid fa-arrow-left"/>Volver</span>
        <div className="CashReciptDesign_suitElectronOptions">
            {isElectron && (
                <ButtonMenu title="Imprimir" noRotate disabled={!previewReady} onClick={async () => {
                    await printCashRecipt(receiptInfo, appInfo, true);
                    await printCashRecipt(receiptInfo, appInfo, false);
                }}><i className="fa-solid fa-print"/></ButtonMenu>
            )}
            <ButtonMenu title="Compartir" noRotate><i className="fa-solid fa-arrow-up-from-bracket"/></ButtonMenu>
            <ButtonMenu title="Descargar" noRotate><i className="fa-solid fa-download"/></ButtonMenu>
        </div>
        <PrintTemplatePreview template="cashReceipt" data={previewData} ready={previewReady}
            error={previewState?.id === docInfo.id ? previewState?.error : undefined} hasBarcode={Boolean(instance_id)}
            onRetry={() => { setPreviewState(null); setDocInfo(previous => ({ ...previous })); }} />
        </>
    )
}
