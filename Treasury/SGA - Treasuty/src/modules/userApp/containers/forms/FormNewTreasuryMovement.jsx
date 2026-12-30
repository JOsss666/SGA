import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAlert, useAppInfo, useNotifications } from '../../../../context/context';
import { isElectron } from '../../../../App';
import { documentTypeName, moneyFormat, postInfo, printCashRecipt } from '../../../../utils/functions';
import { useCustomerAdvances } from '../../../../utils/useCustomerAdvances';
import { BoldTitle } from '../../components/BoldTitle';
import { DescriptionSpan } from '../../components/DescriptionSpan';
import { FileInput } from '../../components/FileInput';
import { FormButton } from '../../components/FormButton';
import { FormInput } from '../../components/FormInput';
import { SearchinList } from '../../components/SearchInList';
import { LoadingSpace } from '../LoadingSpace';
import { UniversalTable } from '../universalTable';
// Los medios de pago usan el mismo marcado y estilos del recibo de caja.
import './FormNewCashRecipt.css';
import './FormNewTreasuryMovement.css';

const movementModes = {
    income: {
        label: 'Ingreso',
        title: 'Registrar ingreso',
        description: 'Cobra una o varias cuentas por cobrar de un mismo tercero.',
        endpoint: '/treasury/getThirdPartyPortfolio',
        saveEndpoint: '/facturation/newCashRecipt',
        docType: 'Cash Recipt',
        thirdPartyLabel: 'Cliente',
        accountsTitle: 'Cuentas por cobrar',
        totalLabel: 'Total a cobrar',
        nature: 'DB'
    },
    expense: {
        label: 'Egreso',
        title: 'Registrar egreso',
        description: 'Paga una o varias cuentas pendientes de un mismo tercero.',
        endpoint: '/treasury/getThirdPartyPayables',
        saveEndpoint: '/treasury/newExitReceipt',
        docType: 'Exit Recipt',
        thirdPartyLabel: 'Proveedor',
        accountsTitle: 'Cuentas por pagar',
        totalLabel: 'Total a pagar',
        nature: 'CR'
    }
};

const MICROS = 1000000n;

// Los importes se suman en millonésimas (la precisión que valida el servidor)
// para no arrastrar errores de coma flotante.
const toUnits = (value) => {
    const text = typeof value === 'number' && Number.isFinite(value)
        ? value.toFixed(6)
        : String(value ?? '').trim();
    const match = /^(\d*)(?:\.(\d*))?$/.exec(text);
    if (!match || (!match[1] && !match[2])) return null;
    const fraction = match[2] ?? '';
    if (/[1-9]/.test(fraction.slice(6))) return null;
    return BigInt(match[1] || 0) * MICROS + BigInt(fraction.slice(0, 6).padEnd(6, '0'));
};

const unitsToText = (units) => {
    const absolute = units < 0n ? -units : units;
    const fraction = String(absolute % MICROS).padStart(6, '0').replace(/0+$/, '');
    return `${units < 0n ? '-' : ''}${absolute / MICROS}${fraction ? `.${fraction}` : ''}`;
};

const formatUnits = (units) => `$ ${moneyFormat(Number(unitsToText(units)).toFixed(2))}`;

const sumUnits = (values) => values.reduce((total, value) => total + (value ?? 0n), 0n);

const formatDueDate = (value) => {
    if (!value) return 'Sin vencimiento';
    const text = String(value);
    const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? `${text}T00:00:00` : text);
    return Number.isNaN(date.getTime()) ? text : date.toLocaleDateString('es-CO');
};

// Cada elemento puede llegar como id suelto o como objeto (instancia, documento
// o una fila del informe de cartera).
const instanceKey = (item) => {
    const id = typeof item === 'object' && item !== null ? item.instance_id ?? item.id : item;
    return id === undefined || id === null || id === '' ? null : String(id);
};

const documentKey = (item) => {
    const id = typeof item === 'object' && item !== null
        ? item.document_id ?? item.doc_id ?? item.id
        : item;
    return id === undefined || id === null || id === '' ? null : String(id);
};

const toOptions = (rows) => rows.map((row) => ({ text: row.name, value: row.id }));

const readRows = (response, label) => {
    if (!Array.isArray(response) || !response[0]) {
        throw new Error(`No fue posible consultar ${label}.`);
    }
    return Array.isArray(response[1]) ? response[1] : [];
};

