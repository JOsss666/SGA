import { useEffect, useState } from "react";
import {
    useAlert,
    useAppInfo,
    useNotifications,
} from "../../../../context/context";
import { BoldTitle } from "../../components/BoldTitle";
import { FormInput } from "../../components/FormInput";
import { SearchinList } from "../../components/SearchInList";
import { FormButton } from "../../components/FormButton";
import { LoadingSpace } from "../LoadingSpace";
import "./FormNewClientOrder.css";
import { postInfo, printClientOrder, printCreatedDocument } from "../../../../utils/functions";
import { ProcessStatusAlert } from "../Alerts/ProcessStatusAlert";
import { FileInput } from "../../components/FileInput";
import { NewElementSelect } from "../../components/NewElementSelect";
import { FormNewThirdParties } from "./FormNewThirdParties";
import { TagIndicator } from "../../components/TagIndicator";
import { isElectron } from "../../../../App";

const normalizeAttached = (value) => {
    if (Array.isArray(value)) return value;
    if (value === null || value === undefined || value === "") return [];

    try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [parsed];
    } catch {
        return [{ url: String(value) }];
    }
};

export function FormNewClientOrder({
    params,
    reloadFun,
    canRepeatServices,
    editMode = false,
}) {
    const editDocId = params?.doc_id ?? params?.id;

    const [info, setInfo] = useState(params ?? {});
    const { appInfo, userInfo, userConfig } = useAppInfo();
    const { addNotification } = useNotifications();
    const { popInAlert, popOutAlert } = useAlert();

    const [stores, setStores] = useState([]);
    const [thirdParties, setThirdParties] = useState([]);
    const [processInstances, setProcessInstances] = useState([]);
    const [step_id, setStep_id] = useState();
    const [productsServicesArray, setProductsServicesArray] = useState([]);
    const [taxedTransactions] = useState(false);

    const [disabled, setDisabled] = useState(false);
    const [loading, setLoading] = useState(false);
    const [cotizationView, setCotizationView] = useState(true);
    const [canSetManualValue] = useState(false);

    const [thirdParty_id, setThirdParty_id] = useState(
        params?.thirdParty_id
    );
    const [thirdParty_name, setThirdParty_name] = useState(
        params?.thirdParty_name
    );
    const [status, setStatus] = useState("active");
    const [total, setTotal] = useState(0);
    const [description, setDescription] = useState("");
    const [attached, setAttached] = useState([]);
    const [instance_id, setInstace_id] = useState();
    const [instanceOwnSerial, setInstanceOwnSerial] = useState();
    const [store_id, setStore_id] = useState();
    const [productsServices, setProductsServices] = useState([]);

    const formInfo = {
        company_id: appInfo.company_id,
        created_by: userInfo.user_id,
        thirdParty_id,
        doc_type: "Client Order",
        status,
        subTotal: total,
        total,
        description,
        attached,
        instance_id,
        step_id,
        instances: [{ id: instance_id, step_id }],
        store_id,
        productsServices,
    };

    const formatCurrency = (value) =>
        new Intl.NumberFormat("es-CO").format(Number(value) || 0);

    const handleInstanceSelect = (element) => {
        setInstace_id(element.id);
        setInstanceOwnSerial(element.ownSerial);
        setStep_id(element.step_id);
        setThirdParty_id(element.thirdParty_id);
        setThirdParty_name(element.thirdParty_name);

        setInfo((previous) => ({
            ...previous,
            thirdParty_id: element.thirdParty_id,
        }));
    };

    const getEffectivePrice = (product, quantity) => {
        const qty = parseInt(quantity, 10) || 0;

        if (!product.price_tiers || product.price_tiers.length === 0) {
            return product.unit_price || 0;
        }

        const tiers = [...product.price_tiers].sort(
            (a, b) => b.min_qty - a.min_qty
        );

        const applicableTier = tiers.find((tier) => qty >= tier.min_qty);

        return (
            applicableTier?.price ??
            [...product.price_tiers].sort(
                (a, b) => a.min_qty - b.min_qty
            )[0]?.price ??
            0
        );
    };

    const handleAddProduct = (newService) => {
        if (newService?.product_id === undefined) return;

        const lineId = `${newService.product_id}-${Date.now()}-${Math.random()}`;

        const serviceWithLineId = {
            ...newService,
            id: newService.product_id,
            product_id: newService.product_id,
            movementId: null,
            lineId,
            units: 0,
            manualPrice: false,
            unit_value: getEffectivePrice(newService, 0),
            description: "",
            total: 0,
        };

        setProductsServices((current) => [...current, serviceWithLineId]);
    };

    const removePService = (lineId) => {
        setProductsServices((current) =>
            current.filter((item) => item.lineId !== lineId)
        );
    };

    const handleEditItemDetail = (lineId, key, value) => {
        setProductsServices((current) =>
            current.map((item) => {
                if (item.lineId !== lineId) return item;

                const updatedValue =
                    key === "description" || value === ""
                        ? value
                        : Number(value);

                const updatedItem = {
                    ...item,
                    [key]: updatedValue,
                };

                if (key === "unit_value") {
                    updatedItem.manualPrice = true;
                }

                if (
                    key === "units" &&
                    !updatedItem.manualPrice &&
                    updatedValue !== ""
                ) {
                    updatedItem.unit_value = getEffectivePrice(
                        item,
                        updatedValue
                    );
                }

                updatedItem.total =
                    (Number(updatedItem.units) || 0) *
                    (Number(updatedItem.unit_value) || 0);

                return updatedItem;
            })
        );
    };

    const getProducts = async () => {
        const response = await postInfo(
            "/inventory/getComercialProducts",
            {
                company_id: appInfo.company_id,
            }
        );

        if (response?.[0]) {
            const options = response[1].map((element) => ({
                text: `${element.name} - #${element.code}`,
                value: element,
            }));

            setProductsServicesArray(options);
        }
    };

    const getStores = async (allowedStores) => {
        const response = await postInfo("/getStores", {
            company_id: appInfo.company_id,
            allowedStores,
        });

        if (response?.[0]) {
            setStores(
                response[1].map((element) => ({
                    text: element.name,
                    value: element.id,
                }))
            );
        }
    };

    const getInstances = async () => {
        const response = await postInfo(
            "/process/getProcessInstances",
            {
                company_id: appInfo.company_id,
            }
        );

        if (response?.[0]) {
            setProcessInstances(
                response[1].map((element) => ({
                    text: `${element.process_code}#${element.ownSerial}`,
                    value: element,
                }))
            );
        }
    };

    const getThirdParties = async () => {
        const response = await postInfo("/getThirdParties", {
            company_id: appInfo.company_id,
        });

        if (response?.[0]) {
            setThirdParties(
                response[1].map((element) => ({
                    text: `${element.names} ${element.indentification_type}_${element.indentification_number}`,
                    value: element,
                }))
            );
        }
    };

    const handleThirdPartySelect = (element) => {
        setThirdParty_id(element.id);
        setThirdParty_name(element.names);
    };

    const handleUserConfig = async () => {
        setDisabled(true);
        setLoading(true);

        try {
            await Promise.all([
                getThirdParties(),
                getProducts(),
            ]);

            const initialInfo = {};

            if (userConfig?.access) {
                const storeAccess = userConfig.access.stores;

                if (!storeAccess.overAll) {
                    if (storeAccess.enabled.length > 1) {
                        await getStores(storeAccess.enabled);
                    } else if (storeAccess.enabled.length === 1) {
                        initialInfo.store_id = storeAccess.enabled[0];
                        setStore_id(storeAccess.enabled[0]);
                    }
                } else {
                    await getStores();
                }

                const processAccess =
                    userConfig.access.process_instances;

                if (
                    !processAccess.overAll &&
                    info.instance_id === undefined
                ) {
                    if (processAccess.enabled.length > 1) {
                        await getInstances();
                    } else if (processAccess.enabled.length === 1) {
                        initialInfo.instance_id =
                            processAccess.enabled[0];
                        setInstace_id(processAccess.enabled[0]);
                    }
                } else if (info.instance_id !== undefined) {
                    initialInfo.instance_id = info.instance_id;
                    initialInfo.step_id = info.step_id;
                    setInstace_id(info.instance_id);
                    setStep_id(info.step_id);
                } else {
                    await getInstances();
                }
            }

            initialInfo.thirdParty_id = info.thirdParty_id;

            setInfo((current) => ({
                ...current,
                ...initialInfo,
            }));
        } catch (error) {
            addNotification({
                type: "error",
                title: "No se pudo cargar la información",
                description:
                    error?.message ?? "Intenta nuevamente.",
            });
        } finally {
            setLoading(false);
            setDisabled(false);
        }
    };

    const loadOrderForEdit = async () => {
        if (!editMode || !editDocId) return;

        setDisabled(true);
        setLoading(true);

        try {
            const [documentResponse, movementsResponse] =
                await Promise.all([
                    postInfo("/getDocuments", {
                        company_id: appInfo.company_id,
                        id: editDocId,
                        allowedTypes: ["Client Order"],
                    }),
                    postInfo("/getServiceMovements", {
                        company_id: appInfo.company_id,
                        doc_id: editDocId,
                    }),
                ]);

            const order = documentResponse?.[0]
                ? documentResponse[1]?.[0]
                : undefined;

            if (!order) {
                throw new Error("No se encontró la orden de cliente.");
            }

            const movements = movementsResponse?.[0]
                ? movementsResponse[1] ?? []
                : [];

            setInfo((current) => ({
                ...current,
                ...order,
                store_id: order.store_id,
                thirdParty_id: order.thirdParty_id,
                instance_id: order.instance_id,
                step_id: order.step_instance,
            }));

            setStore_id(order.store_id);
            setThirdParty_id(order.thirdParty_id);
            setThirdParty_name(
                order.thirdParty_name ?? order.names ?? params?.thirdParty_name
            );
            setInstace_id(order.instance_id);
            setStep_id(order.step_instance);
            setInstanceOwnSerial(order.instanceOwnSerial);
            setStatus(order.status ?? "active");
            setDescription(order.description ?? "");
            setAttached(normalizeAttached(order.attached));

            setProductsServices(
                movements.map((movement) => ({
                    id: movement.service_id,
                    product_id: movement.service_id,
                    movementId: String(movement.id),
                    lineId: `movement-${movement.id}`,
                    name: movement.service_name,
                    units: Number(movement.units) || 0,
                    unit_value: Number(movement.unit_value) || 0,
                    description: movement.description ?? "",
                    total: Number(movement.total) || 0,
                    manualPrice: true,
                }))
            );
        } catch (error) {
            addNotification({
                type: "error",
                title: "No se pudo cargar la orden",
                description:
                    error?.message ?? "Intenta nuevamente.",
            });
        } finally {
            setLoading(false);
            setDisabled(false);
        }
    };

    const createClientOrder = async () => {
        setDisabled(true);
        setLoading(true);

        try {
            const response = await postInfo(
                "/facturation/newClientOrder",
                formInfo
            );

            if (!response?.id) {
                throw new Error(
                    response?.message ??
                    "El servidor no confirmó la creación de la orden."
                );
            }

            addNotification({
                type: "aproved",
                title: `Orden de cliente #${response.ownSerial}`,
                description:
                    `La orden de cliente #${response.ownSerial} fue creada correctamente.`,
            });

            popOutAlert();
            reloadFun?.();

            if (isElectron) {
                const printInfo = {
                    doc_type: "Client Order",
                    company_id: appInfo.company_id,
                    thirdParty_name,
                    description,
                    instance_id,
                    instanceOwnSerial,
                    doc_id: response.id,
                    total,
                    services: productsServices,
                    ownSerial: response.ownSerial,
                };

                await printCreatedDocument(async () => {
                    await printClientOrder(printInfo, appInfo, true);
                    await printClientOrder(printInfo, appInfo, false);
                }, addNotification);
            }

            if (instance_id !== undefined) {
                popInAlert(
                    <ProcessStatusAlert
                        instance_id={instance_id}
                        reloadFun={reloadFun}
                    />
                );
            }
        } catch (error) {
            addNotification({
                type: "error",
                title: "Error al crear la orden de cliente",
                description:
                    error?.message ?? "Intenta nuevamente.",
            });
        } finally {
            setDisabled(false);
            setLoading(false);
        }
    };

    const updateClientOrder = async () => {
        setDisabled(true);
        setLoading(true);

        try {
            const response = await postInfo("/documents/edit", {
                company_id: appInfo.company_id,
                user_id: userInfo.user_id,
                doc_id: editDocId,
                changes: {
                    description,
                    attached: normalizeAttached(attached),
                    items: productsServices.map((item) => ({
                        id: item.movementId ?? null,
                        service_id: item.product_id ?? item.id,
                        units: Number(item.units),
                        unit_value: Number(item.unit_value),
                        description: item.description ?? "",
                    })),
                },
            });

            if (response?.status !== "OK") {
                throw new Error(
                    response?.message ??
                    "El servidor no confirmó la actualización."
                );
            }

            addNotification({
                type: "aproved",
                title: "Orden actualizada",
                description: `La orden de cliente #${editDocId} se actualizó correctamente.`,
            });

            window.dispatchEvent(
                new Event("sga:documents-updated")
            );

            popOutAlert();
            reloadFun?.();
        } catch (error) {
            if ([409, 422].includes(Number(error?.httpStatus))) {
                popOutAlert();
            }
            addNotification({
                type: "error",
                title: "No se pudo actualizar la orden",
                description:
                    error?.message ?? "Intenta nuevamente.",
            });
        } finally {
            setDisabled(false);
            setLoading(false);
        }
    };

    useEffect(() => {
        const newTotal = productsServices.reduce(
            (sum, element) =>
                sum + (Number(element.total) || 0),
            0
        );

        setTotal(newTotal);
    }, [productsServices]);

    useEffect(() => {
        const initialize = async () => {
            await handleUserConfig();

            if (editMode) {
                await loadOrderForEdit();
            }
        };

        initialize();
        // La inicialización se ejecuta al abrir el formulario.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const submitForm = (event) => {
        event.preventDefault();

        if (editMode) {
            updateClientOrder();
        } else {
            createClientOrder();
        }
    };

    return (
        <div className="FormNewClientOrder">
            {!loading && (
                <>
                    <BoldTitle
                        text={
                            editMode
                                ? "Editar orden de cliente"
                                : "Nueva orden de cliente"
                        }
                    />

                    <form onSubmit={submitForm}>
                        {info.store_id === undefined && (
                            <SearchinList
                                title="Tienda"
                                action={setStore_id}
                                list={stores}
                                placeHolder="Seleccione la tienda"
                                disabled={disabled}
                            />
                        )}

                        {info.instance_id === undefined && (
                            <SearchinList
                                title="Proceso"
                                action={handleInstanceSelect}
                                list={processInstances}
                                placeHolder="Seleccione el proceso (opcional)"
                                disabled={disabled}
                            />
                        )}

                        {info.thirdParty_id === undefined && (
                            <SearchinList
                                title="Cliente"
                                action={handleThirdPartySelect}
                                list={thirdParties}
                                placeHolder="Seleccione el tercero"
                                disabled={disabled}
                                specialOption={
                                    <NewElementSelect
                                        title="Crear nuevo tercero"
                                        onClick={() => {
                                            popInAlert(
                                                <FormNewThirdParties
                                                    quickCreation
                                                    reloadFun={handleUserConfig}
                                                />
                                            );
                                        }}
                                    />
                                }
                            />
                        )}

                        {canSetManualValue && (
                            <div
                                className="SwitchValCot"
                                onClick={() =>
                                    setCotizationView((current) => !current)
                                }
                            >
                                <strong
                                    className={
                                        cotizationView ? "activeStichH" : ""
                                    }
                                >
                                    Cotización
                                </strong>
                                <strong
                                    className={
                                        !cotizationView ? "activeStichH" : ""
                                    }
                                >
                                    Valor
                                </strong>
                            </div>
                        )}

                        {!cotizationView && (
                            <FormInput
                                title="Valor"
                                type="number"
                                disabled={disabled}
                                action={setTotal}
                                placeholder="$ 0"
                            />
                        )}

                        {cotizationView && (
                            <div className="gridServicesProductsContainer">
                                <SearchinList
                                    title="Productos - Servicios"
                                    action={handleAddProduct}
                                    list={productsServicesArray}
                                    placeHolder="Agregar producto o servicio"
                                    disabled={disabled}
                                    noActVal
                                />

                                <div className="gridPaymentMethods">
                                    {productsServices.map((element) => (
                                        <div key={element.lineId}>
                                            {taxedTransactions &&
                                                element.taxed && (
                                                    <div className="taxInfoC">
                                                        <div className="taxIndicator">
                                                            <i className="fa-solid fa-sack-dollar" />
                                                            <span>
                                                                {element.tax_name}
                                                            </span>
                                                            <TagIndicator
                                                                title={`${element.tax_rate}%`}
                                                            />
                                                            <strong>
                                                                ${" "}
                                                                {formatCurrency(
                                                                    element.units *
                                                                    parseFloat(
                                                                        element.unit_value
                                                                    ) *
                                                                    (parseFloat(
                                                                        element.tax_rate
                                                                    ) /
                                                                        100)
                                                                )}
                                                            </strong>
                                                        </div>
                                                    </div>
                                                )}

                                            <div className="PaymentMethodCard">
                                                <strong>{element.name}</strong>

                                                <input
                                                    className="unitsInp"
                                                    step={1}
                                                    required
                                                    type="number"
                                                    min={1}
                                                    value={element.units}
                                                    placeholder="unidades"
                                                    disabled={disabled}
                                                    onChange={(event) =>
                                                        handleEditItemDetail(
                                                            element.lineId,
                                                            "units",
                                                            event.target.value
                                                        )
                                                    }
                                                />

                                                <input
                                                    step={0.001}
                                                    type="number"
                                                    value={element.unit_value}
                                                    placeholder="Valor unitario"
                                                    disabled={disabled}
                                                    onChange={(event) =>
                                                        handleEditItemDetail(
                                                            element.lineId,
                                                            "unit_value",
                                                            event.target.value
                                                        )
                                                    }
                                                />

                                                <input
                                                    step={0.001}
                                                    type="text"
                                                    value={element.description}
                                                    placeholder="Descripción"
                                                    disabled={disabled}
                                                    onChange={(event) =>
                                                        handleEditItemDetail(
                                                            element.lineId,
                                                            "description",
                                                            event.target.value
                                                        )
                                                    }
                                                />

                                                <span className="ttlValUnitIndicator">
                                                    {formatCurrency(element.total)}
                                                </span>

                                                <i
                                                    title={`Eliminar ${element.name}`}
                                                    className="fa-solid fa-trash delPaymentBtn"
                                                    onClick={() => {
                                                        if (!disabled) {
                                                            removePService(
                                                                element.lineId
                                                            );
                                                        }
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <h5 className="IndicatorTotalValue">
                                    Valor total: ${" "}
                                    {formatCurrency(total)}
                                </h5>
                            </div>
                        )}

                        <FormInput
                            title="Descripción"
                            textArea
                            disabled={disabled}
                            value={description}
                            action={setDescription}
                            placeholder="Referencia de la orden"
                        />

                        <FileInput
                            category="files"
                            placeholder="Adjuntar archivo"
                            action={setAttached}
                            value={normalizeAttached(attached)}
                            multiple
                            disabled={disabled}
                        />

                        {!editMode && (
                            <SearchinList
                                title="Estado"
                                action={setStatus}
                                list={[
                                    { text: "active" },
                                    { text: "disabled" },
                                    { text: "blocked" },
                                    { text: "reported" },
                                    { text: "canceled" },
                                    { text: "pending" },
                                ]}
                                placeHolder="Estado de la orden de cliente"
                                disabled={disabled}
                            />
                        )}

                        <FormButton
                            text={
                                editMode
                                    ? "Guardar cambios"
                                    : "Crear orden de cliente"
                            }
                            disabled={disabled}
                        />
                    </form>
                </>
            )}

            {loading && (
                <LoadingSpace
                    title={
                        editMode
                            ? "Cargando orden de cliente"
                            : "Cargando información"
                    }
                    description="Esto no debe tardar mucho..."
                />
            )}
        </div>
    );
}