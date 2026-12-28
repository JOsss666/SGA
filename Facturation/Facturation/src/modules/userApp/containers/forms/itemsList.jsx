import { FormInput } from "../../components/FormInput";
import { UserCard } from "../../components/UserCard";
import { SearchinList } from "../../components/SearchInList";
import { moneyFormat } from "../../../../utils/functions";
import "./itemsList.css";

/**
 * ItemsList
 * Bloques controlados de productos y servicios.
 *
 * editableDocumentItems permite editar ítems que vienen de órdenes
 * de cliente al modificar una orden de facturación existente.
 */
export function ItemsList({
    blocks = [],
    setItems,
    itemUnitsLabel,
    disabled = false,
    productsAndServices = [],
    visibleItemTotal,
    hasBudget,
    onDeleteInstance,
    editableDocumentItems = false,
    title = "Productos y servicios",
}) {
    const isAreaUnit = (unit) =>
        ["mm2", "cm2", "m2", "km2", "in2", "ft2", "yd2", "m2_sheet"].includes(
            String(unit ?? "")
                .trim()
                .toLowerCase()
        );

    const getAreaLengthUnit = (areaUnit) =>
        ({
            mm2: "mm",
            cm2: "cm",
            m2: "m",
            km2: "km",
            in2: "in",
            ft2: "ft",
            yd2: "yd",
            m2_sheet: "m",
        })[String(areaUnit ?? "").trim().toLowerCase()] ?? "";

    const getPresetAreaUnit = (item) =>
        item.is_preset
            ? item.components?.find((component) =>
                  isAreaUnit(component.unit_measure)
              )?.unit_measure ?? ""
            : "";

    const calculateArea = (width, height) => {
        if (width === "" || height === "" || width == null || height == null) {
            return 0;
        }

        const parsedWidth = Number(width);
        const parsedHeight = Number(height);

        return Number.isFinite(parsedWidth) &&
            Number.isFinite(parsedHeight) &&
            parsedWidth > 0 &&
            parsedHeight > 0
            ? parsedWidth * parsedHeight
            : 0;
    };

    const getItemTotals = (item) => {
        const numberOrZero = (value) =>
            Number.isFinite(Number(value)) ? Number(value) : 0;

        const total =
            numberOrZero(item.units) * numberOrZero(item.unit_value);
        const taxRate = Math.max(0, numberOrZero(item.tax_rate));
        const subTotal = total / (1 + taxRate / 100);

        return {
            subTotal,
            taxes: total - subTotal,
            total,
        };
    };

    // Precio según las escalas de cantidad configuradas para el producto.
    const getEffectivePrice = (product, quantity) => {
        const parsedQuantity = Number(quantity);
        const qty = Number.isFinite(parsedQuantity) ? parsedQuantity : 0;

        const tiers = (
            Array.isArray(product.price_tiers) ? product.price_tiers : []
        )
            .map((tier) => ({
                min_qty: Number(tier.min_qty) || 0,
                price: Number(tier.price),
            }))
            .filter((tier) => Number.isFinite(tier.price))
            .sort((a, b) => a.min_qty - b.min_qty);

        if (tiers.length === 0) {
            const fallbackPrice = Number(
                product.unit_value ?? product.unit_price
            );
            return Number.isFinite(fallbackPrice) ? fallbackPrice : 0;
        }

        const applicableTier = [...tiers]
            .reverse()
            .find((tier) => qty >= tier.min_qty);

        return (applicableTier ?? tiers[0]).price;
    };

    // Agrega un producto o servicio al primer bloque manual.
    const handleAddItem = (element) => {
        if (element?.name == undefined) return;

        const unitMeasure = element.unit_measure ?? element.units;

        setItems((previous) =>
            previous.map((block, index) =>
                index === 0
                    ? {
                          ...block,
                          items: [
                              ...block.items,
                              {
                                  ...element,
                                  unit_measure: unitMeasure,
                                  areaWidth: "",
                                  areaHeight: "",
                                  units: isAreaUnit(unitMeasure)
                                      ? 0
                                      : element.units,
                                  unit_value: getEffectivePrice(
                                      element,
                                      element.units ?? 0
                                  ),
                                  manualPrice: false,
                              },
                          ],
                      }
                    : block
            )
        );
    };

    // Actualiza propiedades de los ítems, tanto manuales como de documento.
    const editProperty = (blockIndex, itemIndex, key, value) => {
        setItems((previous) =>
            previous.map((block, blockPosition) => {
                if (blockPosition !== blockIndex) return block;

                const updatedItems = block.items.map((item, itemPosition) => {
                    if (itemPosition !== itemIndex) return item;

                    const textFields = [
                        "description",
                        "facturation_description",
                        "sell_desc",
                        "areaWidth",
                        "areaHeight",
                    ];

                    const updatedValue =
                        key === "unit_value" && value === ""
                            ? ""
                            : textFields.includes(key)
                              ? value
                              : Number(value);

                    let updatedItem = {
                        ...item,
                        [key]: updatedValue,
                    };

                    if (
                        (key === "areaWidth" || key === "areaHeight") &&
                        isAreaUnit(item.unit_measure)
                    ) {
                        updatedItem.units = calculateArea(
                            key === "areaWidth" ? value : item.areaWidth,
                            key === "areaHeight" ? value : item.areaHeight
                        );

                        if (!updatedItem.manualPrice) {
                            updatedItem.unit_value = getEffectivePrice(
                                item,
                                updatedItem.units
                            );
                        }
                    }

                    if (key === "unit_value") {
                        updatedItem.manualPrice = true;
                    }

                    if (key === "units" && !updatedItem.manualPrice) {
                        updatedItem.unit_value = getEffectivePrice(
                            item,
                            updatedValue
                        );
                    }

                    return updatedItem;
                });

                return {
                    ...block,
                    items: updatedItems,
                };
            })
        );
    };

    // No deja eliminar el único ítem de una orden de cliente en edición.
    const handleDeleteItem = (blockIndex, itemIndex) => {
        const block = blocks[blockIndex];

        if (
            editableDocumentItems &&
            block?.docInfo &&
            block.items.length <= 1
        ) {
            return;
        }

        setItems((previous) =>
            previous.map((currentBlock, currentBlockIndex) => {
                if (currentBlockIndex !== blockIndex) return currentBlock;

                const filteredItems = currentBlock.items.filter(
                    (_, currentItemIndex) =>
                        currentItemIndex !== itemIndex
                );

                return {
                    ...currentBlock,
                    items: filteredItems,
                };
            })
        );
    };

    // Elimina un bloque completo. En edición debe quedar al menos uno.
    const handleDeleteBlock = (blockIndex) => {
        const block = blocks[blockIndex];

        if (!block) return;

        if (editableDocumentItems && blocks.length <= 1) {
            return;
        }

        // Este callback corresponde al flujo de otros formularios.
        // Durante la edición de facturación los vínculos los actualiza el backend.
        if (
            !editableDocumentItems &&
            block.docInfo?.instance_id &&
            onDeleteInstance
        ) {
            onDeleteInstance(block.docInfo.instance_id);
        }

        setItems((previous) => {
            const blockToProcess = previous[blockIndex];

            if (!blockToProcess) return previous;

            if (blockToProcess.docInfo === undefined) {
                return previous.map((currentBlock, index) =>
                    index === blockIndex
                        ? { ...currentBlock, items: [] }
                        : currentBlock
                );
            }

            if (editableDocumentItems && previous.length <= 1) {
                return previous;
            }

            return previous.filter((_, index) => index !== blockIndex);
        });
    };

    return (
        <div className="ItemsList">
            {title && (
                <strong className="itemsListTitle">
                    {title}
                </strong>
            )}

            <div className="gridItemsContainer">
                {blocks?.map((block, index_block) => (
                    <div
                        key={block.docInfo?.id ?? index_block}
                        className="itemBlock"
                    >
                        <div className="headBlock">
                            <strong>
                                {block.docInfo !== undefined
                                    ? `${block.docInfo.document_type}#${block.docInfo.ownSerial}`
                                    : "Lista de productos y servicios"}
                            </strong>

                            {visibleItemTotal == undefined &&
                                visibleItemTotal != false && (
                                    <span>
                                        Total: $
                                        {block.docInfo !== undefined
                                            ? moneyFormat(
                                                  block.docInfo.pending_value
                                              )
                                            : 0}
                                    </span>
                                )}

                            {!disabled &&
                                (!editableDocumentItems ||
                                    blocks.length > 1) && (
                                    <button
                                        type="button"
                                        className="quitContainer"
                                        onClick={() =>
                                            handleDeleteBlock(index_block)
                                        }
                                        aria-label="Eliminar bloque"
                                    >
                                        <i className="fa-solid fa-trash" />
                                    </button>
                                )}
                        </div>

                        <div className="gridItems">
                            {/* Ítems de órdenes asociadas. En edición se habilitan sus campos. */}
                            {block.docInfo !== undefined &&
                                block.items.map((item, index) => {
                                    const { subTotal, taxes, total } =
                                        getItemTotals(item);

                                    const canEditDocumentItem =
                                        editableDocumentItems && !disabled;

                                    return (
                                        <div
                                            className="itemRow documentItemRow"
                                            key={item.id ?? index}
                                        >
                                            <div className="itemInfo">
                                                <UserCard
                                                    imgSrc={item.service_img}
                                                    name={item.service_name}
                                                />
                                            </div>

                                            <div className="itemINputs">
                                                <strong className="valueItemRow rowInputItem">
                                                    <FormInput
                                                        title={
                                                            itemUnitsLabel ??
                                                            "Unidades"
                                                        }
                                                        type="number"
                                                        step="any"
                                                        min={0}
                                                        required={false}
                                                        value={item.units ?? 0}
                                                        disabled={
                                                            !canEditDocumentItem
                                                        }
                                                        action={(value) =>
                                                            editProperty(
                                                                index_block,
                                                                index,
                                                                "units",
                                                                value
                                                            )
                                                        }
                                                    />
                                                </strong>

                                                <strong className="valueItemRow rowInputItem">
                                                    <FormInput
                                                        title="Val unidad"
                                                        type="number"
                                                        step={0.01}
                                                        min={0}
                                                        required={false}
                                                        value={
                                                            item.unit_value ??
                                                            0
                                                        }
                                                        disabled={
                                                            !canEditDocumentItem
                                                        }
                                                        action={(value) =>
                                                            editProperty(
                                                                index_block,
                                                                index,
                                                                "unit_value",
                                                                value
                                                            )
                                                        }
                                                    />
                                                </strong>

                                                <strong className="valueItemRow rowInputItem">
                                                    <FormInput
                                                        title="Desc. fac"
                                                        type="text"
                                                        required={false}
                                                        value={
                                                            item.facturation_description ??
                                                            item.description ??
                                                            ""
                                                        }
                                                        disabled={
                                                            !canEditDocumentItem
                                                        }
                                                        action={(value) =>
                                                            editProperty(
                                                                index_block,
                                                                index,
                                                                "facturation_description",
                                                                value
                                                            )
                                                        }
                                                    />
                                                </strong>

                                                {visibleItemTotal == undefined &&
                                                    visibleItemTotal !=
                                                        false && (
                                                        <>
                                                            <div className="valueItemRow rowInputItem">
                                                                <FormInput
                                                                    title="Sub-total"
                                                                    type="text"
                                                                    required={
                                                                        false
                                                                    }
                                                                    value={moneyFormat(
                                                                        subTotal
                                                                    )}
                                                                    disabled
                                                                />
                                                            </div>

                                                            <div className="valueItemRow rowInputItem">
                                                                <FormInput
                                                                    title="Impuestos"
                                                                    type="text"
                                                                    required={
                                                                        false
                                                                    }
                                                                    value={moneyFormat(
                                                                        taxes
                                                                    )}
                                                                    disabled
                                                                />
                                                            </div>

                                                            <div className="valueItemRow rowInputItem">
                                                                <FormInput
                                                                    title="Total"
                                                                    type="text"
                                                                    required={
                                                                        false
                                                                    }
                                                                    value={moneyFormat(
                                                                        total
                                                                    )}
                                                                    disabled
                                                                />
                                                            </div>
                                                        </>
                                                    )}

                                                {canEditDocumentItem &&
                                                    block.items.length > 1 && (
                                                        <button
                                                            type="button"
                                                            className="deleteItem"
                                                            onClick={() =>
                                                                handleDeleteItem(
                                                                    index_block,
                                                                    index
                                                                )
                                                            }
                                                            aria-label="Eliminar ítem"
                                                        >
                                                            <i className="fa-solid fa-xmark" />
                                                        </button>
                                                    )}
                                            </div>
                                        </div>
                                    );
                                })}

                            {/* Ítems manuales: editables y eliminables. */}
                            {block.docInfo === undefined &&
                                block.items.map((item, index) => {
                                    const { subTotal, taxes, total } =
                                        getItemTotals(item);
                                    const presetAreaUnit =
                                        getPresetAreaUnit(item);

                                    return (
                                        <div className="itemRow" key={index}>
                                            <div className="itemInfo">
                                                <UserCard
                                                    imgSrc={item.img}
                                                    name={item.name}
                                                />
                                            </div>

                                            <div
                                                className={`itemINputs${
                                                    presetAreaUnit
                                                        ? " itemINputsWithPresetArea"
                                                        : ""
                                                }`}
                                            >
                                                <strong className="valueItemRow rowInputItem descriptionRow">
                                                    <FormInput
                                                        title="Descripción"
                                                        type="text"
                                                        required={false}
                                                        defaultValue={
                                                            item.sell_desc ?? ""
                                                        }
                                                        placeholder="Cod #..."
                                                        disabled={disabled}
                                                        action={(value) =>
                                                            editProperty(
                                                                index_block,
                                                                index,
                                                                "sell_desc",
                                                                value
                                                            )
                                                        }
                                                    />
                                                </strong>

                                                {isAreaUnit(
                                                    item.unit_measure
                                                ) ? (
                                                    <div className="areaDimensionFields">
                                                        <div className="areaDimensionInput">
                                                            <FormInput
                                                                title={`Ancho (${getAreaLengthUnit(
                                                                    item.unit_measure
                                                                )})`}
                                                                type="number"
                                                                step="any"
                                                                min="0.000001"
                                                                placeholder={0}
                                                                required
                                                                value={
                                                                    item.areaWidth ??
                                                                    ""
                                                                }
                                                                disabled={
                                                                    disabled
                                                                }
                                                                action={(
                                                                    value
                                                                ) =>
                                                                    editProperty(
                                                                        index_block,
                                                                        index,
                                                                        "areaWidth",
                                                                        value
                                                                    )
                                                                }
                                                            />
                                                        </div>

                                                        <div className="areaDimensionInput">
                                                            <FormInput
                                                                title={`Alto (${getAreaLengthUnit(
                                                                    item.unit_measure
                                                                )})`}
                                                                type="number"
                                                                step="any"
                                                                min="0.000001"
                                                                placeholder={0}
                                                                required
                                                                value={
                                                                    item.areaHeight ??
                                                                    ""
                                                                }
                                                                disabled={
                                                                    disabled
                                                                }
                                                                action={(
                                                                    value
                                                                ) =>
                                                                    editProperty(
                                                                        index_block,
                                                                        index,
                                                                        "areaHeight",
                                                                        value
                                                                    )
                                                                }
                                                            />
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <>
                                                        <strong className="valueItemRow rowInputItem">
                                                            <FormInput
                                                                title={
                                                                    itemUnitsLabel ??
                                                                    "Unidades"
                                                                }
                                                                type="number"
                                                                step="any"
                                                                min={0}
                                                                placeholder={0}
                                                                required
                                                                value={
                                                                    item.units ||
                                                                    ""
                                                                }
                                                                disabled={
                                                                    disabled
                                                                }
                                                                action={(
                                                                    value
                                                                ) =>
                                                                    editProperty(
                                                                        index_block,
                                                                        index,
                                                                        "units",
                                                                        value
                                                                    )
                                                                }
                                                            />
                                                        </strong>

                                                        {presetAreaUnit && (
                                                            <div className="areaDimensionFields">
                                                                <div className="areaDimensionInput">
                                                                    <FormInput
                                                                        title={`Ancho (${getAreaLengthUnit(
                                                                            presetAreaUnit
                                                                        )})`}
                                                                        type="number"
                                                                        step="any"
                                                                        min="0.000001"
                                                                        placeholder={
                                                                            0
                                                                        }
                                                                        required
                                                                        value={
                                                                            item.areaWidth ??
                                                                            ""
                                                                        }
                                                                        disabled={
                                                                            disabled
                                                                        }
                                                                        action={(
                                                                            value
                                                                        ) =>
                                                                            editProperty(
                                                                                index_block,
                                                                                index,
                                                                                "areaWidth",
                                                                                value
                                                                            )
                                                                        }
                                                                    />
                                                                </div>

                                                                <div className="areaDimensionInput">
                                                                    <FormInput
                                                                        title={`Alto (${getAreaLengthUnit(
                                                                            presetAreaUnit
                                                                        )})`}
                                                                        type="number"
                                                                        step="any"
                                                                        min="0.000001"
                                                                        placeholder={
                                                                            0
                                                                        }
                                                                        required
                                                                        value={
                                                                            item.areaHeight ??
                                                                            ""
                                                                        }
                                                                        disabled={
                                                                            disabled
                                                                        }
                                                                        action={(
                                                                            value
                                                                        ) =>
                                                                            editProperty(
                                                                                index_block,
                                                                                index,
                                                                                "areaHeight",
                                                                                value
                                                                            )
                                                                        }
                                                                    />
                                                                </div>
                                                            </div>
                                                        )}
                                                    </>
                                                )}

                                                <strong className="valueItemRow rowInputItem">
                                                    <FormInput
                                                        title="Val unitario"
                                                        type="number"
                                                        step={0.01}
                                                        min={0}
                                                        required={false}
                                                        value={
                                                            item.unit_value ==
                                                                null ||
                                                            item.unit_value ===
                                                                "" ||
                                                            Number(
                                                                item.unit_value
                                                            ) === 0
                                                                ? ""
                                                                : item.unit_value
                                                        }
                                                        disabled={disabled}
                                                        action={(value) =>
                                                            editProperty(
                                                                index_block,
                                                                index,
                                                                "unit_value",
                                                                value
                                                            )
                                                        }
                                                    />
                                                </strong>

                                                <div className="valueItemRow rowInputItem">
                                                    <FormInput
                                                        title="Sub-total"
                                                        type="text"
                                                        required={false}
                                                        value={moneyFormat(
                                                            subTotal
                                                        )}
                                                        disabled
                                                    />
                                                </div>

                                                <div className="valueItemRow rowInputItem">
                                                    <FormInput
                                                        title="Impuestos"
                                                        type="text"
                                                        required={false}
                                                        value={moneyFormat(
                                                            taxes
                                                        )}
                                                        disabled
                                                    />
                                                </div>

                                                <div className="valueItemRow rowInputItem">
                                                    <FormInput
                                                        title="Total"
                                                        type="text"
                                                        required={false}
                                                        value={moneyFormat(
                                                            total
                                                        )}
                                                        disabled
                                                    />
                                                </div>

                                                {hasBudget && (
                                                    <strong className="valueItemRow rowInputItem">
                                                        <FormInput
                                                            title="Costo"
                                                            type="number"
                                                            step={0.01}
                                                            min={0}
                                                            required={false}
                                                            defaultValue={
                                                                item.bugetCost
                                                            }
                                                            placeholder={
                                                                item.bugetCost ??
                                                                0
                                                            }
                                                            disabled={disabled}
                                                            action={(value) =>
                                                                editProperty(
                                                                    index_block,
                                                                    index,
                                                                    "bugetCost",
                                                                    value
                                                                )
                                                            }
                                                        />
                                                    </strong>
                                                )}

                                                {!disabled && (
                                                    <button
                                                        type="button"
                                                        className="deleteItem"
                                                        onClick={() =>
                                                            handleDeleteItem(
                                                                index_block,
                                                                index
                                                            )
                                                        }
                                                        aria-label="Eliminar ítem"
                                                    >
                                                        <i className="fa-solid fa-xmark" />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                        </div>

                        {/* Buscador de productos del bloque manual. */}
                        {block.docInfo === undefined && !disabled && (
                            <div className="personalizaedView">
                                <SearchinList
                                    noActVal
                                    list={productsAndServices}
                                    action={handleAddItem}
                                    placeHolder="+ Agregar producto o servicio"
                                />
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}

export default ItemsList;