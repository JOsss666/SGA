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
import "./FormNewBankAccount.css";

const documentOptions = [
    { text: "Compra", value: "compra" },
    { text: "Venta", value: "venta" },
    { text: "Ingreso", value: "ingreso" },
    { text: "Egreso", value: "egreso" },
    { text: "Ajuste", value: "ajuste" },
    { text: "POS", value: "pos" },
];

export function FormNewBankAccount({ info = {}, reloadFun }) {
    const { appInfo } = useAppInfo();
    const { addNotification } = useNotifications();
    const { popOutAlert } = useAlert();

    const bankId = String(info?.bank_id ?? info?.id ?? "");

    const [accountNumber, setAccountNumber] = useState("");
    const [ledgerAccountId, setLedgerAccountId] = useState("");
    const [ledgerAccounts, setLedgerAccounts] = useState([]);
    const [allowedCurrencies, setAllowedCurrencies] = useState([]);
    const [primaryCurrency, setPrimaryCurrency] = useState("");
    const [inheritsFromBank, setInheritsFromBank] = useState(true);
    const [enabledDocuments, setEnabledDocuments] = useState([]);
    const [loadingData, setLoadingData] = useState(true);
    const [loading, setLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");

    const currencyOptions = allowedCurrencies.map((currency) => ({
        text: currency,
        value: currency,
    }));

    const ledgerAccountOptions = ledgerAccounts.map((account) => ({
        text: `${account.code ?? ""} ${account.name ?? ""}`.trim(),
        value: String(account.id),
    }));

    useEffect(() => {
        let isMounted = true;

        async function loadFormData() {
            setLoadingData(true);
            setErrorMessage("");

            if (!bankId) {
                setErrorMessage("No se recibió el banco para esta cuenta.");
                setLoadingData(false);
                return;
            }

            try {
                const [banksResult, institutionsResult, ledgerResult] =
                    await Promise.all([
                        postInfo("/treasury/banks/listBanks", {
                            company_id: appInfo.company_id,
                        }),
                        postInfo("/treasury/banks/listInstitutions", {
                            company_id: appInfo.company_id,
                        }),
                        postInfo("/getAccounts", {
                            company_id: appInfo.company_id,
                        }),
                    ]);

                const banks = Array.isArray(banksResult) ? banksResult : [];
                const institutions = Array.isArray(institutionsResult)
                    ? institutionsResult
                    : [];
                const ledgerRows = Array.isArray(ledgerResult?.[1])
                    ? ledgerResult[1]
                          :[];

                const accounts = ledgerRows.filter(
                    (account) =>
                           String(account.company_id) === String(appInfo.company_id) ||
                           String(account.company_id) === "0"   
                
                );

                const bank = banks.find(
                    (item) =>
                        String(item.bank_id) === bankId &&
                        item.status === "active"
                );

                if (!bank) {
                    throw new Error(
                        "No se encontró un banco activo para esta empresa."
                    );
                }

                const institution = institutions.find(
                    (item) =>
                        String(item.institution_id) ===
                        String(bank.institution_id)
                );

                const institutionCurrencies = Array.isArray(
                    institution?.operating_currencies
                )
                    ? institution.operating_currencies.map((currency) =>
                          String(currency).toUpperCase()
                      )
                    : [];

                const bankCurrencies = Array.isArray(
                    bank.defaults?.allowed_currencies
                )
                    ? bank.defaults.allowed_currencies.map((currency) =>
                          String(currency).toUpperCase()
                      )
                    : institutionCurrencies;

                const availableCurrencies = institutionCurrencies.filter(
                    (currency) => bankCurrencies.includes(currency)
                );

                if (isMounted) {
                    setLedgerAccounts(accounts);
                    setAllowedCurrencies(availableCurrencies);

                    const bankPrimaryCurrency = String(
                        bank.defaults?.primary_currency ?? ""
                    ).toUpperCase();

                    setPrimaryCurrency(
                        availableCurrencies.includes(bankPrimaryCurrency)
                            ? bankPrimaryCurrency
                            : availableCurrencies[0] ?? ""
                    );

                    setEnabledDocuments(
                        Array.isArray(bank.defaults?.enabled_documents)
                            ? bank.defaults.enabled_documents
                            : []
                    );
                }
            } catch (error) {
                if (isMounted) {
                    setErrorMessage(
                        error?.error?.message ??
                            error?.message ??
                            "No fue posible cargar los datos del formulario."
                    );
                }
            } finally {
                if (isMounted) setLoadingData(false);
            }
        }

        loadFormData();

        return () => {
            isMounted = false;
        };
    }, [appInfo.company_id, bankId]);

    function handleCurrenciesChange(values) {
        const currencies = Array.isArray(values) ? values : [];
        setAllowedCurrencies(currencies);

        if (!currencies.includes(primaryCurrency)) {
            setPrimaryCurrency(currencies[0] ?? "");
        }
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setErrorMessage("");

        if (!bankId) {
            setErrorMessage("No se recibió el banco al que pertenece la cuenta.");
            return;
        }

        if (!accountNumber.trim()) {
            setErrorMessage("Escribe el número de la cuenta bancaria.");
            return;
        }

        if (!ledgerAccountId) {
            setErrorMessage("Selecciona una cuenta contable existente.");
            return;
        }

        if (allowedCurrencies.length === 0) {
            setErrorMessage("Selecciona al menos una moneda permitida.");
            return;
        }

        if (
            !primaryCurrency ||
            !allowedCurrencies.includes(primaryCurrency)
        ) {
            setErrorMessage("Selecciona una moneda principal permitida.");
            return;
        }

        if (!inheritsFromBank && enabledDocuments.length === 0) {
            setErrorMessage(
                "Selecciona documentos para la cuenta o activa la herencia del banco."
            );
            return;
        }

        setLoading(true);

        const overrides = enabledDocuments.length
            ? { enabled_documents: enabledDocuments }
            : {};

        try {
            await postInfo("/treasury/banks/createAccount", {
                company_id: appInfo.company_id,
                bank_id: bankId,
                account_number: accountNumber.trim(),
                account_id: ledgerAccountId,
                currency_policy: {
                    allowed_currencies: allowedCurrencies,
                    primary_currency: primaryCurrency,
                },
                inheritance: {
                    inherits_from_bank: inheritsFromBank,
                    overrides,
                },
            });

            addNotification({
                type: "aproved",
                title: "Cuenta bancaria creada",
                description: `La cuenta ${accountNumber.trim()} se creó correctamente.`,
            });

            if (reloadFun) {
                await reloadFun();
            }

            popOutAlert();
        } catch (error) {
            setErrorMessage(
                error?.error?.message ??
                    error?.message ??
                    "No fue posible crear la cuenta bancaria."
            );
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className="FormNewBankAccount">
            <header className="FormNewBankAccountHeader">
                <BoldTitle text="Crear cuenta bancaria" />
                <DescriptionSpan text="Registra una cuenta bancaria y configura su vínculo contable y monedas permitidas." />
            </header>

            <form onSubmit={handleSubmit}>
                <div className="FormNewBankAccountField">
                    <FormInput
                        title="Número de cuenta bancaria"
                        placeholder="Escribe el número de la cuenta"
                        value={accountNumber}
                        action={setAccountNumber}
                        disabled={loading || loadingData}
                    />
                </div>

                <div className="FormNewBankAccountField">
                    <SearchinList
                        title="Cuenta contable asociada"
                        placeHolder={
                            loadingData
                                ? "Cargando cuentas contables..."
                                : "Selecciona una cuenta contable existente"
                        }
                        list={ledgerAccountOptions}
                        value={ledgerAccountId}
                        action={setLedgerAccountId}
                        disabled={loading || loadingData}
                    />
                    <p className="FormNewBankAccountHint">
                        Este campo vincula la cuenta bancaria con una cuenta
                        contable existente.
                    </p>
                </div>

                <div className="FormNewBankAccountField">
                    <SearchinList
                        title="Monedas permitidas"
                        placeHolder="Selecciona una o varias monedas"
                        list={currencyOptions}
                        value={allowedCurrencies}
                        action={handleCurrenciesChange}
                        multiple
                        keepOpenOnMultiple
                        disabled={loading || loadingData}
                    />
                </div>

                <div className="FormNewBankAccountField">
                    <SearchinList
                        title="Moneda principal"
                        placeHolder="Selecciona la moneda principal"
                        list={currencyOptions.filter((currency) =>
                            allowedCurrencies.includes(currency.value)
                        )}
                        value={primaryCurrency}
                        action={setPrimaryCurrency}
                        disabled={
                            loading ||
                            loadingData ||
                            allowedCurrencies.length === 0
                        }
                    />
                </div>

                <div className="FormNewBankAccountInheritance">
                    <label>
                        <input
                            type="checkbox"
                            checked={inheritsFromBank}
                            onChange={(event) =>
                                setInheritsFromBank(event.target.checked)
                            }
                            disabled={loading || loadingData}
                        />
                        <span>Heredar la configuración del banco</span>
                    </label>
                </div>

                <div className="FormNewBankAccountField FormNewBankAccountDocuments">
                    <SearchinList
                        title="Documentos habilitados para esta cuenta"
                        placeHolder="Selecciona documentos para personalizar la cuenta"
                        list={documentOptions}
                        value={enabledDocuments}
                        action={setEnabledDocuments}
                        multiple
                        keepOpenOnMultiple
                        disabled={loading || loadingData}
                    />
                </div>

                {errorMessage && (
                    <p className="FormNewBankAccountError" role="alert">
                        {errorMessage}
                    </p>
                )}

                <div className="FormNewBankAccountActions">
                    <FormButton
                        type="button"
                        text="Cancelar"
                        negative
                        disabled={loading}
                        onClick={() => popOutAlert()}
                    />

                    <FormButton
                        type="submit"
                        text={
                            loading
                                ? "Creando cuenta"
                                : "Crear cuenta bancaria"
                        }
                        loading={loading}
                        disabled={loading || loadingData}
                    />
                </div>
            </form>
        </section>
    );
}