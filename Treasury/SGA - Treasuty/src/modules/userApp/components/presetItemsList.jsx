import { UserCard } from "./UserCard";
import { moneyFormat } from "../../../utils/functions";
import { formatMeasures } from "./presetPreviewLines";
import './presetItemsList.css';

function ItemRow({ item }) {
    return (
        <li className="presetItemsListItem">
            <UserCard imgSrc={item.service_img} name={item.service_name} />
            <dl>
                <div><dt>Unidades</dt><dd>{item.units}</dd></div>
                <div><dt>Val unidad</dt><dd>{moneyFormat(item.unit_value)}</dd></div>
                <div><dt>Total</dt><dd>{moneyFormat(item.total)}</dd></div>
            </dl>
        </li>
    );
}

/**
 * Vista de solo lectura de documentos agrupados por preset.
 *  - blocks: [{ docInfo }]
 *  - views: { [doc_id]: respuesta de getDocumentPresets | { error } }
 */
export function PresetItemsList({ blocks = [], views = {}, onRemoveBlock, disabled = false, title }) {
    return (
        <div className="presetItemsList">
            {title && <strong className="presetItemsListTitle">{title}</strong>}
            {blocks.map(({ docInfo }) => {
                const view = views[`${docInfo.id}`];
                const label = `${docInfo.document_type}#${docInfo.ownSerial}`;
                return (
                    <section className="presetItemsListBlock" key={docInfo.id} aria-busy={!view}>
                        <header>
                            <strong>{label}</strong>
                            {view?.total != null && <span>Total: ${moneyFormat(view.total)}</span>}
                            {!disabled && (
                                <button type="button" onClick={() => onRemoveBlock?.(docInfo.id)} aria-label={`Quitar ${label}`}>
                                    <i className="fa-solid fa-trash" aria-hidden="true" />
                                </button>
                            )}
                        </header>
                        {!view && <p role="status">Cargando presets…</p>}
                        {view?.error && <p className="presetItemsListError" role="alert">{view.error}</p>}
                        {view?.presets?.map(preset => (
                            <details className="presetItemsListPreset" key={preset.preset_movement_id}>
                                <summary>
                                    <span className="presetItemsListName">
                                        <b>{preset.name}</b>
                                        <small>{[preset.description, formatMeasures(preset.parameters)].filter(Boolean).join(' · ')}</small>
                                    </span>
                                    <span>Cantidad: {preset.quantity}</span>
                                    <span>Val unidad: {moneyFormat(preset.unit_value)}</span>
                                    <b>Total: {moneyFormat(preset.total)}</b>
                                </summary>
                                <ul>{preset.items.map(item => <ItemRow item={item} key={item.id} />)}</ul>
                            </details>
                        ))}
                        {view?.items?.length > 0 && (
                            <>
                                {view.presets.length > 0 && <h6>Ítems sin preset</h6>}
                                <ul>{view.items.map(item => <ItemRow item={item} key={item.id} />)}</ul>
                            </>
                        )}
                        {view && !view.error && view.presets.length === 0 && view.items.length === 0 && (
                            <p>Esta orden no tiene ítems.</p>
                        )}
                    </section>
                );
            })}
        </div>
    );
}
