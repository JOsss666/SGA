import { useCustomerAdvances } from "../../../../utils/useCustomerAdvances";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useAlert, useAppInfo, useNotifications } from "../../../../context/context";
import { BoldTitle } from "../../components/BoldTitle";
import { SearchinList } from "../../components/SearchInList";
import { FormInput } from "../../components/FormInput";
import { InputFiles } from "../../components/InputFiles";
import { FormButton } from "../../components/FormButton";
import { FacturationOrderPreview } from "../../components/facturationOrderPreview";
import { PresetItemsList } from "../../components/presetItemsList";
import { buildPresetPreviewLines, exactAmounts } from "../../components/presetPreviewLines";
import { usePresetViews } from "../../components/usePresetViews";
import './FormNewCashRecipt.css'
import './FormNewInvoice.css'
import { FileInput } from "../../components/FileInput";
import { LoadingSpace } from "../LoadingSpace";
import { getNumberingRangesElectronicInvoices, moneyFormat, newElectronicInvoide, postInfo, printCashRecipt, printSellInvoice, printCreatedDocument } from "../../../../utils/functions";
import { NewElementSelect } from "../../components/NewElementSelect";
import { FormNewThirdParties } from "./FormNewThirdParties";
import { ProcessStatusAlert } from "../Alerts/ProcessStatusAlert";
import { isElectron, urlSer } from "../../../../App";
import { LabelValue } from "../../components/LabelValue";
import { SwitchOption } from "../../components/SwitchOption";
import { UserCard } from "../../components/UserCard";
import { executeDocumentAction } from "../../../../utils/DocumentsControl";
import { SelectOptions } from "../../components/SelectOptions";

