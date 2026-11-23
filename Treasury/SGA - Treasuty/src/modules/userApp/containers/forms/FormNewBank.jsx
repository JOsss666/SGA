import { useEffect, useState } from "react";
import { useAlert, useAppInfo, useNotifications } from "../../../../context/context";
import { postInfo } from "../../../../utils/functions";
import { BoldTitle } from "../../components/BoldTitle";
import { DescriptionSpan } from "../../components/DescriptionSpan";
import { FormButton } from "../../components/FormButton";
import { FormInput } from "../../components/FormInput";
import { SearchinList } from "../../components/SearchInList";
import "./FormNewBank.css";

const documentOptions = [
    { text: "Compra", value: "compra" },
    { text: "Venta", value: "venta" },
    { text: "Ingreso", value: "ingreso" },
    { text: "Egreso", value: "egreso" },
    { text: "Ajuste", value: "ajuste" },
];

export function FormNewBank({ reloadFun }) {
    const { appInfo } = useAppInfo();
    const { addNotification } = useNotifications();
    const { popOutAlert } = useAlert();

    const [institutions, setInstitutions] = useState([]);
    const [institutionId, setInstitutionId] = useState("");
    const [alias, setAlias] = useState("");
    const [availableCurrencies, setAvailableCurrencies] = useState([]);
    const [allowedCurrencies, setAllowedCurrencies] = useState([]);
    const [primaryCurrency, setPrimaryCurrency] = useState("");
    const [enabledDocuments, setEnabledDocuments] = useState([]);
    const [loadingInstitutions, setLoadingInstitutions] = useState(true);
    const [loading, setLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");

    useEffect(() => {
        let isMounted = true;

        async function loadInstitutions() {
            setLoadingInstitutions(true);

            try {
                const result = await postInfo(
                    "/treasury/banks/listInstitutions",
                    { company_id: appInfo.company_id }
                );

                if (isMounted) {
                    setInstitutions(
                        Array.isArray(result)
                            ? result.map((institution) => ({
                                  text: institution.name,
                                  value: String(institution.institution_id),
                                  data: institution,
                              }))
                            : []
                    );
                }
            } catch (error) {
                if (isMounted) {
                    setErrorMessage(
                        error?.message ?? "No fue posible cargar las instituciones."
                    );
                }
            } finally {
                if (isMounted) setLoadingInstitutions(false);
            }
        }

        loadInstitutions();

        return () => {
            isMounted = false;
        };
    }, [appInfo.company_id]);

    function handleInstitutionChange(value) {
        setInstitutionId(value);

        const institution = institutions.find(
            (item) => item.value === String(value)
        )?.data;

        const currencies = Array.isArray(institution?.operating_currencies)
            ? institution.operating_currencies
            : [];

        setAvailableCurrencies(
            currencies.map((currency) => ({
                text: currency,
                value: currency,
            }))
        );
        setAllowedCurrencies(currencies);
        setPrimaryCurrency(currencies[0] ?? "");
        setErrorMessage("");
    }

    function handleAllowedCurrenciesChange(values) {
        const currencies = Array.isArray(values) ? values : [];
        setAllowedCurrencies(currencies);

        if (!currencies.includes(primaryCurrency)) {
            setPrimaryCurrency(currencies[0] ?? "");
        }
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setErrorMessage("");

        if (!institutionId) {
            setErrorMessage("Selecciona una institución bancaria.");
            return;
        }

        if (!alias.trim()) {
            setErrorMessage("Escribe un alias para el banco.");
            return;
        }

        if (allowedCurrencies.length === 0) {
            setErrorMessage("Selecciona al menos una moneda permitida.");
            return;
        }

        if (!primaryCurrency || !allowedCurrencies.includes(primaryCurrency)) {
            setErrorMessage("Selecciona una moneda principal permitida.");
            return;
        }

        setLoading(true);

        try {
            await postInfo("/treasury/banks/createBank", {
                company_id: appInfo.company_id,
                institution_id: institutionId,
                alias: alias.trim(),
                defaults: {
                    allowed_currencies: allowedCurrencies,
                    primary_currency: primaryCurrency,
                    enabled_documents: enabledDocuments,
                },
            });

            addNotification({
                type: "aproved",
                title: "Banco creado",
                description: `${alias.trim()} se creó correctamente.`,
            });

            if (reloadFun) await reloadFun();
            popOutAlert();
        } catch (error) {
            setErrorMessage(error?.message ?? "No fue posible crear el banco.");
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className="FormNewBank">
            <header className="FormNewBankHeader">
                <BoldTitle text="Crear banco" />
                <DescriptionSpan text="Registra el banco de tu empresa y configura sus valores predeterminados." />
            </header>

            <form onSubmit={handleSubmit}>
                <div className="FormNewBankField">
                    <SearchinList
                        title="Institución bancaria"
                        placeHolder={
                            loadingInstitutions
                                ? "Cargando instituciones..."
                                : "Busca y selecciona una institución"
                        }
                        list={institutions}
                        value={institutionId}
                        action={handleInstitutionChange}
                        disabled={loadingInstitutions || loading}
                    />
                </div>

                <div className="FormNewBankField">
                    <FormInput
                        title="Alias del banco"
                        placeholder="Ejemplo: Bancolombia operativo"
                        value={alias}
                        action={setAlias}
                        disabled={loading}
                    />
                </div>

                <div className="FormNewBankField">
                    <SearchinList
                        title="Monedas permitidas"
                        placeHolder={
                            institutionId
                                ? "Selecciona una o varias monedas"
                                : "Selecciona primero una institución"
                        }
                        list={availableCurrencies}
                        value={allowedCurrencies}
                        action={handleAllowedCurrenciesChange}
                        multiple
                        keepOpenOnMultiple
                        disabled={!institutionId || loading}
                    />
                </div>

                <div className="FormNewBankField">
                    <SearchinList
                        title="Moneda principal"
                        placeHolder={
                            allowedCurrencies.length
                                ? "Selecciona la moneda principal"
                                : "Selecciona primero las monedas"
                        }
                        list={availableCurrencies.filter((currency) =>
                            allowedCurrencies.includes(currency.value)
                        )}
                        value={primaryCurrency}
                        action={setPrimaryCurrency}
                        disabled={!allowedCurrencies.length || loading}
                    />
                </div>

                <div className="FormNewBankField FormNewBankDocuments">
                    <SearchinList
                        title="Documentos habilitados"
                        placeHolder="Selecciona los documentos permitidos"
                        list={documentOptions}
                        value={enabledDocuments}
                        action={setEnabledDocuments}
                        multiple
                        keepOpenOnMultiple
                        disabled={loading}
                    />
                </div>

                {errorMessage && (
                    <p className="FormNewBankError" role="alert">
                        {errorMessage}
                    </p>
                )}

                <div className="FormNewBankActions">
                    <FormButton
                        type="button"
                        text="Cancelar"
                        negative
                        disabled={loading}
                        onClick={() => popOutAlert()}
                    />
                    <FormButton
                        type="submit"
                        text={loading ? "Creando banco" : "Crear banco"}
                        loading={loading}
                        disabled={loading || loadingInstitutions}
                    />
                </div>
            </form>
        </section>
    );
}