// El informe de cartera repite la cuenta por cada instancia ligada al documento.
const groupAccounts = (rows) => {
    const accounts = new Map();
    rows.forEach((row) => {
        const key = String(row.id);
        const account = accounts.get(key) ?? { ...row, instanceIds: [] };
        if (row.instance_id != null) account.instanceIds.push(String(row.instance_id));
        accounts.set(key, account);
    });
    return [...accounts.values()].filter((account) => (toUnits(account.pending_amount) ?? 0n) > 0n);
};

const ACCOUNT_ROW_HEIGHT = 60;

const getAccountKey = (row) => row.key;

// created_at es un instante: su día se toma en la zona de la compañía.
const formatCreationDate = (value, timeZone) => {
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) return '—';
    return date.toLocaleDateString('es-CO', { timeZone: timeZone || undefined });
};

// Las celdas viven fuera del formulario: si cambiaran de identidad en cada
// render, el campo de valor perdería el foco al digitar.
const CreationDateCell = ({ info }) => <span>{info.createdLabel}</span>;
const DueDateCell = ({ value }) => <span>{formatDueDate(value)}</span>;
const BalanceCell = ({ info }) => <span>{formatUnits(info.pending)}</span>;

function ValueCell({ info }) {
    return (
        <div className="FormNewTreasuryMovementAmount">
            <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                aria-label={`Valor a abonar a ${info.document}`}
                aria-invalid={Boolean(info.error)}
                title={info.error || undefined}
                placeholder="0"
                value={info.included ? info.text : ''}
                disabled={info.locked || !info.included}
                onChange={(event) => info.onAmountChange(info.key, event.target.value)}
            />
            {info.error && <small role="alert">{info.error}</small>}
        </div>
    );
}

const accountRowProps = {
    renderers: { createdAt: CreationDateCell, dueDate: DueDateCell, balance: BalanceCell, value: ValueCell }
};

const accessFilter = (access) => (!access || access.overAll ? undefined : access.enabled ?? []);

/**
 * Registra un ingreso (cobro de cartera) o un egreso (pago de cuentas pendientes).
 *
 * @param {'income'|'expense'} [mode='income'] Ingreso o egreso; lo define quien abre el formulario.
 * @param {Array} [instances] Ids u objetos de instancias de proceso ({id|instance_id, step_id}).
 * @param {Array} [documents] Ids u objetos de documentos ({document_id|doc_id|id}).
 * @param {Function} [reloadFun] Se llama después de guardar.
 * @param {Function} [onSubmit] Reemplaza el guardado: recibe (payload, mode).
 */
