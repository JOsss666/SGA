import { useMemo } from "react";
import "./processAdministrationTable.css";

// Cada fila es una Orden de Cliente. Estado producción y Proveedores son
// multi-valor (arreglos): se muestran como TagIndicators pero conservan sus
// valores para que los filtros de la UniversalTable filtren por cada uno.
// Columnas de ancho FIJO: no se comprimen al viewport.
const columns = [
    { key: "select", label: "Seleccionar", flex: "0 0 7rem", minWidth: "7rem", sortable: false, filterable: false },
    { key: "order", label: "Orden de cliente", flex: "0 0 11rem", minWidth: "11rem", filterable: false },
    { key: "clientName", label: "Cliente", flex: "0 0 12rem", minWidth: "12rem" },
    { key: "storeName", label: "Tienda", flex: "0 0 14rem", minWidth: "14rem" },
    { key: "storeCode", label: "Código", flex: "0 0 10rem", minWidth: "10rem" },
    { key: "city", label: "Ciudad", flex: "0 0 12rem", minWidth: "12rem" },
    { key: "processIdentifier", label: "Proceso", flex: "0 0 9rem", minWidth: "9rem" },
    { key: "processInstanceName", label: "Nombre del proceso", flex: "0 0 14rem", minWidth: "14rem" },
    { key: "paramDocReference", label: "Referencia", flex: "0 0 18rem", minWidth: "18rem" },
    { key: "deliveryAddress", label: "Dirección de entrega", flex: "0 0 18rem", minWidth: "18rem" },
    { key: "processStage", label: "Etapa proceso", flex: "0 0 13rem", minWidth: "13rem" },
    { key: "commitment", label: "Compromiso", flex: "0 0 11rem", minWidth: "11rem" },
    { key: "createdAt", label: "Fecha de creación", flex: "0 0 11rem", minWidth: "11rem" },
    { key: "deliveryAt", label: "Fecha de entrega", flex: "0 0 11rem", minWidth: "11rem" },
    { key: "providers", label: "Proveedores", flex: "0 0 14rem", minWidth: "14rem" },
    { key: "productionStates", label: "Estado producción", flex: "0 0 16rem", minWidth: "16rem" },
    { key: "orderTotal", label: "Total", flex: "0 0 20rem", minWidth: "20rem" },
];

const shortDate = (value) =>
    value
        ? new Intl.DateTimeFormat("es-CO", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
          }).format(new Date(value))
        : "Sin fecha";

const daysToDelivery = (value) => {
    if (!value) return null;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const delivery = new Date(value);
    delivery.setHours(0, 0, 0, 0);

    if (Number.isNaN(delivery.getTime())) return null;

    return Math.round((delivery - today) / 86400000);
};

const commitmentStatus = (value) => {
    const diff = daysToDelivery(value);

    if (diff === null) return "Sin fecha";
    if (diff < 0) return "Vencido";
    if (diff >= 5) return "A tiempo";

    return "Cerca de vencer";
};

const commitmentTag = {
    "A tiempo": { type: "active", icon: "fa-solid fa-circle-check" },
    "Cerca de vencer": { type: "suspended", icon: "fa-solid fa-clock" },
    Vencido: { type: "failed", icon: "fa-solid fa-circle-xmark" },
    "Sin fecha": { type: "info", icon: "fa-solid fa-circle-question" },
};

const productionStateTag = (state) => {
    const normalized = String(state).toLowerCase();

    if (normalized.includes("por asignar")) {
        return { type: "pending", icon: "fa-solid fa-triangle-exclamation" };
    }

    if (
        ["cerrado", "terminad", "facturad", "entregad", "completad"].some((word) =>
            normalized.includes(word)
        )
    ) {
        return { type: "success", icon: "fa-solid fa-circle-check" };
    }

    if (normalized.includes("asignado")) {
        return { type: "blue", icon: "fa-solid fa-user-check" };
    }

    return { type: "indicator", icon: "fa-solid fa-gears" };
};

const buildProductionTags = (order) => {
    const tags = (Array.isArray(order.subprocesses) ? order.subprocesses : [])
        .filter((subprocess) => subprocess && subprocess.name)
        .map((subprocess) => ({
            name: subprocess.name,
            instance_id: subprocess.instance_id,
        }));

    const hasUnassignedItems = (order.components || []).some(
        (component) =>
            component.status === "Por asignar" || !component.provider
    );

    if (hasUnassignedItems || tags.length === 0) {
        tags.push({ name: "Por asignar", instance_id: null });
    }

    return tags;
};

