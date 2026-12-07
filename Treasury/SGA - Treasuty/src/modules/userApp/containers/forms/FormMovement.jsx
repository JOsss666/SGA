import { useEffect, useState } from "react";
import {
    useAlert,
    useAppInfo,
    useNotifications,
} from "../../../../context/context";
import { postInfo } from "../../../../utils/functions";
import { BoldTitle } from "../../components/BoldTitle";
import { DescriptionSpan } from "../../components/DescriptionSpan";
import { FormButton } from "../../components/FormButton";
import { FormInput } from "../../components/FormInput";
import { SearchinList } from "../../components/SearchInList";
import "./FormMovement.css";

const bankModuleOptions = [
    { text: "Ventas", value: "ventas" },
    { text: "Compras", value: "compras" },
    { text: "Punto de venta", value: "pos" },
    { text: "Tesorería", value: "tesoreria" },
];

const documentTypeOptions = [
    { text: "Compra", value: "compra" },
    { text: "Venta", value: "venta" },
    { text: "Ingreso", value: "ingreso" },
    { text: "Egreso", value: "egreso" },
    { text: "Ajuste", value: "ajuste" },
    { text: "POS", value: "pos" },
];

const directionOptions = [
    { text: "Ingreso", value: "in" },
    { text: "Egreso", value: "out" },
];

const conceptOptions = [
    { text: "Principal", value: "principal" },
    { text: "Impuesto", value: "impuesto" },
    { text: "Retención", value: "retencion" },
    { text: "Comisión", value: "comision" },
];

function createUuid() {
    if (globalThis.crypto?.randomUUID) {
        return globalThis.crypto.randomUUID();
    }

    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
        const randomValue = Math.floor(Math.random() * 16);
        const value = char === "x" ? randomValue : (randomValue & 0x3) | 0x8;
        return value.toString(16);
    });
}

function createEmptyDetail() {
    return {
        rowId: createUuid(),
        currency: "",
        amount: "",
        direction: "in",
        concept: "principal",
    };
}