export function FormNewTreasuryMovement({ mode = 'income', instances = [], documents = [], accountIds, reloadFun, onSubmit }) {
    const { appInfo, userInfo, userConfig } = useAppInfo();
    const { addNotification } = useNotifications();
    const { popOutAlert } = useAlert();

    const movementMode = mode === 'expense' ? 'expense' : 'income';
    const config = movementModes[movementMode];
    const isExpense = movementMode === 'expense';

    const [data, setData] = useState(null);
    const [loadError, setLoadError] = useState('');
    const [revision, setRevision] = useState(0);

    const [selectedThirdParty, setSelectedThirdParty] = useState('');
    // Las cuentas llegan desmarcadas: el usuario elige cuáles liquidar.
    const [checked, setChecked] = useState(() =>
        Object.fromEntries((accountIds ?? []).map((id) => [String(id), true]))
    );
    const [amounts, setAmounts] = useState({});
    const [payments, setPayments] = useState([]);
    const [conceptId, setConceptId] = useState('');
    const [cashBoxId, setCashBoxId] = useState('');
    const [storeId, setStoreId] = useState('');
    const [bussinesId, setBussinesId] = useState('');
    const [costCenterId, setCostCenterId] = useState('');
    const [description, setDescription] = useState('');
    const [attached, setAttached] = useState('-');
    const [uploading, setUploading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    // Estables entre reintentos para que el servidor no duplique el documento.
    const [requestId] = useState(() => crypto.randomUUID());
    const [startedOn] = useState(() => new Date().toLocaleDateString('en-CA'));

    const companyId = appInfo?.company_id;

    // Cuentas del tercero elegido: se consultan al seleccionarlo.
    const [partyAccounts, setPartyAccounts] = useState(null);
    const [partyRevision, setPartyRevision] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setData(null);
        setLoadError('');

        async function load() {
            const access = userConfig?.access;
            const base = { company_id: companyId };
            const [accounts, thirdParties, concepts, methods, cashBoxes, stores, bussines, costCenters] =
                await Promise.all([
                    postInfo(config.endpoint, base),
                    postInfo('/getThirdParties', base),
                    postInfo('/getConcepts', {
                        ...base,
                        typePlanAccount: appInfo.accountPlanType,
                        allowedConcepts: accessFilter(access?.sections?.concepts)
                    }),
                    postInfo('/getPaymentMethods', { ...base, for_wallet: false }),
                    postInfo('/facturation/getCashBoxes', {
                        ...base,
                        status: 'open',
                        allowedCashBoxes: accessFilter(access?.sections?.cashBoxes)
                    }),
                    postInfo('/getStores', { ...base, allowedStores: accessFilter(access?.stores) }),
                    postInfo('/getBussines', { ...base, allowedBussines: accessFilter(access?.bussines) }),
                    postInfo('/getCostCenters', { ...base, allowedCostCenters: accessFilter(access?.costCenters) })
                ]);

            const next = {
                accounts: groupAccounts(readRows(accounts, 'la cartera')),
                thirdParties: readRows(thirdParties, 'los terceros'),
                concepts: readRows(concepts, 'los conceptos').filter((concept) =>
                    concept.for_wallet && !concept.for_balance && Boolean(concept.for_cashExit) === isExpense),
                methods: readRows(methods, 'los medios de pago').filter((method) =>
                    !method.for_wallet && !(isExpense && method.for_balance)),
                cashBoxes: readRows(cashBoxes, 'las cajas'),
                stores: readRows(stores, 'las tiendas'),
                bussines: readRows(bussines, 'los negocios'),
                costCenters: readRows(costCenters, 'los centros de costo')
            };
            if (cancelled) return;

            const only = (rows) => (rows.length === 1 ? rows[0].id : '');
            setData(next);
            setConceptId(only(next.concepts));
            setBussinesId(only(next.bussines));
            setCostCenterId(only(next.costCenters));
        }

        load().catch((error) => {
            if (!cancelled) setLoadError(error.message || 'No fue posible cargar el formulario.');
        });

        return () => { cancelled = true; };
    }, [companyId, movementMode, revision]);

    const requestedInstances = instances.map(instanceKey).filter(Boolean);
    const requestedDocuments = documents.map(documentKey).filter(Boolean);
    const isScoped = instances.length > 0 || documents.length > 0;
    const scopeKey = JSON.stringify([requestedInstances, requestedDocuments, accountIds]);

    const { scopedAccounts, missingCount } = useMemo(() => {
        const allowedAccounts = Array.isArray(accountIds) ? new Set(accountIds.map(String)) : null;
        const accounts = (data?.accounts ?? []).filter(
            (account) => !allowedAccounts || allowedAccounts.has(String(account.id))
        );
        if (!isScoped) return { scopedAccounts: accounts, missingCount: 0 };

        const wantedInstances = new Set(requestedInstances);
        const wantedDocuments = new Set(requestedDocuments);
        const matches = accounts.filter((account) =>
            wantedDocuments.has(String(account.document_id))
            || account.instanceIds.some((id) => wantedInstances.has(id)));
        const foundDocuments = new Set(matches.map((account) => String(account.document_id)));
        const foundInstances = new Set(matches.flatMap((account) => account.instanceIds));

        return {
            scopedAccounts: matches,
            missingCount: requestedDocuments.filter((id) => !foundDocuments.has(id)).length
                + requestedInstances.filter((id) => !foundInstances.has(id)).length
        };
    }, [data, scopeKey, isScoped]);

    const thirdPartyOptions = useMemo(() => {
        const names = new Map((data?.thirdParties ?? []).map((party) => [String(party.id), party]));
        const ids = [...new Set(scopedAccounts.map((account) => String(account.thirdParty_id)))];
        return ids.map((id) => {
            const party = names.get(id);
            return {
                text: party
                    ? `${party.names} ${party.indentification_type ?? ''}_${party.indentification_number ?? ''}`
                    : `Tercero #${id}`,
                value: id
            };
        });
    }, [data, scopedAccounts]);

    // Un movimiento solo puede liquidar cuentas de un tercero.
    const thirdPartyId = thirdPartyOptions.length === 1 ? thirdPartyOptions[0].value : selectedThirdParty;
    const thirdParty = data?.thirdParties.find((party) => String(party.id) === thirdPartyId);
    const loadedAccounts = thirdPartyId && partyAccounts?.thirdPartyId === thirdPartyId ? partyAccounts : null;
    const accountsLoading = Boolean(thirdPartyId) && !loadedAccounts;
    const scopedIds = new Set(scopedAccounts.map((account) => String(account.id)));
    const visibleAccounts = (loadedAccounts?.rows ?? [])
        .filter((account) => !isScoped || scopedIds.has(String(account.id)));

    useEffect(() => {
        if (!thirdPartyId) return undefined;
        let cancelled = false;
        setPartyAccounts(null);

        postInfo(config.endpoint, { company_id: companyId, thirdParty_id: thirdPartyId })
            .then((response) => {
                if (cancelled) return;
                setPartyAccounts({ thirdPartyId, rows: groupAccounts(readRows(response, 'la cartera')), error: '' });
            })
            .catch((error) => {
                if (cancelled) return;
                setPartyAccounts({ thirdPartyId, rows: [], error: error.message || 'No fue posible consultar la cartera.' });
            });

        return () => { cancelled = true; };
    }, [companyId, config.endpoint, thirdPartyId, partyRevision]);

    const rows = visibleAccounts.map((account) => {
        const key = String(account.id);
        const pending = toUnits(account.pending_amount) ?? 0n;
        const included = Boolean(checked[key]);
        const text = amounts[key] ?? unitsToText(pending);
        const units = included ? toUnits(text) : 0n;
        let error = '';
        if (included && (units === null || units <= 0n)) error = 'Ingresa un valor mayor que cero.';
        else if (included && units > pending) error = 'Supera el saldo pendiente.';
        return { account, key, pending, included, text, units, error };
    });
    const selectedRows = rows.filter((row) => row.included);
    const total = sumUnits(selectedRows.map((row) => row.units));
    const pendingTotal = sumUnits(rows.map((row) => row.pending));

    const paymentRows = payments.map((method) => {
        // Con un solo medio, el valor sigue al total mientras no se edite.
        const value = method.value ?? (payments.length === 1 && total > 0n ? unitsToText(total) : '');
        return { ...method, value, units: toUnits(value) };
    });
    const paid = sumUnits(paymentRows.map((method) => method.units));
    const difference = total - paid;
    const exceeded = total > 0n && difference < 0n;

    const advances = useCustomerAdvances(companyId, thirdPartyId, paymentRows);

    const selectedStores = [...new Set(selectedRows.map((row) => row.account.store_id).filter((id) => id != null))];
    const resolvedStoreId = selectedStores.length === 1
        ? selectedStores[0]
        : storeId || (data?.stores.length === 1 ? data.stores[0].id : '');
    const concept = data?.concepts.find((item) => String(item.id) === String(conceptId));
    const cashBox = data?.cashBoxes.find((item) => String(item.id) === String(cashBoxId));

    const blockReason = (() => {
        if (!thirdPartyId) return `Selecciona el ${config.thirdPartyLabel.toLowerCase()}.`;
        if (accountsLoading) return 'Cargando las cuentas…';
        if (selectedRows.length === 0) return 'Selecciona al menos una cuenta.';
        if (rows.some((row) => row.error)) return 'Revisa los valores de las cuentas.';
        if (!concept) return 'Selecciona el concepto.';
        if (!resolvedStoreId) return 'Selecciona la tienda.';
        // La contabilización exige centro de costo.
        if (!costCenterId) return 'Selecciona el centro de costo.';
        if (paymentRows.length === 0) return 'Agrega un medio de pago.';
        if (paymentRows.some((method) => method.units === null || method.units <= 0n)) {
            return 'Ingresa el valor de cada medio de pago.';
        }
        if (difference !== 0n) return 'Los medios de pago deben sumar el total.';
        return advances.error;
    })();

    const changeThirdParty = (id) => {
        if (id === selectedThirdParty) return;
        setSelectedThirdParty(id);
        setPayments([]);
        setChecked({});
        setAmounts({});
    };

    const addPayment = useCallback((method) => {
        if (method?.id === undefined) return;
        setPayments((current) => (current.some((item) => item.id === method.id)
            ? current
            : [...current, { ...method, value: undefined }]));
    }, []);

    const updatePayment = (id, changes) => {
        setPayments((current) => current.map((item) => (item.id === id ? { ...item, ...changes } : item)));
    };

    const removePayment = (id) => setPayments((current) => current.filter((item) => item.id !== id));

    // El <i> del recibo de caja conserva su estilo y además responde al teclado.
    const iconButton = (label, onActivate) => ({
        role: 'button',
        tabIndex: disabled ? -1 : 0,
        title: label,
        'aria-label': label,
        onClick: () => { if (!disabled) onActivate(); },
        onKeyDown: (event) => {
            if (disabled || (event.key !== 'Enter' && event.key !== ' ')) return;
            event.preventDefault();
            onActivate();
        }
    });

    const buildPayload = () => {
        const totalValue = unitsToText(total);
        const stepByInstance = new Map(instances
            .filter((item) => typeof item === 'object' && item !== null)
            .map((item) => [instanceKey(item), item.step_id]));
        const requested = new Set(requestedInstances);
        const instanceOf = (account) =>
            account.instanceIds.find((id) => requested.has(id)) ?? account.instanceIds[0];
        const instanceIds = [...new Set(selectedRows.map((row) => instanceOf(row.account)).filter(Boolean))];
        // units es un BigInt de cálculo y no puede viajar en el JSON.
        const paymentMethod = paymentRows.map((method) => ({ ...method, units: undefined }));

        return {
            request_id: requestId,
            company_id: companyId,
            created_by: userInfo.user_id,
            user_id: userInfo.user_id,
            store_id: resolvedStoreId,
            bussines_id: bussinesId || undefined,
            costCenter_id: costCenterId || undefined,
            concept_id: concept.id,
            thirdParty_id: thirdParty?.id ?? thirdPartyId,
            thirdParty_name: thirdParty?.names,
            doc_type: config.docType,
            status: 'active',
            subTotal: totalValue,
            total: totalValue,
            description,
            attached,
            instance_id: instanceIds.length === 1 ? instanceIds[0] : undefined,
            instances: instanceIds.map((id) => ({ id, step_id: stepByInstance.get(id) })),
            cashBox_id: cashBox?.id,
            // La caja POS es opcional: sin ella el dinero no entra a ningún turno.
            cash_box_optional: true,
            paymentMethod,
            payedBills: selectedRows.map((row) => ({
                id: row.account.id,
                document_id: row.account.document_id,
                instance_id: instanceOf(row.account),
                pending_amount: row.account.pending_amount,
                due_date: row.account.due_date,
                process_code: row.account.process_code,
                paid_value: unitsToText(row.units)
            })),
            transactionDetails: [
                ...paymentRows.map((method) => ({
                    account_id: method.account_id,
                    subtotal: method.value,
                    total: method.value,
                    type: 'payment',
                    paymentMethod_id: method.id,
                    nature: config.nature,
                    due_date: startedOn,
                    for_wallet: false,
                    for_balance: method.for_balance === true,
                    voucher: method.voucher,
                    cashBox_id: cashBox?.id,
                    shift_id: cashBox?.shift_id
                })),
                {
                    account_id: concept.account_id,
                    subtotal: totalValue,
                    total: totalValue,
                    type: 'operation',
                    nature: config.nature === 'DB' ? 'CR' : 'DB'
                }
            ]
        };
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (saving || blockReason) return;
        setSaving(true);
        setErrorMessage('');

        const payload = buildPayload();
        try {
            const result = onSubmit
                ? await onSubmit(payload, movementMode)
                : await postInfo(config.saveEndpoint, payload);

            if (result?.status === 'Error' || (!onSubmit && result?.status !== 'OK')) {
                throw new Error(result?.message || 'No fue posible registrar el movimiento.');
            }

            addNotification({
                type: 'aproved',
                title: `${config.label} registrado`,
                description: result?.message ?? `Se registraron ${formatUnits(total)}.`
            });

            if (!onSubmit && !isExpense && isElectron) {
                const printable = { ...payload, doc_id: result.id, ownSerial: result.ownSerial };
                try {
                    await printCashRecipt(printable, appInfo, true);
                    await printCashRecipt(printable, appInfo, false);
                } catch (printError) {
                    console.error('No se pudo imprimir el recibo:', printError);
                    addNotification({
                        type: 'error',
                        title: 'Recibo guardado sin imprimir',
                        description: 'Reimprímelo desde el documento.'
                    });
                }
            }

            await reloadFun?.();
            popOutAlert();
        } catch (error) {
            setErrorMessage(error.message || 'No fue posible registrar el movimiento.');
            advances.refresh();
            setSaving(false);
        }
    };

    const disabled = saving || uploading;

    const changeAmount = useCallback((key, text) => {
        setAmounts((current) => ({ ...current, [key]: text }));
    }, []);

    const accountRows = rows.map((row) => ({
        ...row,
        process: row.account.process_code
            ? `${row.account.process_code}#${row.account.instance_serial}`
            : '—',
        document: `${documentTypeName(row.account.doc_type) || 'Documento'} #${row.account.ownSerial ?? row.account.document_id ?? row.key}`,
        createdAt: row.account.created_at ?? '',
        createdLabel: formatCreationDate(row.account.created_at, appInfo?.time_zone),
        dueDate: row.account.due_date ?? '',
        balance: Number(unitsToText(row.pending)),
        value: row.text,
        locked: disabled,
        onAmountChange: changeAmount
    }));

    const dueDates = JSON.stringify([...new Set(accountRows.map((row) => row.dueDate))]);
    const creationDates = JSON.stringify(accountRows.map((row) => [row.createdAt, row.createdLabel]));
    // UniversalTable reinicia el orden si `columns` cambia de referencia.
    const accountColumns = useMemo(() => [
        { key: 'process', label: 'Proceso', flex: '1 1 10rem', minWidth: '10rem' },
        // El documento se queda con el espacio libre; las fechas van compactas.
        { key: 'document', label: 'Documento', flex: '3 1 13.5rem', minWidth: '13.5rem' },
        {
            key: 'createdAt',
            label: 'Creación',
            flex: '0 0 10rem',
            minWidth: '10rem',
            values: JSON.parse(creationDates).map(([value, label]) => ({ value, label }))
        },
        {
            key: 'dueDate',
            label: 'Vencimiento',
            flex: '0 0 11rem',
            minWidth: '11rem',
            values: JSON.parse(dueDates).map((value) => ({ value, label: formatDueDate(value) }))
        },
        { key: 'balance', label: 'Saldo', flex: '1 1 8.5rem', minWidth: '8.5rem' },
        { key: 'value', label: 'Valor', flex: '1 1 9.5rem', minWidth: '9.5rem', sortable: false, filterable: false }
    ], [creationDates, dueDates]);

    const selectAccounts = (keys) => {
        const selected = new Set(keys.map(String));
        setChecked((current) => ({
            ...current,
            ...Object.fromEntries(rows.map((row) => [row.key, selected.has(row.key)]))
        }));
    };

    // Enter en un filtro o en un valor no debe registrar el movimiento.
    const preventImplicitSubmit = (event) => {
        if (event.key === 'Enter' && event.target.tagName === 'INPUT') event.preventDefault();
    };

    return (
        <section className="FormNewCashRecipt FormNewTreasuryMovement">
            <header className="FormNewTreasuryMovementHeader">
                <BoldTitle text={config.title} />
                <DescriptionSpan text={config.description} />
            </header>

            {!data && !loadError && <LoadingSpace title="Cargando cuentas pendientes" />}

            {loadError && (
                <div className="FormNewTreasuryMovementError" role="alert">
                    <span>{loadError}</span>
                    <button type="button" onClick={() => setRevision((value) => value + 1)}>Reintentar</button>
                </div>
            )}

            {data && (
                <form onSubmit={handleSubmit} onKeyDown={preventImplicitSubmit}>
                    {missingCount > 0 && (
                        <p className="FormNewTreasuryMovementNotice" role="status">
                            {missingCount} de los elementos recibidos no tienen saldo en {config.accountsTitle.toLowerCase()}.
                        </p>
                    )}

                    {scopedAccounts.length === 0 && (
                        <p className="FormNewTreasuryMovementNotice" role="status">
                            No hay {config.accountsTitle.toLowerCase()} con saldo pendiente.
                        </p>
                    )}

                    <div className="FormNewTreasuryMovementFilters">
                        {thirdPartyOptions.length > 1 && (
                            <div className="FormNewTreasuryMovementField">
                                <SearchinList
                                    title={config.thirdPartyLabel}
                                    placeHolder={`Selecciona el ${config.thirdPartyLabel.toLowerCase()}`}
                                    list={thirdPartyOptions}
                                    value={selectedThirdParty}
                                    action={changeThirdParty}
                                    disabled={disabled}
                                />
                            </div>
                        )}

                        {thirdPartyOptions.length === 1 && (
                            <div className="FormNewTreasuryMovementField">
                                <FormInput title={config.thirdPartyLabel} value={thirdPartyOptions[0].text ?? ''} disabled={true} required={false} />
                            </div>
                        )}

                        <div className="FormNewTreasuryMovementField">
                            <SearchinList
                                title="Concepto"
                                placeHolder="Selecciona el concepto"
                                disabledPlaceholder="Guardando…"
                                list={data.concepts.map((item) => ({ text: `SGA#${item.id} ${item.name}`, value: item.id }))}
                                value={conceptId}
                                action={setConceptId}
                                disabled={disabled}
                            />
                            {data.concepts.length === 0 && (
                                <span className="FormNewTreasuryMovementHint">
                                    Crea un concepto de cartera {isExpense ? 'con' : 'sin'} salida de caja para continuar.
                                </span>
                            )}
                        </div>

                        {data.cashBoxes.length > 0 && (
                            <div className="FormNewTreasuryMovementField">
                                <SearchinList
                                    title="Caja POS"
                                    placeHolder="Sin caja (opcional)"
                                    disabledPlaceholder="Guardando…"
                                    list={toOptions(data.cashBoxes)}
                                    value={cashBoxId}
                                    action={setCashBoxId}
                                    disabled={disabled}
                                />
                            </div>
                        )}

                        {selectedRows.length > 0 && selectedStores.length !== 1 && data.stores.length > 1 && (
                            <div className="FormNewTreasuryMovementField">
                                <SearchinList
                                    title="Tienda"
                                    placeHolder="Selecciona la tienda"
                                    disabledPlaceholder="Guardando…"
                                    list={toOptions(data.stores)}
                                    value={storeId}
                                    action={setStoreId}
                                    disabled={disabled}
                                />
                            </div>
                        )}

                        {data.bussines.length > 1 && (
                            <div className="FormNewTreasuryMovementField">
                                <SearchinList
                                    title="Negocio"
                                    placeHolder="Selecciona el negocio (opcional)"
                                    disabledPlaceholder="Guardando…"
                                    list={toOptions(data.bussines)}
                                    value={bussinesId}
                                    action={setBussinesId}
                                    disabled={disabled}
                                />
                            </div>
                        )}

                        {data.costCenters.length > 1 && (
                            <div className="FormNewTreasuryMovementField">
                                <SearchinList
                                    title="Centro de costo"
                                    placeHolder="Selecciona el centro de costo"
                                    disabledPlaceholder="Guardando…"
                                    list={toOptions(data.costCenters)}
                                    value={costCenterId}
                                    action={setCostCenterId}
                                    disabled={disabled}
                                />
                            </div>
                        )}
                    </div>

                    <div className="FormNewTreasuryMovementSection">
                        <div className="FormNewTreasuryMovementSectionHead">
                            <h5>{config.accountsTitle}</h5>
                            {rows.length > 0 && (
                                <span>{selectedRows.length} de {rows.length} · pendiente {formatUnits(pendingTotal)}</span>
                            )}
                        </div>
                        {loadedAccounts?.error && (
                            <div className="FormNewTreasuryMovementError" role="alert">
                                <span>{loadedAccounts.error}</span>
                                <button type="button" onClick={() => setPartyRevision((value) => value + 1)}>
                                    Reintentar
                                </button>
                            </div>
                        )}
                        {/* key: cada tercero empieza sin filtros ni orden heredados. */}
                        <UniversalTable
                            key={thirdPartyId}
                            selectable
                            columns={accountColumns}
                            results={accountRows}
                            getRowKey={getAccountKey}
                            rowHeight={ACCOUNT_ROW_HEIGHT}
                            height={rows.length === 0 ? '20vh' : 'fit-content'}
                            loading={accountsLoading}
                            selectedRows={selectedRows.map((row) => row.key)}
                            onSelectionChange={selectAccounts}
                            rowProps={accountRowProps}
                            disabled={disabled}
                            emptyMessage={thirdPartyId
                                ? `No hay ${config.accountsTitle.toLowerCase()} con saldo pendiente`
                                : `Selecciona el ${config.thirdPartyLabel.toLowerCase()} para ver sus cuentas`}
                        />
                    </div>

                    <div className="paymentMehtodsContainer">
                        <SearchinList
                            title="Metodos de pago"
                            placeHolder="Selecione metodos de pago"
                            disabledPlaceholder="Guardando…"
                            noActVal
                            list={data.methods.map((method) => ({ text: method.name, value: method }))}
                            action={addPayment}
                            disabled={disabled}
                        />
                        {paymentRows.some((method) => method.for_balance) && (
                            <div className="advanceStatus" role="status" aria-live="polite">
                                {advances.error && <p>{advances.error}</p>}
                                <button type="button" onClick={advances.refresh} disabled={advances.loading}>
                                    Actualizar saldo a favor
                                </button>
                            </div>
                        )}
                        <div className="gridPaymentMethods">
                            {exceeded && (
                                <span className="warnByValue" role="alert">
                                    El valor ingresado supera el total de las cuentas seleccionadas.
                                </span>
                            )}
                            {paymentRows.map((method) => (
                                <div key={method.id} className={`PaymentMethodCard ${exceeded ? 'disabledPaymentMethodCard' : ''}`}>
                                    <div className="payMC">
                                        <strong>{method.name}</strong>
                                        <input
                                            className="inputPaymentValue"
                                            type="number"
                                            inputMode="decimal"
                                            min={0}
                                            max={method.for_balance ? advances.availableFor(method) : undefined}
                                            step={0.001}
                                            placeholder={method.for_balance
                                                ? `Max $ ${moneyFormat(advances.availableFor(method).toFixed(2))}`
                                                : '$0'}
                                            aria-label={`Valor por ${method.name}`}
                                            value={method.value}
                                            disabled={disabled}
                                            onChange={(event) => updatePayment(method.id, { value: event.target.value })}
                                        />
                                        <i
                                            className="fa-solid fa-trash delPaymentBtn"
                                            {...iconButton(`Eliminar ${method.name}`, () => removePayment(method.id))}
                                        />
                                    </div>
                                    {method.for_balance && (
                                        <p className="advanceSummary">
                                            Disponible: $ {moneyFormat(advances.availableFor(method).toFixed(2))} {method.currency}.
                                        </p>
                                    )}
                                    {!method.aplyVoucher && (
                                        <button
                                            type="button"
                                            className="addVoucherToPayment"
                                            disabled={disabled}
                                            onClick={() => updatePayment(method.id, { aplyVoucher: true })}
                                        >
                                            <i className="fa-solid fa-plus" aria-hidden="true" />
                                            Añadir voucher o referencia a {method.name}
                                        </button>
                                    )}
                                    {method.aplyVoucher && (
                                        <div className="voucherC">
                                            <strong>Voucher o referencia</strong>
                                            <input
                                                type="text"
                                                placeholder="Ej: AR23..."
                                                aria-label={`Referencia de ${method.name}`}
                                                value={method.voucher ?? ''}
                                                disabled={disabled}
                                                onChange={(event) => updatePayment(method.id, { voucher: event.target.value })}
                                            />
                                            <i
                                                className="fa-solid fa-trash delPaymentBtn"
                                                {...iconButton(`Quitar referencia de ${method.name}`, () =>
                                                    updatePayment(method.id, { aplyVoucher: false, voucher: undefined }))}
                                            />
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="FormNewTreasuryMovementFull">
                        <FormInput
                            title="Descripción"
                            textArea
                            required={false}
                            placeholder="Descripción"
                            value={description}
                            action={setDescription}
                            disabled={saving}
                        />
                        <FileInput
                            category="files"
                            placeholder="Adjuntar comprobante"
                            multiple
                            action={setAttached}
                            setDisabled={setUploading}
                            disabled={saving}
                        />
                    </div>

                    <footer className="FormNewTreasuryMovementFooter">
                        <dl aria-live="polite">
                            <div>
                                <dt>{config.totalLabel}</dt>
                                <dd>{formatUnits(total)}</dd>
                            </div>
                            <div>
                                <dt>En medios de pago</dt>
                                <dd>{formatUnits(paid)}</dd>
                            </div>
                            <div className={difference !== 0n ? 'unbalanced' : ''}>
                                <dt>{difference < 0n ? 'Excedente' : 'Falta'}</dt>
                                <dd>{formatUnits(difference < 0n ? -difference : difference)}</dd>
                            </div>
                        </dl>

                        {errorMessage && (
                            <p className="FormNewTreasuryMovementError" role="alert">{errorMessage}</p>
                        )}
                        {blockReason && (
                            <p className="FormNewTreasuryMovementHint" role="status">{blockReason}</p>
                        )}

                        <div className="FormNewTreasuryMovementActions">
                            <FormButton
                                type="button"
                                text="Cancelar"
                                negative
                                disabled={saving}
                                onClick={() => popOutAlert()}
                            />
                            <FormButton
                                type="submit"
                                text={saving ? 'Guardando' : config.title}
                                loading={saving}
                                disabled={disabled || Boolean(blockReason)}
                            />
                        </div>
                    </footer>
                </form>
            )}
        </section>
    );
}
