import { useEffect, useState } from "react";
import {
    useAlert,
    useAppInfo,
    useNotifications,
} from "../../../context/context";
import { BoldTitle } from "./BoldTitle";
import { DescriptionSpan } from "./DescriptionSpan";
import { FormInput } from "./FormInput";
import { SearchinList } from "./SearchInList";
import { postInfo } from "../../../utils/functions";
import { ItemsList } from "../containers/forms/itemsList";
import "./FormNewFacturationOrder.css";
import { LoadingSpace } from "../containers/LoadingSpace";
import { FileInput } from "./FileInput";
import { FormButton } from "./FormButton";
import { FacturationOrderPreview } from "./facturationOrderPreview";
import { SelectOptions } from "./SelectOptions";
import { PresetItemsList } from "./presetItemsList";
import { buildPresetPreviewLines } from "./presetPreviewLines";
import { usePresetViews } from "./usePresetViews";

const getAllowedIds = (access) => {
    if (!access || access.overAll === true) return undefined;
    return Array.isArray(access.enabled) ? access.enabled : [];
};

const CONTENT_MODES = [
    { text: "Por ítem", value: "Por ítem" },
    { text: "Por presets", value: "Por presets" },
];

const PRESET_MODE = "Por presets";

const getLocalDate = () => {
    const date = new Date();
    const month = `${date.getMonth() + 1}`.padStart(2, "0");
    const day = `${date.getDate()}`.padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
};

const parseSpecialConfig = (value) => {
    if (!value) return {};
    if (typeof value === "object") return value;

    try {
        return JSON.parse(value);
    } catch {
        return {};
    }
};