// `clientOrders`: ids de órdenes de cliente a precargar como documentos de la factura (p. ej. desde
// el informe de administración de procesos). Deben ser de un solo tercero.
export function FormNewInvoice({ InfoParams, reloadFun, process_instance_id, clientOrders, editMode = false, }) {

    // Requieremnets
    const editDocId = InfoParams?.doc_id;
    const [docRules, setDocRules] = useState([]);
    const [info, setInfo] = useState(InfoParams != undefined ? InfoParams : {})
    const { appInfo, userInfo, userConfig, appConfig } = useAppInfo();
    const { popOutAlert, popInAlert } = useAlert();
    const { addNotification } = useNotifications();
    const [instances, setInstances] = useState([]);
    const [thirdparties, setThirdParties] = useState([]);
    const [paymentMehtods, setPaymentMethods] = useState([]);
    const [stores, setStores] = useState([]);
    const [bussines, setBussines] = useState([]);
    const [costCenters, setCostCenters] = useState([]);
    const [concepts, setConcepts] = useState([]);
    const [facturationOrders, setFacturationOrders] = useState([]);
    const [documents, setDocuments] = useState([{
        docInfo: {},
        items: []
    }]);
    const [productsAndServices, setProductsAndServices] = useState([]);
    // BirefCase Bills requirements
    const [briefCaseBills, setBriefCaseBills] = useState([]);

    // control
    const [error, setError] = useState(``);
    const [visibleError, setVisibleError] = useState(false);
    const [mode, setMode] = useState('process_instance');
    const [loading, setLoading] = useState();
    const [disabled, setDisabled] = useState();
    const [disabledToSubmit, setDisabledToSubmit] = useState(false);
    const [disabledByValue, setDisabledByValue] = useState(false);
    // control of credit conditions of thirdParty
    const [ableCredit, setAbleCredit] = useState(false);
    const [aviableCredit, setAviableCredit] = useState(0);
    // Control of the conditions of the document
    const [documentNature, setDocumentNature] = useState('DB');
    // Control of electronic facturation
    const [e_invoice, setE_invoice] = useState(true);
    // Control of ITEMS Blocks
    const [itemBlocks, setItemBlocks] = useState([{ items: [] }]);

    // form info
    const [thirdParty_id, setThirdParty_id] = useState(InfoParams?.thirdParty_id);
    const [thirdPartyInfo, setThirdPartyInfo] = useState({});
    const [paymentMethod, setPaymentMethod] = useState([]);
    const [editTransactionDetails, setEditTransactionDetails] = useState([]);
    const [requestId] = useState(() => crypto.randomUUID());
    const [requestStartedAt] = useState(() => Date.now());
    const advancePayments = useCustomerAdvances(appInfo.company_id, thirdParty_id, paymentMethod);
    useEffect(() => {
        setPaymentMethod(previous => previous.map(method => method.for_balance ? { ...method, value: '' } : method));
    }, [thirdParty_id]);
    const nextPaymentRowId = useRef(0);
    const editPaymentRowsLoaded = useRef(false);
    const [bussines_id, setBussines_id] = useState();
    const [store_id, setStore_id] = useState();
    const [costCenter_id, setCostCenter_id] = useState();
    const [paymentMethod_code, setPaymentMethod_code] = useState();
    const [total, setTotal] = useState(0);
    // Valor indicativo d a pagar
    const [totalToPay, setTotalToPay] = useState(0);
    const [description, setDescription] = useState();
    const [e_invoiceDescription, set_eInvoiceDescription] = useState('');
    const [attached, setAttached] = useState('-');
    // Instances control
    const [instance_id, setInstance_id] = useState(() => {
        const providedInstanceId = InfoParams?.instance_id;
        if (providedInstanceId == null || providedInstanceId === '') return [];
        return Array.isArray(providedInstanceId) ? providedInstanceId : [providedInstanceId];
    });
    const [selectedInstances, setSelectedInstances] = useState(() => {
        if (Array.isArray(InfoParams?.instances) && InfoParams.instances.length) return InfoParams.instances;
        const instanceIds = Array.isArray(InfoParams?.instance_id)
            ? InfoParams.instance_id
            : [InfoParams?.instance_id];
        return instanceIds.filter(id => id != null && id !== '').map(id => ({
            id,
            step_id: InfoParams?.step_id,
            ownSerial: InfoParams?.instanceOwnSerial ?? InfoParams?.ownSerial
        }));
    });
    const [instanceOwnSerial, setInstanceOwnSerial] = useState(InfoParams?.instanceOwnSerial ?? InfoParams?.ownSerial);
    const [step_id, setStep_id] = useState(InfoParams?.step_id);
    const [concept_id, setConcept_id] = useState();
    const [conceptAccount_id, setConcept_account_id] = useState();
    const [cashBox_id, setCashBox_id] = useState();
    // Una factura nueva desde este formulario es institucional; al editar conserva su tipo.
    const [invoiceType, setInvoiceType] = useState('Institutional Sell Invoice');
    // Rangos de numeración de factura electrónica permitidos para el rol
    const [numberingRanges, setNumberingRanges] = useState([]);
    const [numberingRange_id, setNumberingRange_id] = useState();
    const [numberingRangesBlocked, setNumberingRangesBlocked] = useState(false);
    const [shift_id, setShift_id] = useState();
    const [status, setStatus] = useState('active');
    const [factMode, setFactMode] = useState('items');
    // Modo "Un único ítem": nombre digitado por el usuario; el precio se deriva (bloqueado) del total de los ítems.
    const [singleItemName, setSingleItemName] = useState('');
    const [singleItemDescription, setSingleItemDescription] = useState('');
    const isSingleItemMode = factMode === 'custome';
    const isPresetMode = factMode === 'presets';
    // Bloques que vienen de un documento: son los que pueden agruparse por preset.
    const documentBlocks = itemBlocks.filter(block => block.docInfo != undefined);
    const { views: presetViews, ready: presetsReady, retryFailed } = usePresetViews({
        companyId: appInfo.company_id,
        documentIds: documentBlocks.map(block => block.docInfo.id),
        enabled: isPresetMode
    });


    // Control to print
    const [totalTaxes, setTotalTaxes] = useState(0);
    const [attachedItems, setAttachedItems] = useState([]);
    const [taxes, setTaxes] = useState([]);
    const [electronicInfo, setElectronicInfo] = useState({});

    const invoiceSourceDocumentIds = [...new Set(itemBlocks
        .map(block => block.docInfo)
        .filter(document => document?.id != null && ['Client Order', 'Facturation Order'].includes(document.document_type))
        .map(document => String(document.id)))];

    // Object FormInfo
    let FormInfo = {
        paymentMethod,
        request_id: requestId,
        store_id,
        costCenter_id,
        description,
        e_invoiceDescription,
        concept_id,
        company_id: appInfo.company_id,
        created_by: userInfo.user_id,
        thirdParty_id,
        thirdParty_name: thirdPartyInfo.names,
        bussines_id,
        doc_type: invoiceType,
        status,
        subTotal: total,
        total,
        attached,
        instance_id,
        instanceOwnSerial,
        step_id,
        payedBills: briefCaseBills,
        cashBox_id,
        instances: selectedInstances,
        paymentMethod_code,
        payment_form: paymentMethod[0]?.for_wallet === true ? '2' : '1',
        payment_due_date: addDaysToCurrentDate(
            paymentMethod[0]?.for_wallet === true
                ? thirdPartyInfo.credit_term ?? 0
                : 0
        ),
        // Modo con el que se creó: así se mostrará la factura guardada.
        specialConfig: factMode === 'presets' || invoiceSourceDocumentIds.length > 0
            ? {
                ...(factMode === 'presets' ? { content_view: 'presets' } : {}),
                ...(invoiceSourceDocumentIds.length > 0 ? { source_document_ids: invoiceSourceDocumentIds } : {})
            }
            : undefined
    }

    // Modo "Un único ítem": colapsa todos los ítems en una sola línea (cantidad 1, precio = suma de los ítems).
    // La contabilidad (impuestos/transactionDetails) sigue calculándose por ítem real; solo cambia la presentación.
    const buildSingleItem = (items) => {
        let total = 0;
        let base = 0;
        items.forEach(item => {
            const lineTotal = (parseFloat(item.units) || 0) * (parseFloat(item.unit_value) || 0);
            const rate = parseFloat(item.tax_rate) || 0;
            total += lineTotal;
            base += lineTotal / (1 + rate / 100);
        });
        // Tasa efectiva: exacta si todos los ítems comparten tasa; ponderada si hay mezcla.
        const effectiveRate = base > 0 ? ((total / base) - 1) * 100 : 0;
        const name = singleItemName.trim();
        const sellDescription = singleItemDescription.trim();
        return {
            code: 'ITEM-UNICO',
            name,
            service_name: name,
            sell_desc: sellDescription,
            // La previsualización muestra facturation_description: mismo formato "nombre + descripción" de la factura electrónica.
            facturation_description: sellDescription ? `${name} + ${sellDescription}` : name,
            units: 1,
            unit_value: total,
            tax_rate: Number(effectiveRate.toFixed(4)),
        };
    };
    const allInvoiceItems = itemBlocks.flatMap(block => block.items ?? []);
    const singleItem = buildSingleItem(allInvoiceItems);

    // Líneas de un bloque según el modo: por presets agrupa los bloques de documentos.
    const getBlockLines = (block) => isPresetMode && block.docInfo != undefined && presetViews[`${block.docInfo.id}`]?.presets
        ? buildPresetPreviewLines(presetViews[`${block.docInfo.id}`], block.items)
        : block.items;

    const buildInvoiceItemSnapshot = () => {
        const lines = isSingleItemMode
            ? (allInvoiceItems.length > 0 ? [singleItem] : [])
            : itemBlocks.flatMap(block => getBlockLines(block) ?? []);

        return lines.map(line => {
            const units = Number(line.units) || 0;
            const unitValue = Number(line.unit_value) || 0;
            return {
                id: line.id,
                service_id: line.service_id ?? line.product_id ?? line.id ?? null,
                service_name: line.name ?? line.service_name ?? '',
                service_code: line.code ?? line.service_code ?? null,
                units,
                unit_value: unitValue,
                total: Number.isFinite(Number(line.total)) ? Number(line.total) : units * unitValue,
                description: line.sell_desc ?? line.description ?? '',
                tax_id: line.tax_id ?? null,
                tax_name: line.tax_name ?? null,
                tax_rate: Number(line.tax_rate) || 0
            };
        });
    };

    const buildEditableItems = () => itemBlocks.flatMap((block) =>
        (block.items ?? []).map((item) => {
            const sourceDocId = block.docInfo?.id != null ? String(block.docInfo.id) : null;
            return {
                source_doc_id: sourceDocId,
                source_movement_id: sourceDocId != null && item.id != null ? String(item.id) : null,
                service_id: item.service_id ?? item.product_id ?? item.id,
                units: Number(item.units),
                unit_value: Number(item.unit_value),
                description: item.facturation_description ?? item.description ?? "",
            };
        })
    );

    const handleFactMode = (mode) => {
        // Al volver a elegir presets se reintentan las consultas que fallaron.
        retryFailed();
        setFactMode(mode);
    };

    // PreProcess functions

    const formatCurrency = (value) =>
        new Intl.NumberFormat("es-CO").format(value);

    const formatDate = (date) => {
        if (date != undefined) {
            let x = date.split('T');
            let newDate = `${x[0]}`;
            return newDate;
        }
        return `--/--/--`
    }

    function addDaysToCurrentDate(days) {
        const date = new Date(requestStartedAt); // Mantener la fecha estable en los reintentos
        const parsedDays = Number.parseInt(days, 10);
        // Sumamos los días usando setDate y getDate para manejar cambios de mes/año automáticamente
        date.setDate(date.getDate() + (Number.isInteger(parsedDays) ? Math.max(0, parsedDays) : 0));
        // Retornamos en formato ISO (YYYY-MM-DD) 
        return date.toISOString().split('T')[0];
    }

    const handleUserConfig = async () => {
        setDisabled(true)
        setLoading(true)
        await getThirdParties(InfoParams?.thirdParty_id, InfoParams?.thirdParty_id ? 1 : undefined);
        await getConcepts();
        let temInfo = {}
        if (userConfig.access != undefined) {
            // Filtro para busqueda de tiendas
            if (!userConfig.access.stores.overAll) {
                if (userConfig.access.stores.enabled.length > 1) {
                    // GetStores con filtro
                    await getStores(userConfig.access.stores.enabled);
                } else {
                    temInfo.store_id = userConfig.access.stores.enabled[0]
                    setStore_id(userConfig.access.stores.enabled[0])
                }
            } else {
                // GetStores sin filtro
                await getStores();
            }

            // Filtro para busqueda de negocios
            if (!userConfig.access.bussines.overAll) {
                if (userConfig.access.bussines.enabled.length > 1) {
                    //GetBussines con filtro
                    await getBussines(userConfig.access.bussines.enabled)
                } else {
                    temInfo.bussines_id = userConfig.access.bussines.enabled[0]
                    setBussines_id(userConfig.access.bussines.enabled[0])
                }
            } else {
                // GetBussines sin filtro
                await getBussines();
            }

            // Filtro para busqueda de Centros de costo
            if (!userConfig.access.costCenters.overAll) {
                if (userConfig.access.costCenters.enabled.length > 1) {
                    //GetCostCenters con filtro
                    await getCostCenters(userConfig.access.costCenters.enabled)
                } else {
                    temInfo.costCenter_id = userConfig.access.costCenters.enabled[0]
                    setCostCenter_id(userConfig.access.costCenters.enabled[0])
                }
            } else {
                // GetCostCenterSinFiltro
                await getCostCenters();
            }

            // Filtro para busqueda de Instancias de Procesos
            if (InfoParams?.instance_id == null || InfoParams.instance_id === '') {
                if (!userConfig.access.process_instances.overAll) {
                    if (userConfig.access.process_instances.enabled.length > 1) {
                        await getInstances(userConfig.access.process_instances.enabled, undefined);
                    } else {
                        temInfo.instance_id = userConfig.access.process_instances.enabled[0]
                        setInstance_id(userConfig.access.process_instances.enabled[0])
                    }
                } else {
                    await getInstances()
                }
            }

            // Rangos de numeración de factura electrónica permitidos para el rol
            getInvoiceNumberingRanges();

        }

        if (temInfo != {}) {
            setInfo(prev => ({ ...prev, ...temInfo }));
        }
        setLoading(false);
        setDisabled(false);
    }

    // Processes Instances Control
    const handleAddInstanceID = (element) => {
        if (!element.id) return;
        if (selectedInstances.some(item => item.id === element.id)) return;
        setSelectedInstances(prev => [...prev, {
            id: element.id,
            step_id: element.step_id,
            ownSerial: element.ownSerial,
        }]);
    };

    const handleDeleteInstanceID = (id) => {
        setSelectedInstances(prev => prev.filter(item => item.id !== id));
    };

    let handleConceptChange = (element) => {
        if (element.id != undefined) {
            setConcept_id(element.id);
            setConcept_account_id(element.account_id);
            if (element.for_wallet) {
                setMode('briefcase_payment')
                getBriefcasesBills();
            } else {
                setMode('process_instance')
                setBriefCaseBills([]);
            }

            if (element.for_cashExit) {
                setDocumentNature('CR');
            }
        }
    }

    const handleThirdPartyChange = (element) => {
        setThirdParty_id(element.id);
        setThirdPartyInfo(element);
    }

    // Getters of info

    const handleSelectInstance = (element) => {
        if (!element.id) return;

        handleAddInstanceID(element);

        // Sincronización de otros estados dependientes
        setStep_id(element.step_id);
        setInstanceOwnSerial(element.ownSerial);
        setThirdParty_id(element.thirdParty_id);

        if (element.id) {
            getDocuments(element.id);
        }
        calcTotalFromPayments();
    };

    // Control of Products and services in ITEM blocks

    const handleAddBlock = (newDocInfo = undefined) => {
        // 1. Definimos la estructura base de un bloque nuevo
        const newBlock = {
            docInfo: newDocInfo.docInfo, // Si no se pasa nada, será undefined (bloque manual)
            items: newDocInfo ? newDocInfo.items : [],           // Siempre inicia con la lista de productos vacía
            aplyVoucher: false    // O cualquier otra propiedad por defecto que uses
        };

        // 2. Actualizamos el estado añadiendo el nuevo bloque al arreglo anterior
        setItemBlocks(prev => [...prev, newBlock]);
    };

    const handleAddProductAndService = async (element) => {
        if (element.name == undefined) return;
        setItemBlocks(prev =>
            prev.map((block, index) =>
                index === 0
                    ? {
                        ...block,
                        items: [...block.items, { ...element, manualPrice: false }] // Copia los items actuales y añade el nuevo
                    }
                    : block // Mantiene los demás bloques sin cambios
            )
        );
    };

    const handleDeleteBlock = (blockIndex) => {
        const block = itemBlocks[blockIndex];
        if (block && block.docInfo && block.docInfo.instance_id) {
            handleDeleteInstanceID(block.docInfo.instance_id);
        }
        setItemBlocks(prev => {
            // 1. Buscamos el bloque que el usuario quiere "eliminar"
            const blockToProcess = prev[blockIndex];
            // Si por alguna razón el índice no existe, retornamos el estado actual
            if (!blockToProcess) return prev;

            // 2. Aplicamos tu lógica condicional:
            // Si docInfo es undefined (Bloque manual/vacío), solo limpiamos los items
            if (blockToProcess.docInfo === undefined) {
                return prev.map((block, index) =>
                    index === blockIndex
                        ? { ...block, items: [] } // Vaciamos el arreglo de ítems
                        : block
                );
            }

            // 3. Si docInfo tiene contenido (Viene de una Orden/Documento), eliminamos el bloque
            return prev.filter((_, index) => index !== blockIndex);
        });
    };

    const isAreaUnit = (unit) => ['mm2', 'cm2', 'm2', 'km2', 'in2', 'ft2', 'yd2', 'm2_sheet']
        .includes(String(unit ?? '').trim().toLowerCase());

    const getAreaLengthUnit = (areaUnit) => ({
        mm2: 'mm', cm2: 'cm', m2: 'm', km2: 'km',
        in2: 'in', ft2: 'ft', yd2: 'yd', m2_sheet: 'm'
    })[String(areaUnit ?? '').trim().toLowerCase()] ?? '';

    const calculateArea = (width, height) => {
        if (width === '' || height === '' || width == null || height == null) return 0;
        const parsedWidth = Number(width);
        const parsedHeight = Number(height);
        return Number.isFinite(parsedWidth) && Number.isFinite(parsedHeight) && parsedWidth > 0 && parsedHeight > 0
            ? parsedWidth * parsedHeight
            : 0;
    };

    const handleEditAreaDimension = (blockIndex, itemIndex, key, value) => {
        setItemBlocks(prev => prev.map((block, bIdx) => {
            if (bIdx !== blockIndex) return block;
            return {
                ...block,
                items: block.items.map((item, iIdx) => {
                    if (iIdx !== itemIndex) return item;
                    const updatedItem = { ...item, [key]: value };
                    updatedItem.units = calculateArea(
                        key === 'areaWidth' ? value : item.areaWidth,
                        key === 'areaHeight' ? value : item.areaHeight
                    );
                    if (!updatedItem.manualPrice) {
                        updatedItem.unit_value = getEffectivePrice(item, updatedItem.units);
                    }
                    return updatedItem;
                })
            };
        }));
    };

    const handleEditItemDetail = (blockIndex, itemIndex, key, value) => {
        setItemBlocks(prev =>
            prev.map((block, bIdx) => {

                if (bIdx !== blockIndex) return block;

                const updatedItems = block.items.map((item, iIdx) => {

                    if (iIdx !== itemIndex) return item;

                    const textFields = ['description', 'sell_desc'];
                    const updatedValue = textFields.includes(key)
                        ? value
                        : Number(value);

                    let updatedItem = {
                        ...item,
                        [key]: updatedValue
                    };

                    // marcar precio manual
                    if (key === 'unit_value') {
                        updatedItem.manualPrice = true;
                    }

                    if (
                        key === 'units' &&
                        !updatedItem.manualPrice
                    ) {
                        const newPrice = getEffectivePrice(
                            item,
                            updatedValue
                        );

                        updatedItem.unit_value = newPrice;
                    }

                    return updatedItem;
                });

                return {
                    ...block,
                    items: updatedItems
                };
            })
        );
    };

    const handleDeleteItem = (blockIndex, itemIndex) => {
        setItemBlocks(prev =>
            prev.map((block, bIdx) => {
                // 1. Si no es el bloque que buscamos, lo dejamos tal cual
                if (bIdx !== blockIndex) return block;

                // 2. Si es el bloque, filtramos su lista de ítems
                const filteredItems = block.items.filter((_, iIdx) => iIdx !== itemIndex);

                // 3. Retornamos el bloque actualizado con la nueva lista de ítems
                return { ...block, items: filteredItems };
            })
        );
    };

    const handleAddDocument = async (element) => {
        let attachedItems = await getAttachedServices(element.id);
        if (element.instance_id != undefined) {
            handleAddInstanceID(element.instance_id);
        }
        handleAddBlock({
            docInfo: element,
            items: attachedItems
        });
    }

    const preloadClientOrders = async () => {
        const ids = [...new Set((Array.isArray(clientOrders) ? clientOrders : [])
            .map(id => `${id ?? ''}`).filter(Boolean))];
        if (ids.length === 0) return;

        const res = await postInfo('/getDocuments', {
            company_id: appInfo.company_id,
            allowedIds: ids,
            allowedTypes: ['Client Order']
        });
        const found = res?.[0] ? res[1] : [];
        // getDocuments repite el documento si tiene varios procesos: se deduplica.
        const available = [...new Map(found
            .filter(document => !['cancelled', 'disabled'].includes(`${document.status}`))
            .map(document => [`${document.id}`, document])).values()];

        if (available.length === 0) {
            addNotification({ type: 'error', title: 'Sin órdenes disponibles', description: 'No se encontraron órdenes de cliente disponibles entre las seleccionadas.' });
            return;
        }
        const clientIds = [...new Set(available.map(document => `${document.thirdParty_id}`))];
        if (clientIds.length > 1) {
            addNotification({ type: 'error', title: 'Varios terceros', description: `Las órdenes seleccionadas pertenecen a ${clientIds.length} terceros distintos. Selecciona órdenes de uno solo.` });
            return;
        }
        if (available.length < ids.length) {
            addNotification({ type: 'error', title: 'Órdenes no disponibles', description: `${ids.length - available.length} de las órdenes seleccionadas no están disponibles y no se incluyeron.` });
        }

        const thirdPartyId = available[0].thirdParty_id;
        setThirdParty_id(thirdPartyId);
        await getThirdParties(thirdPartyId, 1);
        for (const document of available) {
            await handleAddDocument(document);
        }
    }

    // Simulación de la factura con los ítems actuales (mismo componente que la orden de facturación).
    const handlePreview = () => {
        const previewItems = isSingleItemMode
            ? (allInvoiceItems.length > 0 ? [singleItem] : [])
            : itemBlocks.flatMap(block => getBlockLines(block).map(item => ({
                ...item,
                sourceDocument: block.docInfo?.ownSerial || block.docInfo?.id
            })));
        if (isSingleItemMode && allInvoiceItems.length > 0 && !singleItem.name) {
            addNotification({ type: 'error', title: 'Falta el nombre del ítem', description: 'Digita el nombre del ítem único para previsualizar la factura.' });
            return;
        }
        if (isPresetMode && !presetsReady) {
            addNotification({ type: 'error', title: 'Presets no disponibles', description: 'Espera a que carguen los presets de todos los documentos o cambia el modo.' });
            return;
        }
        if (!thirdParty_id) {
            addNotification({ type: 'error', title: 'Selecciona un cliente', description: 'Para previsualizar la factura debes seleccionar un cliente.' });
            return;
        }
        if (previewItems.length === 0) {
            addNotification({ type: 'error', title: 'Agrega ítems', description: 'La previsualización necesita al menos un producto, servicio o documento.' });
            return;
        }
        popInAlert(<FacturationOrderPreview data={{
            docInfo: { ...info },
            // Observaciones = descripción de la factura electrónica (no la interna).
            observations: e_invoiceDescription,
            thirdParty_id,
            items: previewItems,
            sourceDocuments: itemBlocks.map(block => block.docInfo).filter(Boolean)
        }} />);
    };

    // Una orden de facturación se carga igual que una orden de cliente: bloque con sus ítems
    // (services_movement.doc_id) y su proceso asociado. Se evita cargar dos veces la misma orden.
    const handleAddFacturationOrder = async (element) => {
        if (element?.id == undefined) return;
        if (itemBlocks.some(block => block.docInfo?.id === element.id)) return;
        await handleAddDocument(element);
    }

    // Getters of info

    // Get Document Rules
    const getDocumentRules = async () => {
        let res = await postInfo('/getDocParams', {
            company_id: appInfo.company_id,
            // Comparte las reglas de la factura de venta.
            docType: 'Sell Invoice'
        })
        if (res.status == 'OK') {
            setDocRules(res.data);
        }
    }

    const getInstances = async (allowedInstances, allowedTypes) => {
        let res = await postInfo('/process/getProcessInstances', {
            company_id: appInfo.company_id,
            status: ['active'],
            thirdParty_id
        })
        if (res[0]) {
            let C = [];
            res[1].forEach(element => {
                C.push({
                    text: `${element.process_code}#${element.ownSerial}`,
                    value: element
                })
            });
            setInstances(C);
        }
    }

    const handleNumberingRangeChange = (element) => {
        if (element) {
            setNumberingRange_id(element.id ?? element.provider_range_id);
        }
    }

    // Busca el nodo electronicFacturation.numberingRanges sin depender de una
    // ruta fija (el config guardado puede anidarlo distinto al prototipo).
    const findNumberingPolicy = (obj) => {
        if (!obj || typeof obj !== 'object') return undefined;
        if (obj.electronicFacturation?.numberingRanges) return obj.electronicFacturation.numberingRanges;
        for (const key of Object.keys(obj)) {
            const found = findNumberingPolicy(obj[key]);
            if (found) return found;
        }
        return undefined;
    }

    // Carga los rangos de numeración de factura permitidos según el rol.
    const getInvoiceNumberingRanges = async () => {
        setDisabled(true)
        console.log('---N ', userConfig)
        const policy = userConfig?.services?.sga?.electronicFacturation?.numberingRanges
            ?? findNumberingPolicy(userConfig);
        const enabled = Array.isArray(policy?.enabled) ? policy.enabled.map((v) => `${v}`) : [];

        let ranges = [];
        try {
            ranges = await getNumberingRangesElectronicInvoices(appInfo?.company_id);
        } catch (error) {
            console.error('No fue posible consultar los rangos de numeración:', error);
            return;
        }

        const invoiceRanges = (ranges || []).filter(
            (r) => r.document === 'Factura de Venta' || r.document_name === 'Factura de Venta'
        );

        // La lista `enabled` es autoritativa: si tiene elementos, solo esos rangos
        // aplican. Sin lista blanca, `overAll` decide (true/sin config => todos).
        let allowed;
        if (enabled.length > 0) {
            allowed = invoiceRanges.filter((r) => enabled.includes(`${r.id ?? r.provider_range_id}`));
        } else if (!policy || policy.overAll === true) {
            allowed = invoiceRanges;
        } else {
            allowed = [];
        }

        const options = allowed.map((r) => ({
            text: `${r.document ?? 'Factura de Venta'}${r.prefix ? ` (${r.prefix})` : ''}`,
            value: r
        }));

        console.log('Rangos: ', ranges)
        console.log('Rangos Facturas: ', invoiceRanges)
        console.log('Opciones facturacion electornica: ', options)
        console.log('Opciones facturacion allowed: ', allowed)
        setNumberingRanges(options);
        setNumberingRangesBlocked(allowed.length === 0);

        // Un solo rango permitido => se asume seleccionado y no se muestra el selector.
        if (allowed.length === 1) {
            setNumberingRange_id(allowed[0].id ?? allowed[0].provider_range_id);
        }
        setDisabled(false);
    }

    const getStores = async (allowedStores) => {
        let res = await postInfo('/getStores', {
            company_id: appInfo.company_id,
            allowedStores
        })
        if (res[0]) {
            let C = []
            res[1].forEach(element => {
                C.push({
                    text: element.name,
                    value: element.id
                })
            });
            setStores(C)
        }
    }

    const getBussines = async (allowedBussines) => {
        let res = await postInfo('/getBussines', {
            company_id: appInfo.company_id,
            allowedBussines
        })
        if (res[0]) {
            let C = []
            res[1].forEach(element => {
                C.push({
                    text: element.name,
                    value: element.id
                })
                setBussines(C);
            });
        }
    }

    const getCostCenters = async (allowedCostCenters) => {
        let res = await postInfo('/getCostCenters', {
            company_id: appInfo.company_id,
            allowedCostCenters
        })
        if (res[0]) {
            let C = []
            res[1].forEach(element => {
                C.push({
                    text: element.name,
                    value: element.id
                })
                setCostCenters(C);
            });

        }
    }

    // `instance_id` es parámetro (como en getDocuments): sin él, el estado `instance_id` es un
    // arreglo y se enviaría `[]` al backend, que lo castea a bigint y falla.
    const getFacturationOrders = async (instance_id) => {
        let res = await postInfo('/getDocuments', {
            company_id: appInfo.company_id,
            instance_id,
            thirdParty_id,
            status: 'active',
            allowedTypes: ['Facturation Order']
        })
        console.log('Ordenes de facturación: ', res);
        if (res[0]) {
            if (instance_id == undefined) {
                let C = []
                res[1].forEach(element => {
                    C.push({
                        text: `${element.document_type}#${element.ownSerial} - ${element.total}`,
                        value: element
                    })
                });
                setFacturationOrders(C);
            } else {
                for (const element of res[1]) {
                    let attachedItems = await getAttachedServices(element.id);
                    handleAddBlock({
                        docInfo: element,
                        items: attachedItems
                    });
                }
            }
        }
    };

    const getConcepts = async () => {
        let res = await postInfo('/getConcepts', {
            company_id: appInfo.company_id,
            typePlanAccount: appInfo.accountPlanType,
            allowedConcepts: userConfig.access.sections.concepts.overAll ? undefined : userConfig.access.sections.concepts.enabled
        })
        if (res[0]) {
            let C = []
            res[1].forEach(element => {
                C.push({
                    text: `SGA#${element.id} ${element.name}`,
                    value: element
                })
            });
            // Si solo hay un concepto disponible, se auto-selecciona y se fija
            // info.concept_id para ocultar el input y reducir pasos al usuario.
            if (C.length == 1) {
                handleConceptChange(C[0].value);
                setInfo(prev => ({ ...prev, concept_id: C[0].value.id }));
            }
            setConcepts(C)
        } else {
            setConcepts([])
        }
    }


    const getPaymentMethods = async (allowedPaymentMethods) => {
        let res = await postInfo('/getPaymentMethods', {
            company_id: appInfo.company_id,
            allowedPaymentMethods,
            for_wallet: ableCredit ? undefined : false
        })
        if (res[0]) {
            let C = []
            res[1].forEach(element => {
                C.push({
                    text: element.name,
                    value: element
                })
            });
            setPaymentMethods(C);
        }
    }

    const getAttachedServices = async (doc_id) => {
        let res = await postInfo('/getServiceMovements', {
            company_id: appInfo.company_id,
            doc_id
        })
        console.log('Elementos disponibles: ', res)
        if (res[0]) {
            return res[1].map(item => ({
                ...item,
                facturation_description: item.description ?? ''
            }));
        }
    }

    const getDocuments = async (instance_id) => {
        let res = await postInfo('/getDocuments', {
            company_id: appInfo.company_id,
            instance_id,
            thirdParty_id,
            status: 'active',
            // Arreglo temporal de tipo de documentos
            allowedTypes: ['Client Order']
        })
        if (res[0]) {
            if (instance_id == undefined) {
                let C = []
                res[1].forEach(element => {
                    C.push({
                        text: `${element.document_type}#${element.ownSerial}`,
                        value: element
                    })
                });
                setDocuments(C);
            } else {
                for (const element of res[1]) {
                    let attachedItems = await getAttachedServices(element.id);
                    handleAddBlock({
                        docInfo: element,
                        items: attachedItems
                    });
                }
            }
        }
    }

    const getThirdParties = async (id, limit) => {
        let res = await postInfo('/getThirdParties', {
            company_id: appInfo.company_id,
            comercialInfo: true,
            id: id,
            limit: limit
        });
        if (res[0]) {
            let C = [];
            res[1].forEach(element => {
                C.push({
                    text: `${element.names}  ${element.indentification_type}_${element.indentification_number}`,
                    value: element
                })
            });
            setThirdParties(C);
            if (limit == 1) {
                setThirdPartyInfo(C[0].value);
            }
        }
    }

    const loadInvoiceForEdit = async () => {
        if (!editMode || !editDocId) return;

        setDisabled(true);
        setLoading(true);

        try {
            const res = await postInfo("/getDocuments", {
                company_id: appInfo.company_id,
                id: editDocId,
                allowedTypes: ["Sell Invoice", "Institutional Sell Invoice"],
            });

            const invoice = res?.[0] && res?.[1]?.[0];

            if (!invoice) {
                throw new Error("No se encontró la factura de venta.");
            }

            const transactionRes = await postInfo("/getTransactionDetails", {
                company_id: appInfo.company_id,
                doc_id: editDocId,
            });

            if (!transactionRes?.[0]) {
                throw new Error(
                    "No se pudieron cargar los movimientos contables de la factura."
                );
            }

            const activeTransactionDetails = (transactionRes[1] ?? []).filter(
                (detail) => detail.status !== "cancelled"
            );

            setInvoiceType(invoice.document_type);
            setEditTransactionDetails(activeTransactionDetails);

            const cashSettlement = activeTransactionDetails.find(
                (detail) => detail.cashBox_id != null
            );

            setCashBox_id(cashSettlement?.cashBox_id);
            setShift_id(cashSettlement?.shift_id);

            const specialConfig =
                typeof invoice.specialConfig === "string"
                    ? JSON.parse(invoice.specialConfig)
                    : invoice.specialConfig ?? {};

            const singleLine = specialConfig.invoice_items?.length === 1
                && specialConfig.invoice_items[0].service_code === "ITEM-UNICO"
                ? specialConfig.invoice_items[0]
                : undefined;
            if (singleLine) {
                setSingleItemName(singleLine.service_name ?? "");
                setSingleItemDescription(singleLine.description ?? "");
                setFactMode("custome");
            } else {
                setFactMode(specialConfig.content_view === "presets" ? "presets" : "items");
            }

            const savedAllocations = Array.isArray(specialConfig.portfolio_allocations)
                ? specialConfig.portfolio_allocations
                : [];

            setBriefCaseBills(
                savedAllocations.map((allocation) => ({
                    ...allocation,
                    id: allocation.receivable_id,
                    paid_value: Number(allocation.paid_value),
                }))
            );

            // El campo está oculto al editar: se conserva para no sobrescribirlo vacío.
            set_eInvoiceDescription(specialConfig.invoice_customer_description ?? "");

            // edit_items conserva el detalle; las facturas anteriores solo tienen invoice_items.
            let savedItems = specialConfig.edit_items ?? specialConfig.invoice_items;
            let legacyMovements = [];

            if (!Array.isArray(savedItems) || savedItems.length === 0) {
                const movementsRes = await postInfo("/getServiceMovements", {
                    company_id: appInfo.company_id,
                    doc_id: editDocId,
                });

                legacyMovements = movementsRes?.[0] ? movementsRes[1] ?? [] : [];

                if (legacyMovements.length === 0) {
                    throw new Error("No se encontraron líneas guardadas en esta factura.");
                }

                savedItems = legacyMovements.map(movement => ({
                    legacy_movement_id: movement.id,
                    source_doc_id: null,
                    source_movement_id: null,
                    service_id: movement.service_id,
                    units: movement.units,
                    unit_value: movement.unit_value,
                    description: movement.description ?? "",
                }));
            }

            const sourceIds = [
                ...new Set(
                    savedItems
                        .map((item) => item.source_doc_id)
                        .filter((id) => id != null)
                        .map(String)
                ),
            ];

            const manualServiceIds = [
                ...new Set(
                    savedItems
                        .filter((item) => item.source_doc_id == null)
                        .map((item) => item.service_id)
                        .filter((id) => id != null)
                        .map(String)
                ),
            ];

            const [sourceDocsRes, movementsRes, thirdPartyRes] =
                await Promise.all([
                    sourceIds.length
                        ? postInfo("/getDocuments", {
                            company_id: appInfo.company_id,
                            allowedIds: sourceIds,
                        })
                        : Promise.resolve([true, []]),

                    sourceIds.length
                        ? postInfo("/getServiceMovements", {
                            company_id: appInfo.company_id,
                            doc_ids: sourceIds,
                        })
                        : Promise.resolve([true, []]),

                    postInfo("/getThirdParties", {
                        company_id: appInfo.company_id,
                        comercialInfo: true,
                        id: invoice.thirdParty_id,
                        limit: 1,
                    }),
                ]);

            if (!sourceDocsRes?.[0] || !movementsRes?.[0] || !thirdPartyRes?.[0]) {
                throw new Error("No se pudieron cargar los ítems de la factura.");
            }

            const sourceDocs = sourceDocsRes[1] ?? [];
            const sourceMovements = movementsRes[1] ?? [];
            const thirdParty = thirdPartyRes[1]?.[0];

            const catalogRes = legacyMovements.length
                ? [true, []]
                : manualServiceIds.length
                    ? await postInfo("/inventory/getComercialProducts", {
                        company_id: appInfo.company_id,
                        list_id: thirdParty?.thirdPartyPricesList_id ?? undefined,
                        allowedItems: manualServiceIds,
                        type: "service",
                    })
                    : [true, []];

            if (!catalogRes?.[0]) {
                throw new Error("No se pudieron cargar los productos de la factura.");
            }

            const catalog = catalogRes[1] ?? [];

            const buildInvoiceItem = (savedItem) => {
                const original = savedItem.legacy_movement_id != null
                    ? legacyMovements.find(
                        movement => String(movement.id) === String(savedItem.legacy_movement_id)
                    )
                    : savedItem.source_doc_id != null
                        ? sourceMovements.find(
                            movement => String(movement.id) === String(savedItem.source_movement_id)
                        )
                        : catalog.find(
                            product => String(product.product_id) === String(savedItem.service_id)
                        );

                if (!original) {
                    throw new Error(
                        `No se encontró el producto de la factura (ID ${savedItem.service_id}).`
                    );
                }

                const description =
                    savedItem.description ?? original.description ?? "";

                return {
                    ...original,
                    id: savedItem.source_movement_id ?? savedItem.service_id,
                    service_id: savedItem.service_id,
                    product_id: savedItem.service_id,
                    units: Number(savedItem.units),
                    unit_value: Number(savedItem.unit_value),
                    description,
                    facturation_description: description,
                    sell_desc: description,
                    manualPrice: true,
                };
            };

            const itemBlocksToLoad = sourceIds.map((sourceId) => {
                const docInfo = sourceDocs.find(
                    (document) => String(document.id) === sourceId
                );

                if (!docInfo) {
                    throw new Error(
                        `No se encontró el documento origen ${sourceId}.`
                    );
                }

                return {
                    docInfo,
                    items: savedItems
                        .filter(
                            (item) => String(item.source_doc_id) === sourceId
                        )
                        .map(buildInvoiceItem),
                };
            });

            const manualItems = savedItems
                .filter((item) => item.source_doc_id == null)
                .map(buildInvoiceItem);

            if (manualItems.length > 0) {
                itemBlocksToLoad.unshift({ items: manualItems });
            }

            setItemBlocks(itemBlocksToLoad);
            setInfo((previous) => ({ ...previous, ...invoice, cashBox_id: cashSettlement?.cashBox_id, }));
            setThirdParty_id(invoice.thirdParty_id);
            setStore_id(invoice.store_id);
            setDescription(invoice.description ?? "");
            setAttached(invoice.attached ?? "-");
            setTotal(Number(invoice.total) || 0);
            setTotalToPay(Number(invoice.total) || 0);
            setStatus(invoice.status ?? "active");

            if (invoice.instance_id != null) {
                setInstance_id([invoice.instance_id]);
            }

            await getThirdParties(invoice.thirdParty_id, 1);
        } catch (error) {
            addNotification({
                type: "error",
                title: "No se pudo cargar la factura",
                description: error?.message || "Intenta nuevamente.",
            });
            popOutAlert();
        } finally {
            setLoading(false);
            setDisabled(false);
        }
    };
    const getBriefcasesBills = async () => {
        let res = await postInfo('/facturation/getBriefcaseBills', {
            company_id: appInfo.company_id,
            thirdParty_id,
        })
        setBriefCaseBills(res[1]);
    }

    const getProductsAndServices = async () => {
        const stores = userConfig?.access?.stores?.enabled;
        const cellars = userConfig?.access?.cellars?.enabled;
        const products = userConfig?.access?.sections?.products?.enabled;

        const allowedStores = Array.isArray(stores) && stores.length > 1 ? stores : undefined;
        const allowedCellars = Array.isArray(cellars) && cellars.length > 1 ? cellars : undefined;
        const allowedItems = Array.isArray(products) && products.length >= 1 ? products : undefined;

        let res = await postInfo('/inventory/getComercialProducts', {
            company_id: appInfo.company_id,
            allowedStores,
            allowedCellars,
            allowedItems,
            type: 'service',
            list_id: thirdPartyInfo.thirdPartyPricesList_id ?? undefined
        })
        if (res[0]) {
            let C = []
            res[1].forEach(element => {
                C.push({
                    text: `${element.code} ${element.name}`,
                    value: {
                        ...element,
                        areaWidth: '',
                        areaHeight: '',
                        units: isAreaUnit(element.unit_measure) ? 0 : element.units
                    }
                })
            });
            setProductsAndServices(C)
        } else {
            setProductsAndServices([]);
        }
    }


    // Control functions
    const handleTaxes = (items) => {
        const groupedTaxes = items.reduce((acc, item) => {
            if (!item.tax_id) return acc;
            const itemTotal = parseFloat(item.unit_value) * parseFloat(item.units)
            const itemBase = (itemTotal / (1 + (item.tax_rate / 100)))
            const taxTotal = itemBase * (item.tax_rate / 100);
            if (!acc[item.tax_id]) {
                acc[item.tax_id] = {
                    id: item.tax_id,
                    rate: item.tax_rate,
                    name: item.tax_name,
                    total: taxTotal,
                    account: item.tax_account
                };
            } else {
                acc[item.tax_id].total += taxTotal;
            }
            return acc;
        }, {});
        setTaxes(Object.values(groupedTaxes));
    };

    const addPaymentMethod = (newPayment) => {
        if (newPayment.id != undefined) {
            const paymentRow = { ...newPayment, paymentRowId: nextPaymentRowId.current++ };
            setPaymentMethod(prev => [...prev, paymentRow]);
        }
    };
    const removePaymentMethod = (paymentRowId) => {
        setPaymentMethod(prev => prev.filter(item => item.paymentRowId !== paymentRowId));
    };

    const calcTotalFromPayments = () => {
        let newTTl = 0;
        if (paymentMethod.length == 0) {
            if (totalToPay == 0) return;
            setDisabledToSubmit(true);
            setDisabledByValue(true)
            return;
        }
        setPaymentMethod_code(paymentMethod[0].facturation_code);
        paymentMethod.forEach(element => {
            if (element.value != "" && element.value != undefined) {
                newTTl += parseFloat(element.value)
            }
        });
        if (newTTl != totalToPay) {
            setDisabledToSubmit(true);
            setDisabledByValue(true);
        } else {
            setDisabledToSubmit(false);
            setDisabledByValue(false);
        }
        setTotal(newTTl)
        return (newTTl)
    }

    const updatePaymentValue = (paymentRowId, key, newValue) => {
        setPaymentMethod(prev =>
            prev.map(item =>
                item.paymentRowId === paymentRowId
                    ? { ...item, [key]: newValue }
                    : item
            )
        );
    };

    // function for update paid ammount
    const updatePaidAmount = async () => {
        for (let doc of itemBlocks) {
            if (doc.docInfo != undefined) {
                let res = await postInfo('/facturation/updatePaymentDocument', doc.docInfo);
            }
        }
    }

    // function for calculte the paidAmmoount for each document
    const calcPaidAmountDocuments = () => {
        let remainingTotal = total;
        // 1. Creamos un nuevo arreglo para no mutar el estado original directamente
        const updatedDocuments = itemBlocks.map((doc) => {
            // Si ya no queda saldo, el valor pagado es 0
            if (remainingTotal <= 0 || doc.docInfo == undefined) {
                return { ...doc };
            }
            let paymentForThisDoc;
            if (parseFloat(doc.docInfo.pending_value) <= remainingTotal) {
                paymentForThisDoc = parseFloat(doc.docInfo.pending_value);
                remainingTotal -= paymentForThisDoc;
            } else {
                paymentForThisDoc = remainingTotal;
                remainingTotal = 0
            }
            return {
                ...doc,
                docInfo: {
                    ...doc.docInfo,
                    paid_amount: paymentForThisDoc
                }
            };
        });
        // 5. Actualizamos el estado de React
        setItemBlocks(updatedDocuments);
    };

    const setAplyVoucher = (paymentRowId, value) => {
        setPaymentMethod(prev =>
            prev.map(item =>
                item.paymentRowId === paymentRowId
                    ? { ...item, ["aplyVoucher"]: value }
                    : item
            )
        )
    }

    const updateVoucher = (paymentRowId, voucher) => {
        setPaymentMethod(prev =>
            prev.map(item =>
                item.paymentRowId === paymentRowId
                    ? { ...item, ["voucher"]: voucher }
                    : item
            )
        )
    }

    const buildTransactionDetails = () => {
        const transactionDetails = [];

        itemBlocks.forEach(element => {
            element.items.forEach(item => {
                const subtotal = parseFloat(item.units) * parseFloat(item.unit_value) / (1 + (parseFloat(item.tax_rate ?? 0) / 100));

                transactionDetails.push({
                    account_id: item.exit_account,
                    subtotal,
                    total: subtotal,
                    type: item.type == 'service' ? 'serviceMovement' : 'inventoryMovement',
                    nature: documentNature == 'DB' ? 'CR' : 'DB'
                });
            });
        });

        taxes.forEach(tax => {
            transactionDetails.push({
                account_id: tax.account,
                subtotal: tax.total,
                total: tax.total,
                type: 'tax',
                nature: documentNature == 'DB' ? 'CR' : 'DB',
                cashBox_id,
                shift_id,
            });
        });

        paymentMethod.forEach(element => {
            transactionDetails.push({
                account_id: element.account_id,
                subtotal: element.value,
                total: element.value,
                type: 'payment',
                paymentMethod_id: element.id,
                nature: documentNature,
                due_date: addDaysToCurrentDate(thirdPartyInfo.credit_term != undefined ? thirdPartyInfo.credit_term : 0),
                for_wallet: element.for_wallet,
                for_balance: element.for_balance,
                voucher: element.voucher,
                cashBox_id,
                shift_id,
            });
        });

        return transactionDetails;
    };
    const buildSellInvoicePayload = () => ({
        ...FormInfo,
        specialConfig: {
            ...(FormInfo.specialConfig ?? {}),
            invoice_items: buildInvoiceItemSnapshot(),
            // Líneas sin agrupar y con su origen: con ellas se reconstruye el formulario al editar.
            edit_items: buildEditableItems(),
            portfolio_allocations: briefCaseBills.map((bill) => ({
                receivable_id: String(bill.id),
                document_id:
                    bill.document_id != null
                        ? String(bill.document_id)
                        : null,
                paid_value: Number(bill.paid_value),
            })),
            invoice_customer_description: e_invoiceDescription
        },
        user_id: userInfo.user_id,
        transactionDetails: buildTransactionDetails(),
    });

    const printPhisicalInvoice = async(docResult, electronInfo)=>{
        let infoToPrtint = {
            docInfo:{
                doc_id:docResult.id,
                doc_type:FormInfo.doc_type,
                instance_id:selectedInstances[0] ?? undefined,
                description:FormInfo.description,
                customerDescription:e_invoiceDescription,
                concept_id:FormInfo.concept_id,
                ownSerial: docResult.ownSerial,
                total,
                paymentMethod,
                instanceOwnSerial:selectedInstances[0]?.ownSerial ?? undefined 
            },
            thirdPartyInfo:{
                thirdParty_name:thirdPartyInfo.names
            },
            total,
            paymentMethods:paymentMethod,
            electronInfo,
            totalTaxes,
            taxes,
            attachedItems: isSingleItemMode ? [singleItem]
                : (isPresetMode ? itemBlocks.flatMap(getBlockLines) : attachedItems)
        }
        await printSellInvoice(infoToPrtint,appInfo,true);
        await printSellInvoice(infoToPrtint,appInfo,false);
    }

    // Creation Function

    const updateSellInvoice = async () => {
        if (!editDocId) {
            addNotification({
                type: "error",
                title: "No se pudo editar la factura",
                description: "No se recibió el ID de la factura.",
            });
            return;
        }

        if (advancePayments.error) {
            addNotification({
                type: "error",
                title: "Saldo a favor",
                description: advancePayments.error,
            });
            return;
        }

        setDisabled(true);
        setLoading(true);

        try {
            const payload = buildSellInvoicePayload();

            const res = await postInfo("/documents/edit", {
                company_id: appInfo.company_id,
                user_id: userInfo.user_id,
                doc_id: editDocId,
                changes: {
                    description: payload.description ?? "",
                    attached: payload.attached,
                    total: Number(payload.total),
                    subTotal: Number(payload.subTotal ?? payload.total),
                    specialConfig: payload.specialConfig,
                    transactionDetails: payload.transactionDetails,
                    payedBills: payload.payedBills ?? [],
                    concept_id: payload.concept_id,
                    costCenter_id: payload.costCenter_id,
                    bussines_id: payload.bussines_id,
                },
            });

            if (res?.status !== "OK") {
                throw new Error(
                    res?.message || "El servidor no confirmó la actualización."
                );
            }

            addNotification({
                type: "aproved",
                title: "Factura de venta actualizada",
                description: res.message || "Se guardaron los cambios.",
            });

            window.dispatchEvent(new Event("sga:documents-updated"));
            popOutAlert();
            reloadFun?.();
        } catch (error) {
            if ([409, 422].includes(Number(error?.httpStatus))) {
                popOutAlert();
            }

            addNotification({
                type: "error",
                title: "No se pudo actualizar la factura",
                description: error?.message || "Intenta nuevamente.",
            });
        } finally {
            setDisabled(false);
            setLoading(false);
        }
    };

    const createSellInvoice = async () => {
        if (editMode) {
            return updateSellInvoice();
        }
        if (advancePayments.error) {
            addNotification({ type: 'error', title: 'Saldo a favor', description: advancePayments.error });
            return;
        }
        setDisabled(true)
        setLoading(true)
        const sellInvoicePayload = buildSellInvoicePayload();
        let res;
        try {
            res = await postInfo('/facturation/newSellInvoice', sellInvoicePayload);
        } catch (error) {
            addNotification({ type: 'error', title: 'No se pudo registrar el documento', description: error.message || 'Intente nuevamente.' });
            setLoading(false);
            setDisabled(false);
            advancePayments.refresh();
            return;
        }
        if (res.status !== "OK" || !Number.isFinite(Number(res.id))) {
            addNotification({
                type: 'error',
                title: `Error al crear Factura de venta`,
                description: res.message ?? `Error al crear Factura de venta`
            });
            setLoading(false);
            setDisabled(false);
            return;
        }
        if (res.status === "OK") {
            addNotification({
                type: 'aproved',
                title: `Factura de venta #${res.ownSerial} creada correctamente`,
                description: `La factura de venta #${res.ownSerial} fue creada correctamente`
            })
            FormInfo["ownSerial"] = res.ownSerial
            sellInvoicePayload["doc_id"] = res.id
            sellInvoicePayload['instance_id'] = instance_id[0] ?? undefined;
            sellInvoicePayload["ownSerial"] = res.ownSerial;

            // Creation and controll of electronic invoice
            let e_info = electronicInfo;
            if (e_invoice) {
                if (numberingRangesBlocked) {
                    alert('Tu usuario no tiene un rango de numeración de factura electrónica autorizado. Contacta al administrador.');
                    setLoading(false);
                    setDisabled(false);
                    return;
                }
                if (numberingRanges.length > 1 && numberingRange_id == undefined) {
                    alert('Selecciona el rango de numeración antes de emitir la factura electrónica.');
                    setLoading(false);
                    setDisabled(false);
                    return;
                }
                try {
                    e_info = await handleCreationOfEinvoice(res.id);
                } catch (error) {
                    const statusCode = error?.httpStatus;
                    const statusLabel = statusCode
                        ? `Err:${statusCode}${error.statusText ? ` — ${error.statusText}` : ''}`
                        : '';
                    const errorDetails = formatElectronicInvoiceErrors(error?.errors);
                    alert([
                        'Error al emitir factura electrónica:',
                        statusLabel,
                        error?.message ?? 'No fue posible completar la emisión.',
                        errorDetails
                    ].filter(Boolean).join('\n\n'));
                    setLoading(false);
                    setDisabled(false);
                    return;
                }
                if (e_info.id == undefined) {
                    const errorDetails = formatElectronicInvoiceErrors(e_info.errors);
                    alert([
                        'Error al emitir factura electronica:',
                        e_info.message,
                        errorDetails
                    ].filter(Boolean).join('\n\n'));
                    setLoading(false);
                    setDisabled(false);
                    return;
                }

            }

            // Printintg Document Control
            if(isElectron){
                await printCreatedDocument(() => printPhisicalInvoice(res, e_info), addNotification);
            }


            if (!res.replayed) await updatePaidAmount();
        } else {
            addNotification({
                type: 'error',
                title: `Error al crear recibo de caja #`,
                description: `Hubo un problema al crear el recibo de caja #.`
            })
        }
        popOutAlert();
        setLoading(false);
        setDisabled(false);
        reloadFun?.();
        if (instance_id != undefined && instance_id.length == 1) {
            //popInAlert(<ProcessStatusAlert instance_id={instance_id[0]} reloadFun={reloadFun}/>)
        }
    }

    const toAccount = async () => {
        let res = await postInfo('/createTransaction', FormInfo);
        const insertId = parseInt(res[0]);
        if (typeof (insertId) == 'number' && insertId != NaN && insertId != undefined) {
            addNotification({
                type: 'aproved',
                title: `Movimiento contabilizado correctamente`,
                description: `La transacción ${insertId} fue contabilizada correctamente.`
            })
            updateTransactions(insertId);
        } else {
            addNotification({
                type: 'error',
                title: `Error al contabilizar movimiento`,
                description: `Hubo un problema al intentar contabilizar el movimiento ${FormInfo.doc_id} de inventario`
            })
        }
        popOutAlert();
    }

    const updateTransactions = async (id) => {
        let res = await postInfo('/updateTransactionState', {
            status: FormInfo.status == 'active' ? 'posted' : 'draft',
            transaction_id: id
        })
        if (res[0]) {
            addNotification({
                type: 'aproved',
                title: 'Transacciones Actualziadas',
                description: 'Totas las transacciónes fueron actualizadas correctamente.'
            })
        }
    }

    const formatElectronicInvoiceErrors = (errors) => {
        if (!errors) return '';

        if (Array.isArray(errors)) {
            return errors
                .map(error => typeof error === 'string' ? error : JSON.stringify(error))
                .join('\n');
        }

        if (typeof errors === 'object') {
            return Object.entries(errors)
                .flatMap(([field, fieldErrors]) => {
                    const messages = Array.isArray(fieldErrors) ? fieldErrors : [fieldErrors];

                    return messages.map(message => `${field}: ${message}`);
                })
                .join('\n');
        }

        return String(errors);
    }


    const handleCreationOfEinvoice = async (doc_id) => {
        let itemsToFac = [];
        if (isSingleItemMode) {
            itemsToFac.push({
                "code_reference": singleItem.code,
                "name": singleItem.sell_desc ? `${singleItem.name} + ${singleItem.sell_desc}` : singleItem.name,
                "quantity": 1,
                "discount": 0,
                "discount_rate": 0,
                "price": singleItem.unit_value,
                "tax_rate": `${singleItem.tax_rate.toFixed(2)}`,
                "unit_measure_id": 70,
                "standard_code_id": 1,
                "is_excluded": 0,
                "tribute_id": 1,
                "withholding_taxes": []
            });
        }
        else itemBlocks.forEach(element => {
            getBlockLines(element).forEach(line => {
                // Las líneas de preset se ajustan para que cantidad por precio cuadre exacto.
                const isPresetLine = `${line.id}`.startsWith('preset-');
                const exact = isPresetLine ? exactAmounts(line) : null;
                const item = exact
                    ? { ...line, name: `${line.service_name}${exact.suffix}`, units: exact.quantity, unit_value: exact.price }
                    : line;
                const itemName = `${item.name ?? item.service_name ?? ''}`.trim();
                const sellDescription = `${item.facturation_description ?? item.sell_desc ?? ''}`.trim();

                itemsToFac.push(
                    {
                        "code_reference": item.code ? item.code : item.service_id,
                        "name": sellDescription ? `${itemName} + ${sellDescription}` : itemName,
                        "quantity": parseFloat(item.units),
                        "discount": 0,
                        "discount_rate": 0,
                        "price": parseFloat(item.unit_value),
                        "tax_rate": `${Number(item.tax_rate ?? 0).toFixed(2)}`,
                        //"tax_rate": "19.00",
                        "unit_measure_id": 70,
                        "standard_code_id": 1,
                        "is_excluded": 0,
                        "tribute_id": 1,
                        "withholding_taxes": []
                    }
                )
            });
        });
        let res = await newElectronicInvoide({
            company_info: appInfo,
            customer: thirdPartyInfo,
            user_id: userInfo.user_id,
            document: FormInfo,
            items: itemsToFac,
            numbering_range_id: numberingRange_id,
            doc_id
        });
        if (res.status == 'Created') {
            addNotification({
                type: 'aproved',
                title: `Factura Electronica #${res.data.bill.number} creada exitosamente`,
                description: 'Para consultar y previsualizar la factura haga click en esta notificación.',
                onClick: () => {
                    window.open(`${res.data.bill.public_url}`, '_blank', 'noopener,noreferrer')
                    //window.open(`${res.data.bill.public_url}`,'_blank','noopener,noreferrer')
                }
            })
        } else {
            setLoading(false);
            setDisabled(false);
            return ({
                id: undefined,
                code: undefined,
                url: undefined,
                errors: res.data.errors,
                message: res.message
            })
        }
        return ({
            id: res.sga_id.id,
            number:res.data.bill.number,
            code:res.data.bill.cufe,
            url: res.data.bill.public_url,
            qr:res.data.bill.qr,
            qr_image:res.data.bill.qr_image
        })
    }

    const getEffectivePrice = (product, quantity) => {
        const qty = parseInt(quantity) || 0;
        if (!product.price_tiers || product.price_tiers.length === 0) {
            return product.unit_price || 0;
        }
        const applicableTier = [...product.price_tiers]
            .sort((a, b) => b.min_qty - a.min_qty)
            .find(tier => qty >= tier.min_qty);
        return applicableTier
            ? applicableTier.price
            : [...product.price_tiers].sort((a, b) => a.min_qty - b.min_qty)[0].price;
    };

    const validateDocument = async () => {
        if (docRules.length === 0) {
            setDisabled(true);
            console.warn('Documento sin parametrizar');
            return;
        }
        setVisibleError(false);
        if (isPresetMode && !presetsReady) {
            setError('Error de validación: aún no se han cargado los presets de todos los documentos.');
            setVisibleError(true);
            return;
        }
        if (isSingleItemMode) {
            if (allInvoiceItems.length === 0) {
                setError('Error de validación: agrega ítems u órdenes para facturar en un único ítem.');
                setVisibleError(true);
                return;
            }
            if (!singleItem.name) {
                setError('Error de validación: digita el nombre del ítem único.');
                setVisibleError(true);
                return;
            }
        }
        for (const rule of docRules) {
            const res = await executeDocumentAction(rule.action, FormInfo);

            if (res.isValid === false) {
                setError(`Error de validación: ${res.message}`);
                setVisibleError(true);
                return;
            }
        }
        // Execution after all filters temporal, first implementation of doc_rules
        createSellInvoice();
    };

    // Event listeners

    useEffect(() => {
        if (thirdPartyInfo.id != undefined) {
            // Update of crefit conditions of thirdParty
            getProductsAndServices();
            getFacturationOrders();
            setAbleCredit(thirdPartyInfo.credit != undefined ? thirdPartyInfo.credit : 0);
            setAviableCredit(thirdPartyInfo.aviable_credit != undefined ? thirdPartyInfo.aviableCredit : 0);

        }
    }, [thirdPartyInfo])


    useEffect(() => {
        if (thirdPartyInfo.id != undefined) {
            getPaymentMethods();
        }
    }, [aviableCredit, ableCredit])

    useEffect(() => {
        if (instance_id != undefined && instance_id != '') {
            getThirdParties(thirdParty_id, 1)
        }
    }, [instance_id])

    useEffect(() => {
        const providedInstanceId = Array.isArray(InfoParams?.instance_id)
            ? InfoParams.instance_id[0]
            : InfoParams?.instance_id;
        if (providedInstanceId == null || providedInstanceId === '') return;
        getDocuments(providedInstanceId);
    }, [InfoParams?.instance_id]);


    useEffect(() => {
        if (editMode) {
            const invoiceItemsTotal = itemBlocks.reduce(
                (total, block) =>
                    total +
                    (block.items ?? []).reduce(
                        (blockTotal, item) =>
                            blockTotal +
                            Number(item.units || 0) * Number(item.unit_value || 0),
                        0
                    ),
                0
            );

            setTotalToPay(invoiceItemsTotal);
            return;
        }
        if (documents.length > 0) {
            let newTotalToPay = 0;
            itemBlocks.forEach(element => {
                if (element.docInfo == undefined) {
                    let tempTtl = 0;
                    element.items.forEach(element => {
                        tempTtl += (parseFloat(element.unit_value ? element.unit_value : 0) * parseFloat(element.units ? element.units : 0))
                    });
                    newTotalToPay += tempTtl;
                } else {
                    newTotalToPay += (element.docInfo.pending_value != undefined && element.docInfo.pending_value != "" ? parseFloat(element.docInfo.pending_value) : 0);
                }
            });
            setTotalToPay(newTotalToPay);
        }
        if (briefCaseBills.length > 0 && documents.length == 0) {
            let newTotalToPay = 0;
            briefCaseBills.forEach(element => {
                newTotalToPay += (element.paid_value != undefined && element.paid_value != "" ? element.paid_value : 0);
            });
            setTotalToPay(newTotalToPay)
        }

    }, [documents, briefCaseBills, itemBlocks])

    useEffect(() => {
        calcTotalFromPayments();
    }, [paymentMethod, totalToPay]
    )

    useEffect(() => {
        if (
            !editMode ||
            editPaymentRowsLoaded.current ||
            editTransactionDetails.length === 0 ||
            paymentMehtods.length === 0
        ) {
            return;
        }

        const existingPayments = editTransactionDetails.filter(
            (detail) =>
                detail.type === "payment" &&
                detail.paymentMethod_id != null
        );

        const paymentRows = existingPayments.map((detail) => {
            const option = paymentMehtods.find(
                (item) =>
                    String(item.value.id) ===
                    String(detail.paymentMethod_id)
            );

            if (!option) return null;

            return {
                ...option.value,
                value: String(detail.total ?? detail.subTotal ?? ""),
                voucher: detail.voucher ?? "",
                paymentRowId: nextPaymentRowId.current++,
            };
        });

        if (paymentRows.some((payment) => payment === null)) {
            editPaymentRowsLoaded.current = true;
            setDisabledToSubmit(true);
            addNotification({
                type: "error",
                title: "No se pudieron cargar los pagos",
                description:
                    "Uno o más medios de pago de la factura ya no están disponibles para tu usuario.",
            });
            return;
        }

        setPaymentMethod(paymentRows);

        if (existingPayments[0]?.nature) {
            setDocumentNature(existingPayments[0].nature);
        }

        editPaymentRowsLoaded.current = true;
    }, [editMode, editTransactionDetails, paymentMehtods]);

    useEffect(() => {
        if (itemBlocks.length == 0) return;
        let C = [];
        itemBlocks.forEach(element => {
            if (element.items != undefined) {
                element.items.forEach(item => {
                    C.push(item);
                });
            }
        });
        setAttachedItems(C);
    }, [itemBlocks])

    useEffect(() => {
        handleTaxes(attachedItems);
    }, [attachedItems])

    useEffect(() => {
        let totalTax = 0;
        taxes.forEach(element => {
            totalTax += element.total;
        });
        setTotalTaxes(totalTax);
    }, [taxes])

    useEffect(() => {
        getDocumentRules();

        handleUserConfig().then(() => {
            if (editMode) {
                return loadInvoiceForEdit();
            }

            return preloadClientOrders();
        });
    }, []);

    useEffect(() => {
        if (thirdParty_id != undefined) {
            console.log(thirdPartyInfo);
            getDocuments();
            getInstances();
        }
    }, [thirdParty_id])

    useEffect(() => {
    }, [disabled])

    useEffect(() => {
        if (documents.length > 0) {
            calcPaidAmountDocuments();
        }
    }, [total])

    return (
        <div className="FormNewCashRecipt FormNewInvoice">
            {visibleError && (
                <div className="errorContainer">
                    <span>{error}</span>
                    <i title="Ocultar advertencia" className="fa-solid fa-xmark closeErrorBtn" onClick={() => {
                        setVisibleError(false);
                    }} />
                </div>
            )}
            <div className="headForm">
                <BoldTitle text={'Factura de venta'}>
                    <i className="fa-solid fa-file-invoice" />
                </BoldTitle>
                {false && (
                    <>
                        {appConfig?.access?.services?.e_facturation?.use == true && (
                            <LabelValue title={"Generar factura electronica"}>
                                <SwitchOption action={setE_invoice} />
                            </LabelValue>
                        )}
                    </>
                )}
                <div className="valuesCashRecipt">
                    {(instance_id != undefined || mode == 'briefcase_payment') && (
                        <h6 className="valueCashRecipt">Valor a cobrar: $ {formatCurrency(totalToPay)}</h6>
                    )}
                    <h6 className="valueCashRecipt">Valor: $ {formatCurrency(total)}</h6>
                </div>
                <i className="fa-solid fa-xmark closeFormBtn" onClick={() => {
                    popOutAlert();
                }} />
            </div>
            {!loading && (
                <form action="" disabled={disabledToSubmit ? true : disabled} onSubmit={(e) => {
                    e.preventDefault();
                    validateDocument();
                }}>
                    {info.store_id == undefined && (
                        <SearchinList action={setStore_id} title={'Tienda'} placeHolder={'Seleccione la tienda'} list={stores} disabled={disabled} />
                    )}
                    {info.bussines_id == undefined && (
                        <SearchinList action={setBussines_id} title={'Negocio'} placeHolder={'Seleccione el negocio'} list={bussines} disabled={disabled || editMode} />
                    )}
                    {info.costCenter_id == undefined && (
                        <SearchinList action={setCostCenter_id} title={'Centro de costo'} placeHolder={'Seleccione el centro de costo'} list={costCenters} disabled={disabled} />
                    )}
                    <SearchinList value={thirdParty_id} action={handleThirdPartyChange} title={'Cliente'} placeHolder={'Seleccione el cliente'} list={thirdparties} disabled={disabled || InfoParams?.thirdParty_id != undefined} specialOption={
                        <NewElementSelect title={'Crear nuevo'} onClick={() => {
                            popInAlert(<FormNewThirdParties reloadFun={getThirdParties} quickCreation={true} />)
                        }} />
                    } />
                    {info.instance_id == undefined && (
                        <SearchinList action={handleSelectInstance} noActVal={true} title={'Proceso adjunto'} placeHolder={'Seleccione el proceso (opcional)'} list={instances} disabled={editMode || disabled || thirdPartyInfo.id == undefined} />
                    )}
                    <SearchinList action={handleAddDocument} noActVal={true} title={'Documentos'} placeHolder={'Seleccione el documento'} list={documents} disabled={disabled} />
                    {info.concept_id == undefined && (
                        <SearchinList action={handleConceptChange} title={'Concepto'} placeHolder={'Seleccione el concepto'} list={concepts} disabled={disabled} />
                    )}
                    {facturationOrders.length > 0 && (
                        <SearchinList action={handleAddFacturationOrder} noActVal={true} title={'Ordenes de facturación'} placeHolder={'Seleccione el documento (Opcional)'} list={facturationOrders} disabled={editMode || disabled || thirdParty_id == undefined} />
                    )}
                    {!editMode && e_invoice && numberingRanges.length > 1 && (
                        <SearchinList action={handleNumberingRangeChange} title={'Rango de numeración'} placeHolder={'Seleccione el rango de numeración'} list={numberingRanges} disabled={disabled} />
                    )}
                    <div className="facturationModeHeader">
                        <p className="infoFactMode">
                            <i className="bi bi-info-circle-fill" />
                            <span>Seleccione como quiere facturar el contenido de la factura</span>
                        </p>
                        <div className="modeSelector">
                            <SelectOptions action={handleFactMode} defaultValue={{ value: factMode }} objectC={true} title={'Modo'} disabled={disabled} options={[
                                { text: 'Por item', value: 'items' },
                                { text: 'Por Presets', value: 'presets' },
                                { text: 'Un unico item', value: 'custome' },
                            ]} />
                        </div>
                    </div>
                    <div className="gridItemsContainer">
                        {isSingleItemMode && (
                            <div className="itemBlock singleItemBlock">
                                <div className="headBlock">
                                    <strong>Ítem único</strong>
                                    <span>Total: ${moneyFormat(singleItem.unit_value)}</span>
                                </div>
                                <div className="gridItems">
                                    <div className="itemRow">
                                        <strong className="valueItemRow rowInputItem singleItemName">
                                            <FormInput
                                                title={'Nombre del ítem'}
                                                type={'text'}
                                                required={true}
                                                value={singleItemName}
                                                placeholder={`Agrupa ${allInvoiceItems.length} ${allInvoiceItems.length === 1 ? 'ítem' : 'ítems'}`}
                                                disabled={disabled}
                                                action={setSingleItemName}
                                            />
                                        </strong>
                                        <strong className="valueItemRow">Unidades: 1</strong>
                                        <strong className="valueItemRow">Val unidad: {moneyFormat(singleItem.unit_value)}</strong>
                                        <strong className="valueItemRow rowInputItem">
                                            <FormInput
                                                title={'Desc facturación'}
                                                type={'text'}
                                                required={false}
                                                value={singleItemDescription}
                                                placeholder={'Cod #...'}
                                                disabled={disabled}
                                                action={setSingleItemDescription}
                                            />
                                        </strong>
                                        <strong className="valueItemRow">Total: {moneyFormat(singleItem.unit_value)}</strong>
                                    </div>
                                </div>
                            </div>
                        )}
                        {isPresetMode && documentBlocks.length > 0 && (
                            <PresetItemsList
                                blocks={documentBlocks}
                                views={presetViews}
                                disabled={disabled}
                                onRemoveBlock={documentId => handleDeleteBlock(
                                    itemBlocks.findIndex(block => block.docInfo?.id === documentId)
                                )}
                            />
                        )}
                        {!isSingleItemMode && itemBlocks?.map((element, index_block) => (isPresetMode && element.docInfo != undefined) ? null : (
                            <div key={index_block} className="itemBlock">
                                <div className="headBlock">
                                    <strong>
                                        {element.docInfo != undefined ? `${element.docInfo.document_type}#${element.docInfo.ownSerial}` : 'Adicionar producto o servicio'}
                                    </strong>
                                    <span>Total: ${element.docInfo != undefined ? moneyFormat(element.docInfo.pending_value) : 0}</span>
                                    <span className="quitContainer" onClick={() => {
                                        handleDeleteBlock(index_block)
                                    }}>
                                        <i className="fa-solid fa-trash" />
                                    </span>
                                </div>
                                <div className="gridItems">
                                    {element.docInfo != undefined && !editMode && element.items.map((element, index) => (
                                        <div className="itemRow" key={index}>
                                            <UserCard imgSrc={element.service_img} name={element.service_name} />
                                            <strong className="valueItemRow">Unidades: {element.units}</strong>
                                            <strong className="valueItemRow">Val unidad: {moneyFormat(element.unit_value)}</strong>
                                            <strong className="valueItemRow">Total: {moneyFormat(parseFloat(element.units) * parseFloat(element.unit_value))}</strong>
                                        </div>
                                    ))}
                                    {(element.docInfo == undefined || editMode) && element.items.map((element, index) => (
                                        <div className="itemRow" key={index}>
                                            <UserCard imgSrc={element.img} name={element.name} />
                                            {isAreaUnit(element.unit_measure) ? (
                                                <div className="areaDimensionFields">
                                                    <div className="areaDimensionInput">
                                                        <FormInput title={`Ancho (${getAreaLengthUnit(element.unit_measure)})`} type="number" step="any" min="0.000001" required value={element.areaWidth ?? ''} disabled={disabled} action={(value) => handleEditAreaDimension(index_block, index, 'areaWidth', value)} />
                                                    </div>
                                                    <div className="areaDimensionInput">
                                                        <FormInput title={`Alto (${getAreaLengthUnit(element.unit_measure)})`} type="number" step="any" min="0.000001" required value={element.areaHeight ?? ''} disabled={disabled} action={(value) => handleEditAreaDimension(index_block, index, 'areaHeight', value)} />
                                                    </div>
                                                </div>
                                            ) : (
                                                <strong className="valueItemRow rowInputItem">
                                                    <FormInput title="Unidades" type="number" min={0} placeholder={0} required value={element.units || ''} disabled={disabled} action={(value) => handleEditItemDetail(index_block, index, 'units', value)} />
                                                </strong>
                                            )}

                                            <strong className="valueItemRow rowInputItem">
                                                <FormInput
                                                    title={'Val unidad'}
                                                    type={'number'}
                                                    step={0.01}
                                                    min={0}
                                                    required={false}
                                                    defaultValue={element.unit_value}
                                                    placeholder={element.unit_value ?? 0}
                                                    disabled={disabled}
                                                    action={(value) => {
                                                        handleEditItemDetail(index_block, index, 'unit_value', value);
                                                    }}
                                                />
                                            </strong>
                                            <strong className="valueItemRow rowInputItem">
                                                <FormInput
                                                    title={'Desc facturación'}
                                                    type={'text'}
                                                    required={false}
                                                    defaultValue={element.sell_desc ?? ''}
                                                    placeholder={'Cod #...'}
                                                    disabled={disabled}
                                                    action={(value) => {
                                                        handleEditItemDetail(index_block, index, 'sell_desc', value);
                                                    }}
                                                />
                                            </strong>
                                            <strong className="valueItemRow">Total: {moneyFormat(parseFloat(element.units) * parseFloat(element.unit_value))}</strong>
                                        </div>
                                    ))}
                                </div>
                                {element.docInfo == undefined && (
                                    <div className="personalizaedView">
                                        <SearchinList noActVal={true} list={productsAndServices} action={handleAddProductAndService} placeHolder={'+ Agregar producto o servicio'} />
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                    {info.paymentMethod == undefined && (
                        <div className="paymentMehtodsContainer">
                            <SearchinList title={'Metodos de pago'} action={addPaymentMethod} noActVal={true} placeHolder={'Selecione metodos de pago'} list={paymentMehtods} />
                            <div className="gridPaymentMethods">
                                {disabledByValue && (
                                    <span className="warnByValue">
                                        El valor ingresado es menor a el monto del documento,
                                        modifique el valor o agrege un metodo valido.
                                    </span>
                                )}
                                {paymentMethod.map((element) => (
                                    <div key={element.paymentRowId} className={`PaymentMethodCard ${disabledByValue ? 'disabledPaymentMethodCard' : ''}`}>
                                        <div className="payMC">
                                            <strong>{element.name}</strong>
                                            {!element.for_balance && (
                                                <input className="inputPaymentValue" step={0.001} type="number" value={element.value ?? ''} placeholder="$0" onChange={(e) => {
                                                    updatePaymentValue(element.paymentRowId, "value", e.target.value)
                                                }} />
                                            )}
                                            {element.for_balance && (
                                                <input className="inputPaymentValue" step={0.001} min={0} max={advancePayments.availableFor(element)} value={element.value ?? ""} aria-label={`Importe a aplicar de ${element.name}`} type="number" placeholder={`Max $ ${formatCurrency(advancePayments.availableFor(element))}`} onChange={(e) => {
                                                    updatePaymentValue(element.paymentRowId, "value", e.target.value)
                                                }} />
                                            )}
                                            <i title={`Eliminar ${element.name}`} className="fa-solid fa-trash delPaymentBtn" onClick={() => {
                                                removePaymentMethod(element.paymentRowId)
                                            }} />
                                        </div>
                                        {element.for_balance && (
                                            <p className="advanceSummary">Disponible: $ {formatCurrency(advancePayments.availableFor(element))} {element.currency}. Restante: $ {formatCurrency(Math.max(0, advancePayments.availableFor(element) - advancePayments.requestedFor(element)))}.
                                                {advancePayments.advancesFor(element).map(advance => ` Recibo #${advance.ownSerial}: $ ${formatCurrency(advance.available_amount)}.`).join('')}
                                            </p>
                                        )}
                                        {!element.aplyVoucher && (
                                            <button type="button" className="addVoucherToPayment" onClick={() => {
                                                setAplyVoucher(element.paymentRowId, true)
                                            }}>
                                                <i className="fa-solid fa-plus" />
                                                Añadir voucher o referencia a {element.name}
                                            </button>
                                        )}
                                        {element.aplyVoucher && (
                                            <div className="voucherC">
                                                <strong>
                                                    Voucher o referencia
                                                </strong>
                                                <input type="text" value={element.voucher ?? ''} placeholder="Ej: AR23..." onChange={(e) => {
                                                    updateVoucher(element.paymentRowId, e.target.value);
                                                }} />
                                                <i title={`Eliminar ${element.name}`} className="fa-solid fa-trash delPaymentBtn" onClick={() => {
                                                    setAplyVoucher(element.paymentRowId, false)
                                                }} />
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                    <FormInput title={'Descripción (Interna)'} textArea={true} placeholder={'Descripción'} value={description ?? ""} action={setDescription} disabled={disabled} />
                    {!editMode && <FormInput title={"Descripción (Factura electrónica)"} textArea={true} placeholder={"Anotación o descripción de la factura de venta electrónica"} action={set_eInvoiceDescription} disabled={disabled} />}
                    <FileInput category="files" action={setAttached} placeholder={'Adjuntar comprobante'} disabled={disabled} setDisabled={setDisabled} multiple={true} />
                    <div className="actionsForm">
                        <FormButton className="facturationOrderPreviewButton" text={'Previsualizar'} disabled={disabled || loading} onClick={handlePreview} type="button" children={<i className="bi bi-eye" />} />
                        <FormButton text={'Cancelar'} negative={true} disabled={disabled} onClick={() => popOutAlert()} type="button" />
                        <FormButton className={disabledByValue ? 'disabledByValueBtn' : ''} text={disabledByValue ? "El valor ingresado no es válido" : editMode ? "Guardar cambios" : "Crear factura de venta"} disabled={disabledToSubmit || disabled || Boolean(advancePayments.error)} loading={loading} />
                    </div>
                </form>
            )}
            {loading && (
                <LoadingSpace title={'Cargando información'} />
            )}
        </div>
    )
}
