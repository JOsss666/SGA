import { useCustomerAdvances } from "../../../../utils/useCustomerAdvances";
import { useEffect, useState } from "react";
import { useAlert, useAppInfo, useNotifications } from "../../../../context/context";
import { BoldTitle } from "../../components/BoldTitle";
import { SearchinList } from "../../components/SearchInList";
import { FormInput } from "../../components/FormInput";
import { InputFiles } from "../../components/InputFiles";
import { FormButton } from "../../components/FormButton";
import './FormNewCashRecipt.css'
import { FileInput } from "../../components/FileInput";
import { LoadingSpace } from "../LoadingSpace";
import { newElectronicInvoide, postInfo, printCashRecipt } from "../../../../utils/functions";
import { NewElementSelect } from "../../components/NewElementSelect";
import { FormNewThirdParties } from "./FormNewThirdParties";
import { ProcessStatusAlert } from "../Alerts/ProcessStatusAlert";
import { isElectron } from "../../../../App";
import { LabelValue } from "../../components/LabelValue";

export function FormNewCashRecipt({ InfoParams, reloadFun, process_instance_id, editMode = false } = {}) {
    const editDocId = InfoParams?.doc_id;

    // Requieremnets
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
    const [documents, setDocuments] = useState([]);
    const [cashBoxes, setCashBoxes] = useState([]);
    // BirefCase Bills requirements
    const [briefCaseBills, setBriefCaseBills] = useState([]);

    // control
    const [mode, setMode] = useState('process_instance');
    const [loading, setLoading] = useState();
    const [disabled, setDisabled] = useState();
    const [disabledByValue, setDisabledByValue] = useState(false);
    // control of credit conditions of thirdParty
    const [ableCredit, setAbleCredit] = useState(false);
    const [aviableCredit, setAviableCredit] = useState(0);
    // Control of the conditions of the document
    const [documentNature, setDocumentNature] = useState('DB');
    // Control of electronic facturation
    const [e_invoice, setE_invoice] = useState(false);

    // form info
    const [thirdParty_id, setThirdParty_id] = useState(InfoParams?.thirdParty_id);
    const [thirdPartyInfo, setThirdPartyInfo] = useState({});
    const [paymentMethod, setPaymentMethod] = useState([]);
    const [requestId] = useState(() => crypto.randomUUID());
    const [requestStartedAt] = useState(() => Date.now());
    const advancePayments = useCustomerAdvances(appInfo.company_id, thirdParty_id, paymentMethod);
    useEffect(() => {
        setPaymentMethod(previous => previous.map(method => method.for_balance ? { ...method, value: '' } : method));
    }, [thirdParty_id]);
    const [bussines_id, setBussines_id] = useState();
    const [store_id, setStore_id] = useState();
    const [costCenter_id, setCostCenter_id] = useState();
    const [total, setTotal] = useState(0);
    // Valor indicativo d a pagar
    const [totalToPay, setTotalToPay] = useState(0);
    const [description, setDescription] = useState();
    const [attached, setAttached] = useState('-');
    const [instance_id, setInstance_id] = useState();
    const [instanceOwnSerial, setInstanceOwnSerial] = useState();
    const [step_id, setStep_id] = useState();
    const [concept_id, setConcept_id] = useState();
    const [conceptAccount_id, setConcept_account_id] = useState();
    const [isAdvanceReceipt, setIsAdvanceReceipt] = useState(false);
    const [cashBox_id, setCashBox_id] = useState();
    const [shift_id, setShift_id] = useState();
    const [status, setStatus] = useState('active');

    // Object FormInfo
    let FormInfo = {
        paymentMethod,
        request_id: requestId,
        store_id,
        costCenter_id,
        description,
        concept_id,
        company_id: appInfo.company_id,
        created_by: userInfo.user_id,
        thirdParty_id,
        thirdParty_name: thirdPartyInfo.names,
        bussines_id,
        doc_type: 'Cash Recipt',
        status,
        subTotal: total,
        total,
        attached,
        instance_id,
        instances: [{ id: instance_id, step_id: step_id }],
        instanceOwnSerial,
        step_id,
        payedBills: briefCaseBills,
        cashBox_id
    }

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

    const addDaysToCurrentDate = (days) => {
        const date = new Date(requestStartedAt); // Mantener la fecha estable en los reintentos
        // Sumamos los días usando setDate y getDate para manejar cambios de mes/año automáticamente
        date.setDate(date.getDate() + parseInt(days));
        // Retornamos en formato ISO (YYYY-MM-DD) 
        return date.toISOString().split('T')[0];
    };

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

            // overAll → sin filtro (todas las cajas); si no → solo las habilitadas ([] = ninguna)
            await getCashBoxes(
                userConfig.access.sections.cashBoxes.overAll
                    ? undefined
                    : (userConfig?.access?.sections?.cashBoxes?.enabled ?? [])
            );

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

        if (temInfo != {}) {
            setInfo(previous => ({ ...previous, ...temInfo }));
        }
        setLoading(false);
        setDisabled(false);
    }

    let handleConceptChange = (element) => {
        if (element.id != undefined) {
            setConcept_id(element.id);
            setIsAdvanceReceipt(element.for_balance === true);
            setDocumentNature(element.for_cashExit ? "CR" : "DB");
            setConcept_account_id(element.account_id);
            if (element.for_wallet && !element.for_balance) {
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

    useEffect(() => {
    }, [documentNature])

    const handleThirdPartyChange = (element) => {
        setThirdParty_id(element.id);
        setThirdPartyInfo(element);
    }

    const handleCashBoxChange = (element) => {
        if (element.id != undefined) {
            setCashBox_id(element.id)
            setShift_id(element.shift_id)
        }
    }

    useEffect(() => {
        const initializeForm = async () => {
            await handleUserConfig();

            if (editMode && editDocId) {
                await loadCashReceiptForEdit();
            }
        };

        initializeForm();
    }, []);

    // Getters of info

    const handleSelectInstance = (element) => {
        setInstance_id(element.id)
        setStep_id(element.step_id)
        setInstanceOwnSerial(element.ownSerial)
        setThirdParty_id(element.thirdParty_id)
        setInfo(prevInfo => ({
            ...prevInfo,            // Mantenemos todas las propiedades actuales (nombre, fecha, etc.)
            thirdParty_id: element.thirdParty_id // Sobrescribimos solo el ID del tercero
        }));
        if (element.id != undefined) {
            getDocuments(element.id);
        }
        calcTotalFromPayments();
    }

    const getInstances = async (allowedInstances, allowedTypes) => {
        let res = await postInfo('/process/getProcessInstances', {
            company_id: appInfo.company_id,
            status: ['active']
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

    const getCashBoxes = async (allowedCashBoxes) => {
        let res = await postInfo('/facturation/getCashBoxes', {
            company_id: appInfo.company_id
            //user_id:userInfo.user_id
        })
        if (res[0]) {
            let C = [];
            res[1].forEach(element => {
                C.push({
                    text: element.name,
                    value: element,
                    allowedCashBoxes: allowedCashBoxes
                })
            });
            if (C.length == 1) {
                handleCashBoxChange(C[0].value);
            }
            setCashBoxes(C);
        }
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

    const getConcepts = async () => {
        let res = await postInfo('/getConcepts', {
            company_id: appInfo.company_id,
            typePlanAccount: appInfo.accountPlanType,
            allowedConcepts: userConfig.access.sections.concepts.overAll ? undefined : userConfig.access.sections.concepts.enabled
        })
        if (res[0]) {
            const preset = res[1].find(element => String(element.id) === String(info.concept_id));
            if (preset) handleConceptChange(preset);
            let C = []
            res[1].forEach(element => {
                C.push({
                    text: `SGA#${element.id} ${element.name}`,
                    value: element
                })
                setConcepts(C)
            });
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


    const getDocuments = async (instance_id) => {
        let res = await postInfo('/getDocuments', {
            company_id: appInfo.company_id,
            instance_id,
            status: 'active',
            // Arreglo temporal de tipo de documentos
            allowedTypes: ['Client Order']
        })
        if (res[0]) {
            setDocuments(res[1]);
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

    const getBriefcasesBills = async (
        creationDocumentId,
        selectedThirdPartyId = thirdParty_id
    ) => {
        const res = await postInfo("/facturation/getBriefcaseBills", {
            company_id: appInfo.company_id,
            thirdParty_id: selectedThirdPartyId,
            creation_document_id: creationDocumentId ?? null,
        });

        if (res?.[0]) {
            setBriefCaseBills(res[1] ?? []);
        }
    };

    const loadCashReceiptForEdit = async () => {
        if (!editMode || !editDocId) return;

        setLoading(true);
        setDisabled(true);

        try {
            const [documentsRes, transactionsRes, detailsRes] = await Promise.all([
                postInfo("/getDocuments", {
                    company_id: appInfo.company_id,
                    id: editDocId,
                    allowedTypes: ["Cash Recipt"],
                }),
                postInfo("/getTransactions", {
                    company_id: appInfo.company_id,
                }),
                postInfo("/getTransactionDetails", {
                    company_id: appInfo.company_id,
                    doc_id: editDocId,
                }),
            ]);

            const receipt = documentsRes?.[0]
                ? documentsRes[1]?.find(
                    (item) => String(item.id) === String(editDocId)
                )
                : null;

            const transaction = transactionsRes?.[0]
                ? transactionsRes[1]?.find(
                    (item) => String(item.doc_id) === String(editDocId)
                )
                : null;

            if (!receipt || !transaction || !detailsRes?.[0]) {
                throw new Error("No se pudo cargar toda la información del recibo.");
            }

            const details = (detailsRes[1] ?? []).filter(
                (detail) =>
                    String(detail.status).toLowerCase() !== "cancelled" &&
                    String(detail.status).toLowerCase() !== "canceled"
            );

            const paymentMethodsRes = await postInfo("/getPaymentMethods", {
                company_id: appInfo.company_id,
            });

            const availableMethods = paymentMethodsRes?.[0]
                ? paymentMethodsRes[1] ?? []
                : [];

            const paymentDetails = details.filter(
                (detail) => detail.type === "payment"
            );

            const loadedMethods = paymentDetails.map((detail) => {
                const method = availableMethods.find(
                    (item) =>
                        String(item.id) === String(detail.paymentMethod_id)
                );

                if (!method) {
                    throw new Error(
                        `No se encontró el medio de pago ${detail.paymentMethod_id}.`
                    );
                }

                return {
                    ...method,
                    value: detail.total,
                    voucher: detail.voucher ?? "",
                    aplyVoucher: Boolean(detail.voucher),
                    cashBox_id: detail.cashBox_id,
                    shift_id: detail.shift_id,
                };
            });

            const conceptsRes = await postInfo("/getConcepts", {
                company_id: appInfo.company_id,
                typePlanAccount: appInfo.accountPlanType,
            });

            const concept = conceptsRes?.[0]
                ? (conceptsRes[1] ?? []).find(
                    (item) =>
                        String(item.id) === String(transaction.concept_id)
                )
                : null;

            const thirdPartyRes = await postInfo("/getThirdParties", {
                company_id: appInfo.company_id,
                comercialInfo: true,
                id: receipt.thirdParty_id,
                limit: 1,
            });

            const thirdParty = thirdPartyRes?.[0]
                ? thirdPartyRes[1]?.[0]
                : null;

            const specialConfig =
                typeof receipt.specialConfig === "string"
                    ? JSON.parse(receipt.specialConfig || "{}")
                    : receipt.specialConfig ?? {};

            const billsRes = await postInfo("/facturation/getBriefcaseBills", {
                company_id: appInfo.company_id,
                thirdParty_id: receipt.thirdParty_id,
                creation_document_id: editDocId,
            });

            const allocations = new Map(
                (specialConfig.portfolio_allocations ?? []).map((allocation) => [
                    String(allocation.receivable_id),
                    allocation,
                ])
            );

            const sourceAllocations = new Map(
                (specialConfig.source_document_allocations ?? []).map((allocation) => [
                    String(allocation.doc_id),
                    allocation,
                ])
            );

            const sourceDocumentsRes = receipt.instance_id
                ? await postInfo("/getDocuments", {
                    company_id: appInfo.company_id,
                    instance_id: receipt.instance_id,
                    status: "active",
                    allowedTypes: ["Client Order"],
                })
                : [true, []];

            const sourceDocuments = sourceDocumentsRes?.[0]
                ? (sourceDocumentsRes[1] ?? []).map((sourceDocument) => {
                    const previousAllocation = sourceAllocations.get(
                        String(sourceDocument.id)
                    );

                    return {
                        ...sourceDocument,
                        pending_value:
                            Number(sourceDocument.pending_value ?? 0) +
                            Number(previousAllocation?.paid_value ?? 0),
                    };
                })
                : [];

            setDocuments(sourceDocuments);

            const bills = billsRes?.[0] ? billsRes[1] ?? [] : [];

            setBriefCaseBills(
                bills.map((bill) => ({
                    ...bill,
                    paid_value:
                        allocations.get(String(bill.id))?.paid_value ?? "",
                }))
            );

            setInfo((previous) => ({
                ...previous,
                ...receipt,
                cashBox_id: paymentDetails[0]?.cashBox_id,
            }));
            setThirdParty_id(receipt.thirdParty_id);
            setThirdPartyInfo(thirdParty ?? {});
            setStore_id(transaction.store_id);
            setBussines_id(transaction.bussines_id);
            setCostCenter_id(transaction.costCenter_id);
            setConcept_id(transaction.concept_id);
            setConcept_account_id(concept?.account_id);
            setDocumentNature(paymentDetails[0]?.nature ?? "DB");
            setIsAdvanceReceipt(concept?.for_balance === true);
            setMode(
                concept?.for_wallet && !concept?.for_balance
                    ? "briefcase_payment"
                    : "process_instance"
            );
            setCashBox_id(paymentDetails[0]?.cashBox_id);
            setShift_id(paymentDetails[0]?.shift_id);
            setPaymentMethod(loadedMethods);
            setDescription(receipt.description ?? "");
            setAttached(receipt.attached ?? "-");
            setTotal(Number(receipt.total) || 0);
            setStatus(receipt.status ?? "active");
            setInstance_id(receipt.instance_id);
        } catch (error) {
            addNotification({
                type: "error",
                title: "No se pudo cargar el recibo",
                description: error?.message ?? "Intenta nuevamente.",
            });
            popOutAlert();
        } finally {
            setLoading(false);
            setDisabled(false);
        }
    };


    // Control functions

    const addPaymentMethod = (newPayment) => {
        if (newPayment.id != undefined) {
            setPaymentMethod(prev => {
                // Verificamos si ya existe un objeto con ese ID
                const exists = prev.some(item => item.id === newPayment.id);
                if (exists) {
                    // Opcional: Podrías lanzar una alerta o simplemente no hacer nada
                    console.warn("Este método de pago ya ha sido agregado.");
                    alert(`El metodo de pago ${newPayment.name} ya fue agregado`)
                    return prev;
                }
                // Si no existe, lo agregamos al array
                return [...prev, newPayment];
            });
        }
    };
    const removePaymentMethod = (id) => {
        setPaymentMethod(prev => prev.filter(item => item.id !== id));
    };

    const calcTotalFromPayments = () => {
        let newTTl = 0;

        paymentMethod.forEach((element) => {
            if (element.value !== "" && element.value !== undefined) {
                newTTl += parseFloat(element.value) || 0;
            }
        });

        if (mode === "briefcase_payment") {
            setDisabled(false);
            setDisabledByValue(false);
        } else if (instance_id !== undefined && !isAdvanceReceipt) {
            if (newTTl > totalToPay) {
                setDisabled(true);
                setDisabledByValue(true);
            } else {
                setDisabled(false);
                setDisabledByValue(false);
            }
        }

        if (isAdvanceReceipt) {
            setDisabledByValue(false);
            setDisabled(false);
        }

        setTotal(newTTl);
        return newTTl;
    };

    const updatePaymentValue = (id, key, newValue) => {
        setPaymentMethod(prev =>
            prev.map(item =>
                item.id === id
                    ? { ...item, [key]: newValue }
                    : item
            )
        );
    };

    const setAplyVoucher = (id, value) => {
        setPaymentMethod(prev =>
            prev.map(item =>
                item.id === id
                    ? { ...item, ["aplyVoucher"]: value }
                    : item
            )
        )
    }

    const updateVoucher = (id, voucher) => {
        setPaymentMethod(prev =>
            prev.map(item =>
                item.id === id
                    ? { ...item, ["voucher"]: voucher }
                    : item
            )
        )
    }

    const buildTransactionDetails = () => {
        const transactionDetails = [];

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

        transactionDetails.push({
            account_id: conceptAccount_id,
            subtotal: total,
            total: total,
            type: 'operation',
            nature: documentNature == 'DB' ? 'CR' : 'DB'
        });

        return transactionDetails;
    }

    const buildSourceDocumentAllocations = () => {
        let remaining = Math.max(0, Number(total) || 0);

        return documents.flatMap((document) => {
            const pending = Math.max(0, Number(document.pending_value) || 0);
            const paidValue = Math.min(pending, remaining);
            remaining -= paidValue;

            return paidValue > 0
                ? [{ doc_id: String(document.id), paid_value: Number(paidValue.toFixed(2)) }]
                : [];
        });
    };

    const buildCashReceiptPayload = () => ({
        ...FormInfo,
        user_id: userInfo.user_id,
        // Solo enviamos las carteras con un abono válido (> 0). Las que el usuario
        // dejó vacías o en 0 no se pagan en este recibo y no deben viajar al backend.
        payedBills: briefCaseBills.filter(bill => {
            const value = Number(bill.paid_value);
            return Number.isFinite(value) && value > 0;
        }),
        source_document_allocations: buildSourceDocumentAllocations(),
        transactionDetails: buildTransactionDetails()
    });


    // Function for control payments of BirefCaseBills
    const updateBriefCasePayedValue = (newValue, id) => {
        setBriefCaseBills(prev =>
            prev.map(item =>
                item.id === id
                    ? { ...item, ["paid_value"]: newValue != "" ? newValue : 0 }
                    : item
            )
        );
    }

    // function for update paid ammount
    const updatePaidAmount = async () => {
        for (let doc of documents) {
            let res = await postInfo('/facturation/updatePaymentDocument', doc);
        }
    }

    // function for calculte the paidAmmoount for each document
    const calcPaidAmountDocuments = () => {
        let remainingTotal = total;
        // 1. Creamos un nuevo arreglo para no mutar el estado original directamente
        const updatedDocuments = documents.map((doc) => {
            // Si ya no queda saldo, el valor pagado es 0
            if (remainingTotal <= 0) {
                return { ...doc };
            }
            let paymentForThisDoc;
            if (parseFloat(doc.pending_value) <= remainingTotal) {
                paymentForThisDoc = parseFloat(doc.pending_value);
                remainingTotal -= paymentForThisDoc;
            } else {
                paymentForThisDoc = remainingTotal;
                remainingTotal = 0
            }
            return {
                ...doc,
                paid_amount: paymentForThisDoc
            };
        });
        // 5. Actualizamos el estado de React
        setDocuments(updatedDocuments);
    };

    // Creation Function

    const updateCashReceipt = async () => {
        if (!editDocId) {
            addNotification({ type: "error", title: "No se pudo editar", description: "No se recibió el ID del recibo." });
            return;
        }

        if (advancePayments.error) {
            addNotification({ type: "error", title: "Saldo a favor", description: advancePayments.error });
            return;
        }

        setDisabled(true);
        setLoading(true);

        try {
            const payload = buildCashReceiptPayload();
            const res = await postInfo("/documents/edit", {
                company_id: appInfo.company_id,
                user_id: userInfo.user_id,
                doc_id: editDocId,
                changes: payload,
            });

            if (res?.status !== "OK") {
                throw new Error(res?.message || "No se pudo actualizar el recibo.");
            }

            addNotification({
                type: "aproved",
                title: "Recibo de caja actualizado",
                description: `El recibo #${editDocId} se actualizó correctamente.`,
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
                title: "No se pudo actualizar el recibo",
                description: error?.message || "Intenta nuevamente.",
            });
        } finally {
            setDisabled(false);
            setLoading(false);
        }
    };

    const createCashRecipt = async () => {
        if (advancePayments.error) {
            addNotification({ type: 'error', title: 'Saldo a favor', description: advancePayments.error });
            return;
        }
        if (isAdvanceReceipt && paymentMethod.some(method => method.for_balance || method.for_wallet)) {
            addNotification({ type: 'error', title: 'Medio de recaudo inválido', description: 'Retire los medios de crédito o saldo a favor para recibir un anticipo.' });
            return;
        }
        setDisabled(true)
        setLoading(true)
        const cashReceiptPayload = buildCashReceiptPayload();
        let res;
        try {
            res = await postInfo('/facturation/newCashRecipt', cashReceiptPayload);
        } catch (error) {
            addNotification({ type: 'error', title: 'No se pudo registrar el documento', description: error.message || 'Intente nuevamente.' });
            setLoading(false);
            setDisabled(false);
            advancePayments.refresh();
            return;
        }
        if (res.status === "OK" && Number.isFinite(Number(res.id))) {
            addNotification({
                type: 'aproved',
                title: `Recibo de caja #${res.id} creado correctamente`,
                description: `El recibo de caja #${res.id} fue creado correctamente`
            })
            cashReceiptPayload["doc_id"] = res.id
            cashReceiptPayload['instance_id'] = instance_id;
            cashReceiptPayload["ownSerial"] = res.ownSerial;
            if (isElectron) {
                await printCashRecipt(cashReceiptPayload, appInfo, true);
                await printCashRecipt(cashReceiptPayload, appInfo, false);
            }
        } else {
            addNotification({
                type: 'error',
                title: `Error al crear recibo de caja #`,
                description: res.message ?? `Hubo un problema al crear el recibo de caja #.`
            })
        }
        popOutAlert();
        setLoading(false);
        setDisabled(false);
        reloadFun?.();
        if (instance_id != undefined) {
            popInAlert(<ProcessStatusAlert instance_id={instance_id} reloadFun={reloadFun} />)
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

    // --  Events Listeners

    useEffect(() => {
        calcTotalFromPayments();
    }, [paymentMethod, isAdvanceReceipt])

    useEffect(() => {
    }, [briefCaseBills])

    useEffect(() => {
        if (documents.length > 0) {
            const newTotalToPay = documents.reduce(
                (total, element) => total + (Number(element.pending_value) || 0),
                0
            );

            setTotalToPay(newTotalToPay);
        }

        if (briefCaseBills.length > 0 && documents.length === 0) {
            const newTotalToPay = briefCaseBills.reduce((total, element) => {
                const available = editMode
                    ? element.editable_pending_amount ?? element.pending_amount ?? 0
                    : element.paid_value ?? 0;

                return total + (Number(available) || 0);
            }, 0);

            setTotalToPay(newTotalToPay);
        }

        calcTotalFromPayments();
    }, [documents, briefCaseBills, editMode]);

    useEffect(() => {
        if (thirdPartyInfo.id != undefined) {
            // Update of crefit conditions of thirdParty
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
        if (documents.length > 0) {
            calcPaidAmountDocuments();
        }
    }, [total])

    return (
        <div className="FormNewCashRecipt">
            <div className="headForm">
                <BoldTitle text={documentNature == 'DB' ? 'Recibo de caja' : 'Nuevo Egreso'}>
                    <i className="fa-solid fa-receipt" />
                </BoldTitle>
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
                <form action="" disabled={disabled} onSubmit={(e) => {
                    e.preventDefault();
                    editMode ? updateCashReceipt() : createCashRecipt();
                    /*newElectronicInvoide({
                        company_info:appInfo,
                        customer:thirdPartyInfo,
                        user_id:userInfo.user_id,
                        document:FormInfo
                    });*/
                }}>
                    {info.store_id == undefined && (
                        <SearchinList action={setStore_id} title={'Tienda'} placeHolder={'Seleccione la tienda'} list={stores} disabled={disabled} />
                    )}
                    {info.bussines_id == undefined && (
                        <SearchinList action={setBussines_id} title={'Negocio'} placeHolder={'Seleccione el negocio'} list={bussines} disabled={disabled} />
                    )}
                    {info.costCenter_id == undefined && (
                        <SearchinList action={setCostCenter_id} title={'Centro de costo'} placeHolder={'Seleccione el centro de costo'} list={costCenters} disabled={disabled} />
                    )}
                    {info.instance_id == undefined && (
                        <SearchinList action={handleSelectInstance} title={'Proceso adjunto'} placeHolder={'Seleccione el proceso (opcional)'} list={instances} disabled={disabled} />
                    )}
                    {info.thirdParty_id == undefined && (
                        <SearchinList action={handleThirdPartyChange} title={'Cliente'} placeHolder={'Seleccione el cliente'} list={thirdparties} disabled={disabled} specialOption={
                            <NewElementSelect title={'Crear nuevo'} onClick={() => {
                                popInAlert(<FormNewThirdParties reloadFun={getThirdParties} quickCreation={true} />)
                            }} />
                        } />
                    )}
                    {info.concept_id == undefined && (
                        <SearchinList action={handleConceptChange} title={'Concepto'} placeHolder={'Seleccione el concepto'} list={concepts} disabled={disabled} />
                    )}
                    {info.cashBox_id == undefined && (
                        <SearchinList action={handleCashBoxChange} title={'Caja'} placeHolder={'Seleccione la caja'} list={cashBoxes} disabled={disabled} />
                    )}
                    {mode == 'briefcase_payment' && (
                        <div className="aviableBriefCaseContainer">
                            <h6>Cuentas por cobrar</h6>
                            <div className="gridBirefCaseBills">
                                {briefCaseBills.map((element, index) => (
                                    <div key={index} className="briefCaseCard">
                                        <strong>{`${element.process_code != undefined ? element.process_code : '--'}#${element.instance_id != undefined ? element.instance_id : '---'}`}</strong>
                                        <span>Valor: {formatCurrency(element.editable_pending_amount ?? element.pending_amount ?? 0)}</span>
                                        <span>Vence: {formatDate(element.due_date)}</span>
                                        <input type="number" min={0} max={element.editable_pending_amount ?? element.pending_amount} step={0.1} value={element.paid_value ?? ""} disabled={disabled} placeholder="$ 0" onChange={(e) => updateBriefCasePayedValue(e.target.value, element.id)} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                    {isAdvanceReceipt && <p role="status">Este concepto registrará el valor recibido como anticipo del tercero. Seleccione cómo recibió el dinero.</p>}
                    {info.paymentMethod == undefined && (
                        <div className="paymentMehtodsContainer">
                            <SearchinList title={'Metodos de pago'} action={addPaymentMethod} noActVal={true} placeHolder={'Selecione metodos de pago'} list={isAdvanceReceipt ? paymentMehtods.filter(option => !option.value.for_balance && !option.value.for_wallet) : paymentMehtods} />
                            <div className="gridPaymentMethods">
                                {disabledByValue && (
                                    <span className="warnByValue">
                                        El valor ingresado supera el monto maximo del documento,
                                        modifique el valor o agrege un metodo de pago para saldo a favor.
                                    </span>
                                )}
                                {paymentMethod.map((element, index) => (
                                    <div key={index} className={`PaymentMethodCard ${disabledByValue ? 'disabledPaymentMethodCard' : ''}`}>
                                        <div className="payMC">
                                            <strong>{element.name}</strong>
                                            {!element.for_balance && (
                                                <input className="inputPaymentValue" step={0.001} type="number" placeholder="$0" value={element.value ?? ""} onChange={(e) => updatePaymentValue(element.id, "value", e.target.value)} />
                                            )}
                                            {element.for_balance && (
                                                <input className="inputPaymentValue" step={0.001} min={0} max={advancePayments.availableFor(element)} value={element.value ?? ""} aria-label={`Importe a aplicar de ${element.name}`} type="number" placeholder={`Max $ ${formatCurrency(advancePayments.availableFor(element))}`} onChange={(e) => updatePaymentValue(element.id, "value", e.target.value)} />
                                            )}
                                            <i title={`Eliminar ${element.name}`} className="fa-solid fa-trash delPaymentBtn" onClick={() => removePaymentMethod(element.id)} />
                                        </div>
                                        {element.for_balance && (
                                            <p className="advanceSummary">Disponible: $ {formatCurrency(advancePayments.availableFor(element))} {element.currency}. Restante: $ {formatCurrency(Math.max(0, advancePayments.availableFor(element) - advancePayments.requestedFor(element)))}.
                                                {advancePayments.advancesFor(element).map(advance => ` Recibo #${advance.ownSerial}: $ ${formatCurrency(advance.available_amount)}.`).join('')}
                                            </p>
                                        )}
                                        {!element.aplyVoucher && (
                                            <button type="button" className="addVoucherToPayment" onClick={() => setAplyVoucher(element.id, true)}>
                                                <i className="fa-solid fa-plus" />
                                                Añadir voucher o referencia a {element.name}
                                            </button>
                                        )}
                                        {element.aplyVoucher && (
                                            <div className="voucherC">
                                                <strong>Voucher o referencia</strong>
                                                <input type="text" placeholder="Ej: AR23..." value={element.voucher ?? ""} onChange={(e) => updateVoucher(element.id, e.target.value)} />
                                                <i title={`Eliminar ${element.name}`} className="fa-solid fa-trash delPaymentBtn" onClick={() => setAplyVoucher(element.id, false)} />
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                    <FormInput title={'Descripción'} textArea={true} placeholder={'Descripción'} action={setDescription} disabled={disabled} />
                    <FileInput category="files" action={setAttached} placeholder={'Adjuntar comprobante'} disabled={disabled} setDisabled={setDisabled} multiple={true} />
                    <FormButton className={disabledByValue ? 'disabledByValueBtn' : ''} text={editMode ? "Guardar cambios" : "Crear recibo de caja"} disabled={disabled || Boolean(advancePayments.error)} loading={loading} />
                </form>
            )}
            {loading && (
                <LoadingSpace title={'Cargando información'} />
            )}
        </div>
    )
}