export function FormMovement({ forUpdate = false, info = {} }) {
    const { appInfo } = useAppInfo();
    const { addNotification } = useNotifications();
    const { popOutAlert } = useAlert();

    const initialBankId = String(info?.bank_id ?? info?.id ?? "");

    const [banks, setBanks] = useState([]);
    const [bankId, setBankId] = useState(initialBankId);
    const [accounts, setAccounts] = useState([]);
    const [bankAccountId, setBankAccountId] = useState("");
    const [selectedAccount, setSelectedAccount] = useState(null);

    const [module, setModule] = useState("");
    const [documentType, setDocumentType] = useState("");
    const [documentId, setDocumentId] = useState("");
    const [documentNumber, setDocumentNumber] = useState("");
    const [description, setDescription] = useState("");
    const [details, setDetails] = useState([createEmptyDetail()]);

    const [loadingBanks, setLoadingBanks] = useState(false);
    const [loadingAccounts, setLoadingAccounts] = useState(false);
    const [loading, setLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");

    const bankOptions = banks.map((bank) => ({
        text: bank.alias,
        value: String(bank.bank_id),
    }));

    const accountOptions = accounts.map((account) => ({
        text: account.account_number,
        value: String(account.bank_account_id),
    }));

    const currencyOptions = (
        selectedAccount?.currency_policy?.allowed_currencies ?? []
    ).map((currency) => ({
        text: currency,
        value: currency,
    }));

    useEffect(() => {
        let isMounted = true;

        async function loadBanks() {
            setLoadingBanks(true);

            try {
                const result = await postInfo("/treasury/banks/listBanks", {
                    company_id: appInfo.company_id,
                });

                if (isMounted) {
                    setBanks(
                        Array.isArray(result)
                            ? result.filter((bank) => bank.status === "active")
                            : []
                    );
                }
            } catch (error) {
                if (isMounted) {
                    setErrorMessage(
                        error?.error?.message ??
                            error?.message ??
                            "No fue posible cargar los bancos."
                    );
                }
            } finally {
                if (isMounted) setLoadingBanks(false);
            }
        }

        if (!initialBankId) {
            loadBanks();
        }

        return () => {
            isMounted = false;
        };
    }, [appInfo.company_id, initialBankId]);

    useEffect(() => {
        let isMounted = true;

        async function loadAccounts() {
            if (!bankId) {
                setAccounts([]);
                setBankAccountId("");
                setSelectedAccount(null);
                return;
            }

            setLoadingAccounts(true);
            setAccounts([]);
            setBankAccountId("");
            setSelectedAccount(null);

            try {
                const result = await postInfo("/treasury/banks/listAccounts", {
                    company_id: appInfo.company_id,
                    bank_id: bankId,
                });

                if (isMounted) {
                    setAccounts(
                        Array.isArray(result)
                            ? result.filter((account) => account.status === "active")
                            : []
                    );
                }
            } catch (error) {
                if (isMounted) {
                    setErrorMessage(
                        error?.error?.message ??
                            error?.message ??
                            "No fue posible cargar las cuentas bancarias."
                    );
                }
            } finally {
                if (isMounted) setLoadingAccounts(false);
            }
        }

        loadAccounts();

        return () => {
            isMounted = false;
        };
    }, [appInfo.company_id, bankId]);

    function handleBankChange(value) {
        setBankId(String(value));
        setErrorMessage("");
    }

    function handleBankAccountChange(value) {
        const account = accounts.find(
            (item) => String(item.bank_account_id) === String(value)
        );

        setBankAccountId(String(value));
        setSelectedAccount(account ?? null);

        const defaultCurrency =
            account?.currency_policy?.primary_currency ??
            account?.currency_policy?.allowed_currencies?.[0] ??
            "";

        setDetails((currentDetails) =>
            currentDetails.map((detail) => ({
                ...detail,
                currency: defaultCurrency,
            }))
        );

        setErrorMessage("");
    }

    function updateDetail(rowId, field, value) {
        setDetails((currentDetails) =>
            currentDetails.map((detail) =>
                detail.rowId === rowId
                    ? { ...detail, [field]: value }
                    : detail
            )
        );
    }

    function addDetail() {
        const defaultCurrency =
            selectedAccount?.currency_policy?.primary_currency ??
            selectedAccount?.currency_policy?.allowed_currencies?.[0] ??
            "";

        setDetails((currentDetails) => [
            ...currentDetails,
            { ...createEmptyDetail(), currency: defaultCurrency },
        ]);
    }

    function removeDetail(rowId) {
        setDetails((currentDetails) =>
            currentDetails.length > 1
                ? currentDetails.filter((detail) => detail.rowId !== rowId)
                : currentDetails
        );
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setErrorMessage("");

        if (forUpdate) {
            setErrorMessage(
                "La actualización de movimientos todavía no está habilitada en el servicio."
            );
            return;
        }

        if (!bankId) {
            setErrorMessage("Selecciona un banco.");
            return;
        }

        if (!bankAccountId) {
            setErrorMessage("Selecciona una cuenta bancaria.");
            return;
        }

        if (!module || !documentType) {
            setErrorMessage("Selecciona el módulo y el tipo de documento.");
            return;
        }

        if (!/^[1-9]\d*$/.test(String(documentId).trim())) {
            setErrorMessage("El ID del documento debe ser un entero positivo.");
            return;
        }

        const currencies = selectedAccount?.currency_policy?.allowed_currencies ?? [];
        const invalidDetail = details.find(
            (detail) =>
                !detail.currency ||
                !currencies.includes(detail.currency) ||
                !detail.amount ||
                Number(detail.amount) <= 0 ||
                !detail.direction ||
                !detail.concept
        );

        if (invalidDetail) {
            setErrorMessage(
                "Completa cada detalle con una moneda permitida, monto mayor que cero, dirección y concepto."
            );
            return;
        }

        setLoading(true);

        const movement = {
            schema_version: "1.0",
            idempotency_key: `manual:${createUuid()}`,
            operation: "create",
            bank_account_id: bankAccountId,
            company_id: appInfo.company_id,
            origin: {
                module,
                document_type: documentType,
                document_id: String(documentId).trim(),
                document_number: documentNumber.trim() || null,
            },
            description: description.trim() || null,
            created_at: new Date().toISOString(),
            context: {},
            details: details.map((detail) => ({
                detail_id: createUuid(),
                currency: detail.currency,
                amount: Number(detail.amount),
                direction: detail.direction,
                concept: detail.concept,
                reverses_detail_id: null,
                metadata: {},
            })),
        };

        try {
            await postInfo("/treasury/banks/registerMovement", movement);

            addNotification({
                type: "aproved",
                title: "Movimiento creado",
                description: "El movimiento bancario se registró correctamente.",
            });

            popOutAlert();
        } catch (error) {
            setErrorMessage(
                error?.error?.message ??
                    error?.message ??
                    "No fue posible registrar el movimiento."
            );
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className="FormMovement">
            <header className="FormMovementHeader">
                <BoldTitle
                    text={forUpdate ? "Actualizar movimiento" : "Nuevo movimiento"}
                />
                <DescriptionSpan
                    text={
                        forUpdate
                            ? "Actualiza la información del movimiento bancario."
                            : "Registra un movimiento y sus detalles para la cuenta bancaria."
                    }
                />
            </header>

            <form onSubmit={handleSubmit}>
                {!initialBankId && (
                    <div className="FormMovementField">
                        <SearchinList
                            title="Banco"
                            placeHolder={
                                loadingBanks
                                    ? "Cargando bancos..."
                                    : "Selecciona un banco"
                            }
                            list={bankOptions}
                            value={bankId}
                            action={handleBankChange}
                            disabled={loadingBanks || loading}
                        />
                    </div>
                )}

                <div className="FormMovementField">
                    <SearchinList
                        title="Cuenta bancaria"
                        placeHolder={
                            loadingAccounts
                                ? "Cargando cuentas..."
                                : "Selecciona una cuenta bancaria"
                        }
                        list={accountOptions}
                        value={bankAccountId}
                        action={handleBankAccountChange}
                        disabled={!bankId || loadingAccounts || loading}
                    />
                </div>

                <div className="FormMovementField">
                    <SearchinList
                        title="Módulo de origen"
                        placeHolder="Selecciona el módulo"
                        list={bankModuleOptions}
                        value={module}
                        action={setModule}
                        disabled={loading}
                    />
                </div>

                <div className="FormMovementField">
                    <SearchinList
                        title="Tipo de documento"
                        placeHolder="Selecciona el tipo de documento"
                        list={documentTypeOptions}
                        value={documentType}
                        action={setDocumentType}
                        disabled={loading}
                    />
                </div>

                <div className="FormMovementField">
                    <FormInput
                        title="ID del documento"
                        type="number"
                        min="1"
                        step="1"
                        placeholder="Ejemplo: 2041"
                        value={documentId}
                        action={setDocumentId}
                        disabled={loading}
                    />
                </div>

                <div className="FormMovementField">
                    <FormInput
                        title="Número del documento"
                        placeholder="Ejemplo: FV-00912"
                        value={documentNumber}
                        action={setDocumentNumber}
                        required={false}
                        disabled={loading}
                    />
                </div>

                <div className="FormMovementField FormMovementDescription">
                    <FormInput
                        title="Descripción"
                        placeholder="Describe brevemente el movimiento"
                        value={description}
                        action={setDescription}
                        required={false}
                        disabled={loading}
                    />
                </div>

                <section className="FormMovementDetails">
                    <div className="FormMovementDetailsHeader">
                        <h2>Detalles del movimiento</h2>
                        <FormButton
                            type="button"
                            text="Agregar detalle"
                            disabled={loading}
                            onClick={addDetail}
                        >
                            <i className="fa-solid fa-plus" aria-hidden="true" />
                        </FormButton>
                    </div>

                    {details.map((detail, index) => (
                        <div className="FormMovementDetail" key={detail.rowId}>
                            <h3>Detalle {index + 1}</h3>

                            <div className="FormMovementField">
                                <SearchinList
                                    title="Moneda"
                                    placeHolder={
                                        bankAccountId
                                            ? "Selecciona una moneda"
                                            : "Selecciona primero una cuenta"
                                    }
                                    list={currencyOptions}
                                    value={detail.currency}
                                    action={(value) =>
                                        updateDetail(detail.rowId, "currency", value)
                                    }
                                    disabled={!bankAccountId || loading}
                                />
                            </div>

                            <div className="FormMovementField">
                                <FormInput
                                    title="Monto"
                                    type="number"
                                    min="0.000001"
                                    step="any"
                                    placeholder="0"
                                    value={detail.amount}
                                    action={(value) =>
                                        updateDetail(detail.rowId, "amount", value)
                                    }
                                    disabled={loading}
                                />
                            </div>

                            <div className="FormMovementField">
                                <SearchinList
                                    title="Dirección"
                                    placeHolder="Selecciona ingreso o egreso"
                                    list={directionOptions}
                                    value={detail.direction}
                                    action={(value) =>
                                        updateDetail(detail.rowId, "direction", value)
                                    }
                                    disabled={loading}
                                />
                            </div>

                            <div className="FormMovementField">
                                <SearchinList
                                    title="Concepto"
                                    placeHolder="Selecciona un concepto"
                                    list={conceptOptions}
                                    value={detail.concept}
                                    action={(value) =>
                                        updateDetail(detail.rowId, "concept", value)
                                    }
                                    disabled={loading}
                                />
                            </div>

                            {details.length > 1 && (
                                <FormButton
                                    type="button"
                                    text="Quitar detalle"
                                    negative
                                    disabled={loading}
                                    onClick={() => removeDetail(detail.rowId)}
                                >
                                    <i className="fa-solid fa-trash" aria-hidden="true" />
                                </FormButton>
                            )}
                        </div>
                    ))}
                </section>

                {errorMessage && (
                    <p className="FormMovementError" role="alert">
                        {errorMessage}
                    </p>
                )}

                <div className="FormMovementActions">
                    <FormButton
                        type="button"
                        text="Cancelar"
                        negative
                        disabled={loading}
                        onClick={() => popOutAlert()}
                    />

                    <FormButton
                        type="submit"
                        text={loading ? "Registrando movimiento" : "Crear movimiento"}
                        loading={loading}
                        disabled={loading || loadingAccounts || loadingBanks}
                    />
                </div>
            </form>
        </section>
    );
}