const buildProviders = (order) => {
    const providers = [
        ...new Set(
            (order.components || [])
                .map(({ provider }) => provider)
                .filter((name) => name && name !== "Sin asignar")
        ),
    ];

    return providers.length > 0 ? providers : ["Sin asignar"];
};

function UpdatingAwareRow({ info, disabled, loadingRowIds, UniversalRowComponent, ...rowProps }) {
    const isUpdating = loadingRowIds?.has(String(info?.id));
    const row = <UniversalRowComponent {...rowProps} info={info} disabled={disabled} />;
    return isUpdating
        ? <div className="processAdministrationRowUpdating" aria-busy="true">{row}</div>
        : row;
}

export function ProcessAdministrationTable({
    UniversalTable,
    UniversalRow,
    TagIndicator,
    SearchBar,
    CheckSquare,
    FormButton,
    loading,
    loadingRows = [],
    search,
    setSearch,
    orders,
    total,
    totalValue,
    selectedOrderIds,
    onToggleOrder,
    onToggleFilteredOrders,
    onBulkAssign,
    onOpen,
    onOpenProcess,
    onFilteredResultsChange,
}) {
    const selectedOrderIdSet = useMemo(
        () => new Set(selectedOrderIds.map(String)),
        [selectedOrderIds]
    );

    const loadingRowIds = useMemo(
        () => new Set(loadingRows.map(String)),
        [loadingRows]
    );

    const selectedVisibleRowIds = useMemo(
        () =>
            orders
                .filter((order) =>
                    selectedOrderIdSet.has(String(order.id))
                )
                .map((order) => order.id),
        [orders, selectedOrderIdSet]
    );

    const reportColumns = useMemo(
        () =>
            columns.map((column) =>
                column.key === "orderTotal"
                    ? {
                          ...column,
                          label: `Valor ($ ${new Intl.NumberFormat("es-CO", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                          }).format(Number(totalValue) || 0)})`,
                      }
                    : column
            ),
        [totalValue]
    );

    const results = useMemo(
        () =>
            orders.map((order) => {
                const productionTags = buildProductionTags(order);

                return {
                    ...order,
                    itemsCount: (order.components || []).length,
                    order: String(order.reference ?? order.id),
                    processIdentifier: order.processOwnSerial
                        ? `${order.processCode ?? ""}#${order.processOwnSerial}`
                        : "—",
                    paramDocReference: order.paramDocReference ?? "",
                    productionTags,
                    productionStates: productionTags.map((tag) => tag.name),
                    providers: buildProviders(order),
                    commitment: commitmentStatus(order.deliveryAt),
                };
            }),
        [orders]
    );

    const renderers = {
        select: ({ info, disabled }) =>
            loadingRowIds.has(String(info.id)) ? (
                <span
                    className="processAdministrationRowLoader"
                    role="status"
                    aria-label="Actualizando orden"
                >
                    <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />
                </span>
            ) : (
                <CheckSquare
                    title=""
                    checked={selectedOrderIdSet.has(String(info.id))}
                    action={() => !disabled && onToggleOrder(info)}
                />
            ),
        order: ({ info, disabled }) => {
            const isUpdating = loadingRowIds.has(String(info.id));

            return (
                <button
                    type="button"
                    className="processAdministrationTableOrder"
                    onClick={() => onOpen(info)}
                    disabled={disabled}
                    aria-busy={isUpdating}
                >
                    <b>Orden #{info.reference ?? info.id}</b>
                    <small>
                        {info.itemsCount} ítem{info.itemsCount === 1 ? "" : "s"}
                    </small>
                </button>
            );
        },
        clientName: ({ value }) => <span>{value || "Sin cliente"}</span>,
        storeName: ({ value }) => <span title={value}>{value || "—"}</span>,
        storeCode: ({ value }) => <span title={value}>{value || "—"}</span>,
        city: ({ value }) => <span title={value}>{value || "—"}</span>,
        processIdentifier: ({ info, disabled }) =>
            info.parentInstanceId ? (
                <button
                    type="button"
                    className="processAdministrationTableProcess"
                    onClick={() => onOpenProcess?.(info.parentInstanceId)}
                    disabled={disabled}
                >
                    {info.processIdentifier}
                </button>
            ) : (
                <span>{info.processIdentifier}</span>
            ),
        processInstanceName: ({ value }) => <span>{value || "—"}</span>,
        processStage: ({ value }) => <span>{value || "—"}</span>,
        productionStates: ({ info, disabled }) => (
            <div className="processAdministrationTags">
                {(info.productionTags || []).map((tag, index) => {
                    const style = productionStateTag(tag.name);
                    const chip = (
                        <TagIndicator
                            title={tag.name}
                            type={style.type}
                            icon={style.icon}
                            desc={`Subproceso: ${tag.name}`}
                        />
                    );

                    return tag.instance_id ? (
                        <button
                            type="button"
                            key={`${tag.name}-${tag.instance_id}`}
                            className="processAdministrationTagButton"
                            onClick={() => onOpenProcess?.(tag.instance_id)}
                            disabled={disabled}
                        >
                            {chip}
                        </button>
                    ) : (
                        <span key={`${tag.name}-${index}`}>{chip}</span>
                    );
                })}
            </div>
        ),
        providers: ({ value }) => <span>{(value || []).join(", ")}</span>,
        orderTotal: ({ value }) => (
            <span>
                ${" "}
                {new Intl.NumberFormat("es-CO", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                }).format(Number(value) || 0)}
            </span>
        ),
        createdAt: ({ info }) => <span>{shortDate(info.createdAt)}</span>,
        deliveryAt: ({ info }) => <span>{shortDate(info.deliveryAt)}</span>,
        commitment: ({ value }) => {
            const tag = commitmentTag[value] || commitmentTag["Sin fecha"];

            return (
                <TagIndicator
                    title={value}
                    type={tag.type}
                    icon={tag.icon}
                    desc={`Compromiso: ${value}`}
                />
            );
        },
        deliveryAddress: ({ value }) => <span title={value}>{value || "—"}</span>,
        paramDocReference: ({ value }) => <span title={value}>{value || "—"}</span>,
    };

    const headerRenderers = {
        select: ({ filteredResults, selectedRows, disabled: tableDisabled, loading: tableLoading }) => {
            const filteredIds = new Set(filteredResults.map(({ id }) => String(id)));
            const allFilteredSelected = filteredResults.length > 0
                && filteredResults.every(({ id }) => selectedRows.some((selectedId) => String(selectedId) === String(id)));
            const toggleFilteredSelection = (selected) => {
                if (!tableDisabled && !tableLoading && filteredIds.size > 0) {
                    onToggleFilteredOrders?.(filteredResults, selected);
                }
            };
            return <div
                className="processAdministrationSelectAll"
                role="checkbox"
                tabIndex={tableDisabled || tableLoading || filteredIds.size === 0 ? -1 : 0}
                aria-label="Seleccionar todas las filas filtradas"
                aria-checked={allFilteredSelected}
                aria-disabled={tableDisabled || tableLoading || filteredIds.size === 0}
                onKeyDown={(event) => {
                    if (event.key !== " " && event.key !== "Enter") return;
                    event.preventDefault();
                    if (!tableDisabled && !tableLoading && filteredIds.size > 0) {
                        toggleFilteredSelection(!allFilteredSelected);
                    }
                }}
            >
                <CheckSquare
                    title=""
                    checked={allFilteredSelected}
                    action={toggleFilteredSelection}
                />
            </div>;
        }
    };

    return (
        <section className="processAdministrationTable">
            {selectedOrderIds.length > 0 && (
                <div className="processAdministrationTableBulk">
                    <span>
                        {selectedOrderIds.length} orden
                        {selectedOrderIds.length > 1 ? "es" : ""} seleccionada
                        {selectedOrderIds.length > 1 ? "s" : ""}.
                    </span>
                    <FormButton text="Acciones" onClick={onBulkAssign} />
                </div>
            )}

            <div className="sgaTreasury">
                <UniversalTable
                    columns={reportColumns}
                    results={results}
                    loading={loading}
                    onFilteredResultsChange={onFilteredResultsChange}
                    searchValue={search}
                    Row={UpdatingAwareRow}
                    getRowKey={(order) => order.id}
                    selectedRows={selectedVisibleRowIds}
                    rowHeight={76}
                    rowProps={{
                        renderers,
                        loadingRowIds,
                        UniversalRowComponent: UniversalRow,
                    }}
                    headerRenderers={headerRenderers}
                />
            </div>
        </section>
    );
}