export function FormNewFacturationOrder({
    clientOrders,
    editMode = false,
    params = {},
    reloadFun,
} = {}) {
    const { appInfo, userInfo, userConfig } = useAppInfo();
    const { addNotification } = useNotifications();
    const { popInAlert, popOutAlert } = useAlert();

    const editDocId = params?.doc_id;

    const [loading, setLoading] = useState(false);
    const [loadingItems, setLoadingItems] = useState(false);
    const [disabled, setDisabled] = useState(false);
    const [thirdParties, setThirdParties] = useState([]);
    const [stores, setStores] = useState([]);
    const [documents, setDocuments] = useState([]);
    const [instances, setInstances] = useState([]);
    const [itemBlocks, setItemBlocks] = useState([]);
    const [selectionKey, setSelectionKey] = useState(0);
    const [processAccess, setProcessAccess] = useState(undefined);
    const [selectedInstanceIds, setSelectedInstanceIds] = useState([]);
    const [creating, setCreating] = useState(false);
    const [resetKey, setResetKey] = useState(0);
    const [contentMode, setContentMode] = useState("Por ítem");

    const {
        views: presetViews,
        ready: presetsReady,
        retryFailed,
        reset: resetPresetViews,
    } = usePresetViews({
        companyId: appInfo.company_id,
        documentIds: itemBlocks.map((block) => block.docInfo?.id),
        enabled: contentMode === PRESET_MODE && !editMode,
    });

    const [info, setInfo] = useState({
        thirdParty_id: null,
        selectedDocs: [],
        doc_date: getLocalDate(),
        description: "",
        value: 0,
        attached: "",
        store_id: null,
        instance_id: null,
        document_type: "Facturation Order",
        company_id: appInfo.company_id,
    });

    const notifyError = (message) =>
        addNotification?.({
            type: "error",
            title: "No fue posible cargar la información",
            description: message,
        });

    const getThirdParties = async () => {
        const res = await postInfo("/getThirdParties", {
            company_id: appInfo.company_id,
        });

        if (!res?.[0]) {
            notifyError("No se pudieron consultar los clientes.");
            return;
        }

        setThirdParties(
            res[1]
                .filter((element) =>
                    ["client", "both"].includes(
                        `${element.type ?? ""}`.toLowerCase()
                    )
                )
                .map((element) => ({
                    text: `${element.names} ${element.indentification_type ?? ""
                        } ${element.indentification_number ?? ""}`.trim(),
                    value: element,
                }))
        );
    };

    const getStores = async (allowedStores) => {
        const res = await postInfo("/getStores", {
            company_id: appInfo.company_id,
            allowedStores,
        });

        if (!res?.[0]) {
            notifyError("No se pudieron consultar las tiendas autorizadas.");
            return;
        }

        const options = res[1].map((element) => ({
            text: element.name,
            value: element.id,
        }));

        setStores(options);

        if (options.length === 1) {
            setInfo((previous) => ({
                ...previous,
                store_id: options[0].value,
            }));
        }
    };

    const getProcessInstances = async (thirdPartyId, allowedInstances) => {
        if (!thirdPartyId) {
            setInstances([]);
            return;
        }

        const res = await postInfo("/process/getProcessInstances", {
            company_id: appInfo.company_id,
            status: ["active"],
            thirdParty_id: thirdPartyId,
            allowedInstances,
        });

        if (!res?.[0]) {
            notifyError(
                "No se pudieron consultar los procesos autorizados del cliente."
            );
            return;
        }

        setInstances(
            res[1].map((element) => ({
                text: `${element.process_code}#${element.ownSerial}`,
                value: element,
            }))
        );
    };

    const getDocuments = async (thirdPartyId, instanceId) => {
        if (!thirdPartyId) {
            setDocuments([]);
            return [];
        }

        const res = await postInfo("/getDocuments", {
            company_id: appInfo.company_id,
            thirdParty_id: thirdPartyId,
            instance_id: instanceId || undefined,
            allowedTypes: ["Client Order"],
        });

        if (!res?.[0]) {
            notifyError("No se pudieron consultar las órdenes de cliente.");
            return [];
        }

        if (!instanceId) {
            setDocuments(
                res[1].map((element) => ({
                    text: `${element.document_type} #${element.ownSerial}`,
                    value: element,
                }))
            );
        }

        return res[1];
    };

    const getAttachedServices = async (documentId) => {
        const res = await postInfo("/getServiceMovements", {
            company_id: appInfo.company_id,
            doc_id: documentId,
        });

        if (!res?.[0]) {
            throw new Error(
                "No fue posible consultar los productos y servicios de la orden."
            );
        }

        return res[1].map((item) => {
            const units = Number(item.units) || 0;
            const total = Number(item.total) || 0;
            const storedUnitValue = Number(item.unit_value);
            const unitValue =
                storedUnitValue > 0
                    ? storedUnitValue
                    : total > 0 && units > 0
                        ? total / units
                        : storedUnitValue || 0;

            return {
                ...item,
                units,
                unit_value: unitValue,
                total: total || units * unitValue,
                facturation_description: item.description ?? "",
            };
        });
    };

    const loadFacturationOrderForEdit = async () => {
        if (!editDocId) {
            throw new Error("No se recibió el ID de la orden de facturación.");
        }

        const documentResponse = await postInfo("/getDocuments", {
            company_id: appInfo.company_id,
            id: editDocId,
            allowedTypes: ["Facturation Order"],
        });

        const document =
            documentResponse?.[0] && documentResponse[1]?.length
                ? documentResponse[1][0]
                : null;

        if (!document) {
            throw new Error("No se encontró la orden de facturación.");
        }

        const specialConfig = parseSpecialConfig(
            document.special_config ?? document.specialConfig
        );
        const sourceMap = specialConfig.source_movements;

        if (
            !sourceMap ||
            typeof sourceMap !== "object" ||
            Array.isArray(sourceMap)
        ) {
            throw new Error(
                "La orden no tiene el mapa de origen necesario para editar sus ítems."
            );
        }

        const sourceIds = Object.keys(sourceMap);

        if (sourceIds.length === 0) {
            throw new Error(
                "La orden no contiene órdenes de cliente asociadas."
            );
        }

        const sourceResponse = await postInfo("/getDocuments", {
            company_id: appInfo.company_id,
            allowedIds: sourceIds,
            allowedTypes: ["Client Order"],
        });

        if (!sourceResponse?.[0]) {
            throw new Error(
                "No se pudieron cargar las órdenes de cliente relacionadas."
            );
        }

        const sourceDocuments = sourceResponse[1];
        const sourceById = new Map(
            sourceDocuments.map((source) => [String(source.id), source])
        );

        const facturationItems = await getAttachedServices(document.id);
        const originByFacturationMovement = new Map();

        Object.entries(sourceMap).forEach(([sourceDocId, entries]) => {
            if (!Array.isArray(entries)) return;

            entries.forEach((entry) => {
                originByFacturationMovement.set(
                    String(entry.facturation_movement_id),
                    {
                        source_doc_id: String(sourceDocId),
                        source_movement_id: String(entry.source_movement_id),
                    }
                );
            });
        });

        const blocks = sourceIds
            .map((sourceDocId) => {
                const sourceDocument = sourceById.get(String(sourceDocId));
                if (!sourceDocument) return null;

                const items = facturationItems
                    .filter((item) => {
                        const origin = originByFacturationMovement.get(
                            String(item.id)
                        );
                        return origin?.source_doc_id === String(sourceDocId);
                    })
                    .map((item) => {
                        const origin = originByFacturationMovement.get(
                            String(item.id)
                        );

                        return {
                            ...item,
                            source_doc_id: origin.source_doc_id,
                            source_movement_id: origin.source_movement_id,
                            facturation_description:
                                item.facturation_description ??
                                item.description ??
                                "",
                        };
                    });

                return {
                    docInfo: sourceDocument,
                    items,
                };
            })
            .filter((block) => block && block.items.length > 0);

        if (blocks.length === 0) {
            throw new Error(
                "No se encontraron ítems relacionados para editar."
            );
        }

        setItemBlocks(blocks);
        setInfo((previous) => ({
            ...previous,
            thirdParty_id: document.thirdParty_id ?? document.thirdParty_id,
            selectedDocs: blocks.map((block) => block.docInfo),
            description: document.description ?? "",
            attached: document.attached ?? "",
            store_id: document.store_id ?? null,
            document_type: "Facturation Order",
        }));

        setContentMode(
            specialConfig.content_view === "presets"
                ? PRESET_MODE
                : "Por ítem"
        );
    };

    const handleUserConfig = async () => {
        setDisabled(true);
        setLoading(true);

        try {
            const storeAccess = userConfig?.access?.stores;
            const allowedStores = getAllowedIds(storeAccess);
            const processInstancesAccess =
                userConfig?.access?.process_instances;
            const allowedInstances = getAllowedIds(processInstancesAccess);

            setProcessAccess(allowedInstances);

            await Promise.all([
                getThirdParties(),
                getStores(allowedStores),
            ]);

            if (editMode) {
                await loadFacturationOrderForEdit();
            } else {
                await preloadClientOrders(allowedInstances);
            }
        } catch (error) {
            console.error(
                "Error al cargar datos de la orden de facturación:",
                error
            );
            notifyError(
                error?.message ||
                "Ocurrió un error consultando los datos del formulario."
            );
        } finally {
            setLoading(false);
            setDisabled(false);
        }
    };

    const preloadClientOrders = async (allowedInstances) => {
        const ids = [
            ...new Set(
                (Array.isArray(clientOrders) ? clientOrders : [])
                    .map((id) => `${id ?? ""}`)
                    .filter(Boolean)
            ),
        ];

        if (ids.length === 0) return;

        const res = await postInfo("/getDocuments", {
            company_id: appInfo.company_id,
            allowedIds: ids,
            allowedTypes: ["Client Order"],
        });

        const found = res?.[0] ? res[1] : [];
        const unique = [
            ...new Map(
                found.map((document) => [`${document.id}`, document])
            ).values(),
        ];
        const available = unique.filter(
            (document) =>
                !["cancelled", "disabled"].includes(`${document.status}`)
        );

        if (available.length === 0) {
            notifyError(
                "No se encontraron órdenes de cliente disponibles entre las seleccionadas."
            );
            return;
        }

        const clientIds = [
            ...new Set(
                available.map((document) => `${document.thirdParty_id}`)
            ),
        ];

        if (clientIds.length > 1) {
            notifyError(
                `Las órdenes seleccionadas pertenecen a ${clientIds.length} clientes distintos. Selecciona órdenes de un solo cliente.`
            );
            return;
        }

        if (available.length < ids.length) {
            notifyError(
                `${ids.length - available.length} de las órdenes seleccionadas no están disponibles (canceladas o inexistentes) y no se incluyeron.`
            );
        }

        const thirdPartyId = available[0].thirdParty_id;

        setInfo((previous) => ({
            ...previous,
            thirdParty_id: thirdPartyId,
        }));

        await Promise.all([
            getDocuments(thirdPartyId),
            getProcessInstances(thirdPartyId, allowedInstances),
        ]);

        await addDocuments(available);
    };

    const handleThirdPartySelect = async (thirdParty) => {
        const thirdPartyId = thirdParty?.id ?? null;

        setInfo((previous) => ({
            ...previous,
            thirdParty_id: thirdPartyId,
            selectedDocs: [],
            instance_id: null,
        }));

        setSelectedInstanceIds([]);
        setSelectionKey((previous) => previous + 1);
        setDocuments([]);
        setInstances([]);
        setItemBlocks([]);

        try {
            await Promise.all([
                getDocuments(thirdPartyId),
                getProcessInstances(thirdPartyId, processAccess),
            ]);
        } catch (error) {
            console.error(
                "Error al consultar órdenes y procesos del cliente:",
                error
            );
            notifyError(
                "Ocurrió un error consultando las órdenes o los procesos del cliente."
            );
        }
    };

    const handleInstanceSelect = async (instance) => {
        const instanceId = instance?.id;

        if (!instanceId || !info.thirdParty_id) return;

        try {
            const instanceDocuments = await getDocuments(
                info.thirdParty_id,
                instanceId
            );

            setSelectedInstanceIds((previous) =>
                previous.includes(instanceId)
                    ? previous
                    : [...previous, instanceId]
            );

            await addDocuments(instanceDocuments);
        } catch (error) {
            console.error("Error al cargar órdenes del proceso:", error);
            notifyError("Ocurrió un error cargando órdenes del proceso.");
        }
    };

    const addDocuments = async (newDocuments = []) => {
        const selectedIds = new Set(
            itemBlocks.map((block) => `${block.docInfo?.id}`)
        );

        const documentsToAdd = newDocuments.filter(
            (document) =>
                document?.id && !selectedIds.has(`${document.id}`)
        );

        if (documentsToAdd.length === 0) return;

        setLoadingItems(true);

        try {
            const results = await Promise.allSettled(
                documentsToAdd.map(async (document) => ({
                    docInfo: document,
                    items: await getAttachedServices(document.id),
                }))
            );

            const newBlocks = results
                .filter((result) => result.status === "fulfilled")
                .map((result) => result.value);

            const failedCount = results.length - newBlocks.length;

            if (newBlocks.length > 0) {
                setItemBlocks((previous) => {
                    const currentIds = new Set(
                        previous.map((block) => `${block.docInfo?.id}`)
                    );

                    return [
                        ...previous,
                        ...newBlocks.filter(
                            (block) =>
                                !currentIds.has(`${block.docInfo.id}`)
                        ),
                    ];
                });

                setSelectionKey((previous) => previous + 1);
            }

            if (failedCount > 0) {
                notifyError(
                    `No se pudieron cargar los ítems de ${failedCount} orden${failedCount === 1 ? "" : "es"
                    }.`
                );
            }
        } catch (error) {
            console.error("Error al cargar los ítems de las órdenes:", error);
            notifyError(
                error?.message ||
                "No se pudieron cargar los ítems de las órdenes."
            );
        } finally {
            setLoadingItems(false);
        }
    };

    const addDocument = async (document) => {
        await addDocuments([document]);
    };

    const handleContentMode = (mode) => {
        retryFailed();
        setContentMode(mode);
    };

    const removeBlock = (documentId) => {
        setItemBlocks((previous) =>
            previous.filter(
                (block) => `${block.docInfo?.id}` !== `${documentId}`
            )
        );
    };

    const paymentSummary = itemBlocks.reduce(
        (summary, block) => {
            block.items.forEach((item) => {
                const units = Number(item.units) || 0;
                const unitValue = Number(item.unit_value) || 0;
                const lineTotal = units * unitValue;
                const rate = Math.max(0, Number(item.tax_rate) || 0);
                const lineSubtotal = lineTotal / (1 + rate / 100);
                const taxValue = lineTotal - lineSubtotal;

                summary.subtotal += lineSubtotal;
                summary.total += lineTotal;

                if (item.tax_id) {
                    const taxKey = `${item.tax_id}`;

                    if (!summary.taxes[taxKey]) {
                        summary.taxes[taxKey] = {
                            id: taxKey,
                            name: item.tax_name || "Impuesto",
                            rate,
                            value: 0,
                        };
                    }

                    summary.taxes[taxKey].value += taxValue;
                }
            });

            return summary;
        },
        { subtotal: 0, total: 0, taxes: {} }
    );

    const paymentTaxes = Object.values(paymentSummary.taxes);

    const formatCurrency = (value) =>
        new Intl.NumberFormat("es-CO", {
            style: "currency",
            currency: "COP",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(Number(value) || 0);

    const handlePreview = () => {
        if (!info.thirdParty_id) {
            addNotification?.({
                type: "error",
                title: "Selecciona un cliente",
                description:
                    "Para preparar la prefactura debes seleccionar un cliente.",
            });
            return;
        }

        if (itemBlocks.length === 0) {
            addNotification?.({
                type: "error",
                title: "Agrega órdenes de cliente",
                description:
                    "La prefactura necesita al menos una orden con sus ítems.",
            });
            return;
        }

        const byPreset = contentMode === PRESET_MODE && !editMode;

        if (byPreset && !presetsReady) {
            addNotification?.({
                type: "error",
                title: "Presets no disponibles",
                description:
                    "Espera a que carguen los presets de todas las órdenes o cambia a modo por ítem.",
            });
            return;
        }

        popInAlert(
            <FacturationOrderPreview
                data={{
                    docInfo: info,
                    thirdParty_id: info.thirdParty_id,
                    items: itemBlocks.flatMap((block) =>
                        (
                            byPreset
                                ? buildPresetPreviewLines(
                                    presetViews[`${block.docInfo?.id}`],
                                    block.items
                                )
                                : block.items
                        ).map((item) => ({
                            ...item,
                            sourceDocument:
                                block.docInfo?.ownSerial ||
                                block.docInfo?.id,
                        }))
                    ),
                    sourceDocuments: itemBlocks.map(
                        (block) => block.docInfo
                    ),
                    totals: {
                        subtotal: paymentSummary.subtotal,
                        total: paymentSummary.total,
                        taxes: paymentTaxes,
                    },
                }}
            />
        );
    };

    const resetForm = () => {
        popOutAlert();

        setInfo((previous) => ({
            ...previous,
            selectedDocs: [],
            doc_date: getLocalDate(),
            description: "",
            attached: "",
            instance_id: null,
        }));

        setSelectedInstanceIds([]);
        setItemBlocks([]);
        resetPresetViews();
        setSelectionKey((previous) => previous + 1);
        setResetKey((previous) => previous + 1);
    };

    const handleCreate = async () => {
        if (!info.thirdParty_id || itemBlocks.length === 0) {
            addNotification?.({
                type: "error",
                title: "Faltan datos",
                description:
                    "Selecciona un cliente y al menos una orden de cliente con sus ítems.",
            });
            return;
        }

        setCreating(true);
        setDisabled(true);

        try {
            const res = await postInfo("/facturation/newFacturationOrder", {
                company_id: appInfo.company_id,
                store_id: info.store_id,
                thirdParty_id: info.thirdParty_id,
                created_by: userInfo.user_id,
                description: info.description,
                attached: info.attached,
                source_doc_ids: itemBlocks.map(
                    (block) => block.docInfo?.id
                ),
                content_view:
                    contentMode === PRESET_MODE ? "presets" : "items",
                instances: selectedInstanceIds.map((id) => ({ id })),
                items: itemBlocks.flatMap((block) =>
                    block.items.map((item) => ({
                        source_doc_id: block.docInfo?.id,
                        source_movement_id: item.id,
                        service_id: item.service_id ?? item.product_id,
                        units: item.units,
                        unit_value: item.unit_value,
                        facturation_description:
                            item.facturation_description,
                    }))
                ),
            });

            if (res?.status !== "OK") {
                throw new Error(
                    res?.message ||
                    "No se pudo crear la orden de facturación."
                );
            }

            addNotification?.({
                type: "aproved",
                title: `Orden de facturación #${res.ownSerial} creada`,
                description:
                    "La orden quedó en borrador y asociada a sus órdenes de cliente y procesos.",
            });

            resetForm();
        } catch (error) {
            console.error(
                "Error al crear la orden de facturación:",
                error
            );

            addNotification?.({
                type: "error",
                title: "No se pudo crear la orden de facturación",
                description: error?.message || "Intenta nuevamente.",
            });
        } finally {
            setCreating(false);
            setDisabled(false);
        }
    };

    const handleUpdate = async () => {
        if (!editDocId || !itemBlocks.length) {
            addNotification?.({
                type: "error",
                title: "Faltan datos",
                description: "La orden debe conservar al menos un ítem.",
            });
            return;
        }

        const items = itemBlocks.flatMap(block =>
            block.items.map(item => ({
                id: item.id,
                source_doc_id: block.docInfo.id,
                source_movement_id: item.source_movement_id,
                units: Number(item.units),
                unit_value: Number(item.unit_value),
                description: item.facturation_description ?? item.description ?? "",
            }))
        );

        if (!items.length) {
            addNotification?.({
                type: "error",
                title: "Faltan ítems",
                description: "La orden debe conservar al menos un ítem.",
            });
            return;
        }

        setCreating(true);
        setDisabled(true);

        try {
            const response = await postInfo("/documents/edit", {
                company_id: appInfo.company_id,
                user_id: userInfo.user_id,
                doc_id: editDocId,
                changes: {
                    description: info.description ?? "",
                    source_doc_ids: itemBlocks.map(block => String(block.docInfo.id)),
                    items,
                },
            });

            if (response?.status !== "OK") {
                throw new Error(response?.message || "No se pudo actualizar la orden.");
            }

            addNotification?.({
                type: "aproved",
                title: "Orden de facturación actualizada",
                description: "Se guardaron los cambios.",
            });

            window.dispatchEvent(new Event("sga:documents-updated"));
            popOutAlert();
            reloadFun?.();
        } catch (error) {
            if ([409, 422].includes(Number(error?.httpStatus))) {
                popOutAlert();
            }

            addNotification?.({
                type: "error",
                title: "No se pudo actualizar la orden de facturación",
                description: error?.message || "Intenta nuevamente.",
            });
        } finally {
            setCreating(false);
            setDisabled(false);
        }
    };
    useEffect(() => {
        handleUserConfig();
        // La configuración y la orden se cargan una vez al montar el formulario.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        setInfo((previous) => ({
            ...previous,
            selectedDocs: itemBlocks.map((block) => block.docInfo),
        }));
    }, [itemBlocks]);

    return (
        <div className="FormNewFacturationOrder" aria-busy={loading}>
            <BoldTitle
                text={
                    editMode
                        ? "Editar orden de facturación"
                        : "Nueva orden de facturación"
                }
            />
            <DescriptionSpan
                text={
                    editMode
                        ? "Actualiza la descripción y los ítems de la orden."
                        : "Selecciona las órdenes de cliente para preparar su prefacturación."
                }
            />

            {!loading && (
                <form onSubmit={(event) => event.preventDefault()}>
                    {!editMode && (
                        <>
                            <div className="facturationOrderDateField">
                                <FormInput
                                    title="Fecha de la orden"
                                    type="date"
                                    value={info.doc_date}
                                    action={(doc_date) =>
                                        setInfo((previous) => ({
                                            ...previous,
                                            doc_date,
                                        }))
                                    }
                                    disabled={disabled}
                                />
                            </div>

                            <SearchinList
                                title="Cliente"
                                placeHolder="Selecciona un cliente"
                                list={thirdParties}
                                value={info.thirdParty_id ?? undefined}
                                action={handleThirdPartySelect}
                                disabled={disabled || loadingItems}
                            />

                            {stores.length > 1 && (
                                <SearchinList
                                    title="Tienda"
                                    placeHolder="Selecciona una tienda"
                                    list={stores}
                                    value={info.store_id}
                                    action={(storeId) =>
                                        setInfo((previous) => ({
                                            ...previous,
                                            store_id: storeId,
                                        }))
                                    }
                                    disabled={disabled || loadingItems}
                                />
                            )}

                            {info.thirdParty_id &&
                                instances.length > 0 && (
                                    <SearchinList
                                        title="Agregar órdenes del proceso"
                                        placeHolder="Selecciona un proceso"
                                        list={instances}
                                        action={handleInstanceSelect}
                                        disabled={
                                            disabled || loadingItems
                                        }
                                        noActVal
                                    />
                                )}

                            {info.thirdParty_id && (
                                <SearchinList
                                    key={selectionKey}
                                    title="Órdenes de cliente"
                                    placeHolder={
                                        documents.length
                                            ? "Selecciona una orden para agregarla"
                                            : "No hay órdenes disponibles"
                                    }
                                    list={documents.filter(
                                        (option) =>
                                            !info.selectedDocs.some(
                                                (document) =>
                                                    String(document.id) ===
                                                    String(option.value.id)
                                            )
                                    )}
                                    action={addDocument}
                                    disabled={
                                        disabled ||
                                        loadingItems ||
                                        documents.length === 0
                                    }
                                />
                            )}
                        </>
                    )}

                    {loadingItems && (
                        <LoadingSpace
                            title="Cargando ítems..."
                            description="No debe tardar mucho"
                        />
                    )}

                    {itemBlocks.length > 0 && !editMode && (
                        <div className="facturationOrderModeHeader">
                            <p>
                                <i
                                    className="bi bi-info-circle-fill"
                                    aria-hidden="true"
                                />
                                <span>
                                    Seleccione cómo quiere ver el contenido
                                    de la orden
                                </span>
                            </p>

                            <SelectOptions
                                title="Modo"
                                objectC
                                defaultValue={CONTENT_MODES.find(
                                    (option) =>
                                        option.value === contentMode
                                )}
                                options={CONTENT_MODES}
                                action={handleContentMode}
                                disabled={disabled || loadingItems}
                            />
                        </div>
                    )}

                    {itemBlocks.length > 0 &&
                        contentMode === PRESET_MODE &&
                        !editMode ? (
                        <PresetItemsList
                            title="Presets incluidos en la prefactura"
                            blocks={itemBlocks}
                            views={presetViews}
                            onRemoveBlock={removeBlock}
                            disabled={disabled || loadingItems}
                        />
                    ) : itemBlocks.length > 0 ? (
                        <ItemsList
                            title="Ítems incluidos en la prefactura"
                            blocks={itemBlocks}
                            setItems={setItemBlocks}
                            disabled={disabled || loadingItems}
                            editableDocumentItems={editMode}
                        />
                    ) : (
                        !loadingItems && (
                            <div className="noItemsSelected">
                                <i className="bi bi-bag" />
                                <h6>
                                    No hay ítems seleccionados por el momento
                                </h6>
                            </div>
                        )
                    )}

                    {itemBlocks.length > 0 && (
                        <section
                            className="facturationOrderSummary"
                            aria-label="Resumen de la prefactura"
                            aria-live="polite"
                        >
                            <div className="facturationOrderSummaryRows">
                                <div className="facturationOrderSummaryRow">
                                    <span>Subtotal</span>
                                    <span>
                                        {formatCurrency(
                                            paymentSummary.subtotal
                                        )}
                                    </span>
                                </div>

                                {paymentTaxes.map((tax) => (
                                    <div
                                        className="facturationOrderSummaryRow"
                                        key={tax.id}
                                    >
                                        <span>
                                            {tax.name}
                                            {tax.rate > 0
                                                ? ` (${tax.rate}%)`
                                                : ""}
                                        </span>
                                        <span>
                                            {formatCurrency(tax.value)}
                                        </span>
                                    </div>
                                ))}

                                <div className="facturationOrderSummaryRow facturationOrderSummaryTotal">
                                    <span>Total</span>
                                    <strong>
                                        {formatCurrency(
                                            paymentSummary.total
                                        )}
                                    </strong>
                                </div>

                                <div className="facturationOrderSummaryRow facturationOrderSummaryDue">
                                    <strong>Valor a pagar</strong>
                                    <strong>
                                        {formatCurrency(
                                            paymentSummary.total
                                        )}
                                    </strong>
                                </div>
                            </div>
                        </section>
                    )}

                    <FormInput
                        title="Descripción"
                        placeholder="Nota u observación de la orden de facturación"
                        textArea
                        value={info.description}
                        action={(description) =>
                            setInfo((previous) => ({
                                ...previous,
                                description,
                            }))
                        }
                        disabled={disabled}
                    />

                    {!editMode && (
                        <FileInput
                            key={resetKey}
                            category="files"
                            multiple
                            placeholder="Seleccione archivos adjuntos"
                            action={(attached) =>
                                setInfo((previous) => ({
                                    ...previous,
                                    attached,
                                }))
                            }
                        />
                    )}

                    <div className="actionsForm">
                        <FormButton
                            className="facturationOrderPreviewButton"
                            text="Previsualizar"
                            disabled={disabled || loadingItems}
                            onClick={handlePreview}
                            type="button"
                            children={<i className="bi bi-eye" />}
                        />

                        <FormButton
                            text="Cancelar"
                            disabled={disabled}
                            negative
                            onClick={popOutAlert}
                            type="button"
                        />

                        <FormButton
                            text={
                                editMode
                                    ? "Guardar cambios"
                                    : "Crear orden"
                            }
                            disabled={
                                disabled || loadingItems || creating
                            }
                            loading={creating}
                            onClick={
                                editMode ? handleUpdate : handleCreate
                            }
                            type="button"
                            children={
                                <i className="bi bi-arrow-right-square-fill" />
                            }
                        />
                    </div>
                </form>
            )}

            {loading && (
                <LoadingSpace
                    title="Cargando información"
                    description="Esto no debe tardar mucho"
                />
            )}
        </div>
    );
}