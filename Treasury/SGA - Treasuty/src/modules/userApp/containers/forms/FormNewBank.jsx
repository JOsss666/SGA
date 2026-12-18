import { useEffect, useState } from "react";
import { useAlert, useAppInfo, useNotifications } from "../../../../context/context";
import { postInfo } from "../../../../utils/functions";
import { BoldTitle } from "../../components/BoldTitle";
import { DescriptionSpan } from "../../components/DescriptionSpan";
import { FormButton } from "../../components/FormButton";
import { FormInput } from "../../components/FormInput";
import { SearchinList } from "../../components/SearchInList";
import { EnabledDocumentsSelector } from "../../components/enabledDocumentsSelector";
import "./FormNewBank.css";

const documentOptions = [
    { text: "Compra", value: "compra" },
    { text: "Venta", value: "venta" },
    { text: "Ingreso", value: "ingreso" },
    { text: "Egreso", value: "egreso" },
    { text: "Ajuste", value: "ajuste" },
];

const currencyOptions = (
    typeof Intl.supportedValuesOf === "function"
        ? Intl.supportedValuesOf("currency")
        : ["COP", "USD", "EUR", "GBP", "MXN", "BRL", "CLP", "PEN"]
).map((currency) => ({ text: currency, value: currency }));

export function FormNewBank({ reloadFun }) {
    const { appInfo } = useAppInfo();
    const { addNotification } = useNotifications();
    const { popOutAlert } = useAlert();

    const [institutions, setInstitutions] = useState([]);
    const [institutionId, setInstitutionId] = useState("");
    const [alias, setAlias] = useState("");
    const [currency, setCurrency] = useState("");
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
        setErrorMessage("");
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

        if (!currencyOptions.some((option) => option.value === currency)) {
            setErrorMessage("Selecciona una moneda.");
            return;
        }

        setLoading(true);

        try {
            await postInfo("/treasury/banks/createBank", {
                company_id: appInfo.company_id,
                institution_id: institutionId,
                alias: alias.trim(),
                defaults: {
                    allowed_currencies: [currency],
                    primary_currency: currency,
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
                <BoldTitle text="Nuevo banco" />
                <DescriptionSpan text={"Registra el banco de tu empresa y configura sus valores predeterminados."}/>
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
                        title="Moneda"
                        placeHolder="Selecciona una moneda"
                        list={currencyOptions}
                        value={currency}
                        action={setCurrency}
                        disabled={loading}
                    />
                </div>

                <div className="FormNewBankField FormNewBankDocuments">
                    <EnabledDocumentsSelector
                        title="Documentos habilitados"
                        options={documentOptions}
                        value={enabledDocuments}
                        onChange={setEnabledDocuments}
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
