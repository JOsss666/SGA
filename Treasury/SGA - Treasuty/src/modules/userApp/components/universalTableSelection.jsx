import { useMemo, useRef, useState } from 'react';
import { CheckSquare } from './CheckSquare';
import './universalTableSelection.css';

const columnKey = 'tableSelection';
const noKeys = Object.freeze([]);
const selectionColumn = Object.freeze({
    key: columnKey,
    label: 'Seleccionar',
    flex: '0 0 max(3.5rem, 6vh)',
    minWidth: 'max(3.5rem, 6vh)',
    maxWidth: 'max(3.5rem, 6vh)',
    sortable: false,
    filterable: false
});

function SelectionToggle({ checked, mixed = false, disabled, label, onToggle }) {
    const toggle = (event) => {
        // La fila puede ser clickable: seleccionar no debe navegar.
        event.stopPropagation();
        event.preventDefault();
        if (!disabled) onToggle();
    };

    return (
        <div
            className="universalTableSelection"
            role="checkbox"
            tabIndex={disabled ? -1 : 0}
            aria-label={label}
            aria-checked={mixed ? 'mixed' : checked}
            aria-disabled={disabled}
            onClick={toggle}
            onKeyDown={(event) => {
                if (event.key === ' ' || event.key === 'Enter') toggle(event);
            }}
        >
            {/* key: hay versiones de CheckSquare que solo leen `checked` al montar. */}
            <CheckSquare key={String(checked)} title="" checked={checked} />
        </div>
    );
}

// Selección de filas de UniversalTable. La columna solo existe si la tabla
// recibe `actions` o `selectable`. Si ya trae su propia columna de selección (`select`), no
// agrega nada y respeta `selectedRows`.
export function useTableSelection({
    columns,
    results,
    getRowKey,
    selectedRows,
    onSelectionChange,
    selectable = false,
    rowProps,
    headerRenderers = {},
    actions = [],
    disabled,
    loading
}) {
    const [internalKeys, setInternalKeys] = useState(noKeys);
    const enabled = (selectable || actions.length > 0)
        && !headerRenderers.select
        && !columns.some((column) => column.key === 'select');
    const controlled = selectedRows !== undefined;
    const selectedKeys = controlled ? selectedRows : (enabled ? internalKeys : noKeys);

    // La llave se calcula sobre los datos originales para que no cambie al
    // filtrar u ordenar.
    const keyByResult = new Map(results.map((result, index) => (
        [result, getRowKey?.(result, index) ?? result?.id ?? index]
    )));
    const keyOf = (result, index) => keyByResult.get(result) ?? getRowKey?.(result, index) ?? result?.id ?? index;

    const selectedSet = new Set(selectedKeys.map(String));
    const selectedResults = results.filter((result, index) => selectedSet.has(String(keyOf(result, index))));
    const blocked = disabled || loading;

    const commit = (nextSet) => {
        const nextKeys = [...nextSet];
        if (!controlled) setInternalKeys(nextKeys);
        onSelectionChange?.(
            nextKeys,
            results.filter((result, index) => nextSet.has(String(keyOf(result, index))))
        );
    };

    const setSelected = (targets, selected) => {
        const nextSet = new Set(selectedSet);
        targets.forEach((result) => {
            const key = String(keyOf(result));
            if (selected) nextSet.add(key);
            else nextSet.delete(key);
        });
        commit(nextSet);
    };

    // El renderer se usa como componente: debe conservar su identidad para no
    // remontar la celda (y perder el foco) en cada selección.
    const latest = useRef(null);
    latest.current = { setSelected, blocked };
    const cellRenderer = useMemo(() => function SelectionCell({ info, selected, disabled: rowDisabled }) {
        return (
            <SelectionToggle
                checked={selected}
                disabled={rowDisabled || latest.current.blocked}
                label="Seleccionar fila"
                onToggle={() => latest.current.setSelected([info], !selected)}
            />
        );
    }, []);

    const renderSelectAll = ({ filteredResults }) => {
        const selectedCount = filteredResults.filter((result) => selectedSet.has(String(keyOf(result)))).length;
        const allSelected = filteredResults.length > 0 && selectedCount === filteredResults.length;

        return (
            <SelectionToggle
                checked={allSelected}
                mixed={!allSelected && selectedCount > 0}
                disabled={blocked || filteredResults.length === 0}
                label="Seleccionar todas las filas filtradas"
                onToggle={() => setSelected(filteredResults, !allSelected)}
            />
        );
    };

    return {
        enabled,
        selectedKeys,
        selectedSet,
        selectedResults,
        keyOf,
        columns: enabled ? [selectionColumn, ...columns] : columns,
        rowProps: enabled
            ? { ...rowProps, renderers: { ...rowProps.renderers, [columnKey]: cellRenderer } }
            : rowProps,
        headerRenderers: enabled
            ? { ...headerRenderers, [columnKey]: renderSelectAll }
            : headerRenderers,
        clear: () => commit(new Set())
    };
}

export function TableSelectionBar({ selection, actions = [], disabled }) {
    const count = selection.selectedResults.length;

    if (!selection.enabled || count === 0 || actions.length === 0) return null;

    return (
        <div className="universalTableSelectionBar">
            <span aria-live="polite">
                {count} {count === 1 ? 'seleccionado' : 'seleccionados'}
            </span>
            <div className="universalTableSelectionActions">
                {actions.map((element) => (
                    <button
                        type="button"
                        key={element.name}
                        disabled={disabled || element.disabled}
                        onClick={() => element.action?.(selection.selectedResults)}
                    >
                        {element.icon}
                        {element.name}
                    </button>
                ))}
                <button type="button" onClick={selection.clear}>Quitar selección</button>
            </div>
        </div>
    );
}
