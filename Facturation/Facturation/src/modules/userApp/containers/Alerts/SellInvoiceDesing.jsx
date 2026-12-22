import { useEffect, useState, useMemo } from 'react';
import { isElectron } from '../../../../App';
import { useAppInfo } from '../../../../context/context';
import './CashReciptDesign.css';
import { BoldTitle } from '../../components/BoldTitle';
import { postInfo, printSellInvoice, getDocumentPrintConcept, getDocumentPrintProcess } from '../../../../utils/functions';
import { SearchinList } from '../../components/SearchInList';
import { ButtonMenu } from '../../components/ButtonMenu';
import { sellInvoiceData, invoiceConfig } from '../../../../printing/sellInvoice.js';
import { PrintTemplatePreview } from '../../components/printTemplatePreview';

export function SellInvoiceDesign({id,noShare}){

    // requirements
    const {appInfo} = useAppInfo();
    const [instances,setInstances] = useState([]);
    const [cashRecipts,setCashRecipts] = useState([]);
    const [instance_id,setInstaceId] = useState();
    const [instanceOwnSerial,setInstanceOwnSerial] = useState();
    const [docInfo,setDocInfo] = useState({});
    const [electronInfo,setElectronInfo] = useState({});
    const [thirdPartyInfo,setThirdPartyInfo] = useState({});

    // Control
    const [previewState,setPreviewState] = useState(null);
    const [stage,setStage] = useState(id != undefined ? 1:0);
    const [loading,setLoading] = useState(false);
    const [loadError,setLoadError] = useState('');
    const [disabled,setDisabled] = useState(false);


    const [attachedItems,setAttachedItems] = useState([]);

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
        setDisabled(true);
        setLoading(true);
        setLoadError('');
        try {
            const res = await postInfo('/getDocuments', {
                company_id: appInfo.company_id,
                allowedTypes: ['Sell Invoice', 'Institutional Sell Invoice'], id, instance_id
            });
            if (!res?.[0]) {
                setCashRecipts([]);
                if (id != null) setLoadError('No se encontró la factura de venta.');
                return;
            }
            const documents = (res[1] ?? []).map(element => ({
                text: `${element.document_type} #${element.ownSerial}`, value: element
            }));
            if (documents.length === 1) handleSelectDoc(documents[0].value);
            if (!documents.length && id != null) setLoadError('No se encontró la factura de venta.');
            setCashRecipts(documents);
        } catch {
            setLoadError('No fue posible cargar las facturas de venta.');
        } finally {
            setLoading(false);
            setDisabled(false);
        }
    }

    const getThirdParties = async (document) => {
        if (document.thirdParty_id == null) return {};
        const res = await postInfo('/getThirdParties', { company_id: appInfo.company_id, id: document.thirdParty_id });
        if (!res?.[0]) throw new Error('No se pudo cargar el tercero.');
        return res[1]?.[0] ?? {};
    };

    const getAttachedServices = async (docId) => {
        const res = await postInfo('/getServiceMovements', { company_id: appInfo.company_id, doc_id: docId });
        if (!res?.[0]) throw new Error('No se pudieron cargar los ítems de la factura.');
        return res[1] ?? [];
    };

    const getDocuments = async (document) => {
        const specialConfig = invoiceConfig(document);
        // La factura conserva las líneas tal como fueron emitidas.
        if (Array.isArray(specialConfig.invoice_items) && specialConfig.invoice_items.length)
            return specialConfig.invoice_items;
        const sourceDocumentIds = Array.isArray(specialConfig.source_document_ids)
            ? [...new Set(specialConfig.source_document_ids.map(String))] : [];
        const processId = document.instance_id;
        if (sourceDocumentIds.length === 0 && (processId == null || processId === ''))
            return Array.isArray(specialConfig.invoice_items) ? specialConfig.invoice_items : [];

        const res = await postInfo('/getDocuments', sourceDocumentIds.length > 0
            ? { company_id: appInfo.company_id, allowedIds: sourceDocumentIds, allowedTypes: ['Client Order', 'Facturation Order'] }
            : { company_id: appInfo.company_id, instance_id: processId, thirdParty_id: document.thirdParty_id,
                status: 'active', allowedTypes: ['Client Order', 'Facturation Order'] });
        if (!res?.[0]) throw new Error('No se pudieron cargar los documentos asociados.');
        const documents = sourceDocumentIds.length > 0 || !document.created_at ? res[1] : res[1].filter(element => {
            const created = new Date(element.created_at).getTime();
            const invoiceCreated = new Date(document.created_at).getTime();
            return Number.isFinite(created) && Number.isFinite(invoiceCreated) && created <= invoiceCreated;
        });
        const lines = [];
        for (const element of documents) lines.push(...await getAttachedServices(element.id));
        return lines;
    };

    const getElectronInfo = async (docId) => {
        const res = await postInfo('/electronicFacturation/getDocuments', { company_id: appInfo.company_id, doc_id: docId });
        const empty = res?.[0] === false && Array.isArray(res[1]) && !res[1].length;
        if (!res?.[0] && !empty) throw new Error('No se pudo cargar la información electrónica.');
        return res[1]?.[0] ?? {};
    };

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
        console.log('Cambiando a stage 1')
        setStage(1);
    }

    useEffect(() => {
        if (id == null) getInstances();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, appInfo.company_id]);

    useEffect(() => {
        if (stage === 1 && docInfo.id != null && (id == null || String(docInfo.id) === String(id))) return;
        getAttachedDocuments();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, instance_id, appInfo.company_id]);

    useEffect(() => {
        if (docInfo.id == null) return;
        let active = true;
        Promise.all([
            getThirdParties(docInfo), getDocuments(docInfo), getElectronInfo(docInfo.id),
            getDocumentPrintConcept(docInfo, appInfo.company_id)
                .then(name => ({ name })).catch(() => ({ error: true })),
            getDocumentPrintProcess(docInfo.instance_id, appInfo.company_id).catch(() => null)
        ]).then(([thirdParty, items, electronic, concept, process]) => {
            if (!active) return;
            setThirdPartyInfo(thirdParty);
            setAttachedItems(items);
            setElectronInfo(electronic);
            setPreviewState({ id: docInfo.id, conceptName: concept.name, conceptError: concept.error, process });
        }).catch(error => {
            if (active) setPreviewState({ id: docInfo.id, error: error.message || 'No se pudo cargar la factura.' });
        });
        return () => { active = false; };
        // Los datos se cargan una vez por documento seleccionado.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [docInfo, appInfo.company_id]);

    const invoiceInfo = useMemo(() => ({
        docInfo: {
            doc_id: docInfo.id, created_at: docInfo.created_at, business_time_zone: docInfo.business_time_zone,
            doc_type: docInfo.document_type, instance_id,
            instanceOwnSerial: instanceOwnSerial ?? previewState?.process?.serial,
            processCode: previewState?.process?.code ?? null,
            concept_name: previewState && previewState.id === docInfo.id ? previewState.conceptName : null,
            thirdParty_name: thirdPartyInfo?.names ?? docInfo.thirdParty_name,
            specialConfig: docInfo.specialConfig, ownSerial: docInfo.ownSerial, total: docInfo.total
        },
        electronInfo, thirdPartyInfo, attachedItems
    }), [docInfo, instance_id, instanceOwnSerial, thirdPartyInfo, previewState, electronInfo, attachedItems]);
    const previewData = useMemo(() => sellInvoiceData(invoiceInfo, appInfo, false), [invoiceInfo, appInfo]);
    const previewReady = docInfo.id != null && previewState?.id === docInfo.id && !previewState?.error;

    if(loading && id != null) return (
        <div className="documentLoading" role="status" aria-label="Cargando factura de venta">
            <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />
        </div>
    );
    if(id != null && loadError) return <div role="alert">{loadError}</div>;
    if(stage == 0)return(
        <div className="SelectCashRecipt">
            <BoldTitle text={'Seleccione factura a imprimir'} />
            {loading && <div className="documentLoading" role="status" aria-label="Cargando facturas">
                <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />
            </div>}
            {loadError && <div role="alert">{loadError}</div>}
            <SearchinList title={'Proceso adjunto'} placeHolder={'(Opcional)'} action={handleSelectinstance} list={instances} disabled={disabled}/>
            <SearchinList title={'Factura de venta'} placeHolder={'Seleccione la Factura de venta a imprimir'} action={handleSelectDoc} list={cashRecipts} disabled={disabled}/>
        </div>
    )
    if(stage == 1)return(
        <>
        {id == null && <span className="CashReciptDesign_goBackBtn" onClick={() => {
            setStage(0);
            setInstaceId();
        }}><i className="fa-solid fa-arrow-left"/>Volver</span>}
        {!noShare && (
            <div className="CashReciptDesign_suitElectronOptions">
                {isElectron && (
                    <ButtonMenu title="Imprimir" noRotate disabled={!previewReady || Boolean(previewState?.conceptError)} onClick={async () => {
                        await printSellInvoice(invoiceInfo, appInfo, true);
                        await printSellInvoice(invoiceInfo, appInfo, false);
                    }}><i className="fa-solid fa-print"/></ButtonMenu>
                )}
                <ButtonMenu title="Compartir" noRotate><i className="fa-solid fa-arrow-up-from-bracket"/></ButtonMenu>
                <ButtonMenu title="Descargar" noRotate><i className="fa-solid fa-download"/></ButtonMenu>
            </div>
        )}
        <PrintTemplatePreview template="sellInvoice" data={previewData} ready={previewReady}
            error={previewState?.id === docInfo.id ? previewState?.error : undefined} hasBarcode={Boolean(instance_id)}
            notice={previewState?.conceptError ? 'No se pudo cargar el concepto. Reintenta antes de imprimir.' : undefined}
            onRetry={() => { setPreviewState(null); setDocInfo(previous => ({ ...previous })); }} />
        </>
    )
}
