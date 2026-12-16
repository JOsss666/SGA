import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
    useAlert,
    useAppInfo,
    useNotifications,
} from "../../../context/context";
import { postInfo } from "../../../utils/functions";
import { BoldTitle } from "../components/BoldTitle";
import { DescriptionSpan } from "../components/DescriptionSpan";
import { FormButton } from "../components/FormButton";
import { SearchBar } from "../components/SearchBar";
import { BankCard } from "../components/BankCard";
import { BankCardSkeleton } from "../components/bankCardSkeleton";
import { FormNewBank } from "../containers/forms/FormNewBank";
import "./Banks.css";

export function Banks() {
    const { popInAlert } = useAlert();
    const { appInfo } = useAppInfo();
    const { addNotification } = useNotifications();
    const [searchValue, setSearchValue] = useState("");
    const [banks, setBanks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [errorMessage, setErrorMessage] = useState("");

    const navigate = useNavigate();
    const params = useParams();

    const loadBanks = useCallback(async () => {
        if (!appInfo?.company_id) return;

        setLoading(true);
        setErrorMessage("");

        try {
            const result = await postInfo("/treasury/banks/listBanks", {
                company_id: appInfo.company_id,
            });

            setBanks(Array.isArray(result) ? result : []);
        } catch (error) {
            setErrorMessage(
                error?.error?.message ??
                    error?.message ??
                    "No fue posible cargar los bancos."
            );
        } finally {
            setLoading(false);
        }
    }, [appInfo?.company_id]);

    useEffect(() => {
        loadBanks();
    }, [loadBanks]);

    const handleNavigate = (bankId) => {
        navigate(
            `/SGA_treasury/${params.company_key}/${params.user_key}/banks/${bankId}`
        );
    };

    const searchText = searchValue.trim().toLocaleLowerCase("es");

    const filteredBanks = banks.filter((bank) => {
        const searchableText = [
            bank.alias,
            bank.institution_name,
            bank.institution_id,
        ]
            .filter(Boolean)
            .join(" ")
            .toLocaleLowerCase("es");

        return searchableText.includes(searchText);
    });

    const openCreateBankForm = () => {
        popInAlert(<FormNewBank reloadFun={loadBanks} />);
    };

    return (
        <div className="banks">
            <div className="headSection">
                <BoldTitle text="Administración de Bancos" />
                <DescriptionSpan text="Consulte saldo, cuentas y movimientos de su banco" />
            </div>

            <div className="filtersContainer">
                <SearchBar
                    placeholder="Buscar en bancos"
                    value={searchValue}
                    action={setSearchValue}
                />

                <FormButton
                    className="banksCreateButton"
                    text="Crear banco"
                    onClick={openCreateBankForm}
                >
                    <i className="fa-solid fa-plus" aria-hidden="true" />
                </FormButton>
            </div>

            {errorMessage && (
                <p className="banksError" role="alert">
                    {errorMessage}
                </p>
            )}

            {loading ? (
                <div className="banksCards" role="status" aria-label="Cargando bancos">
                    {Array.from({ length: 4 }, (_, index) => (
                        <BankCardSkeleton key={index} />
                    ))}
                </div>
            ) : (
                <div className="banksCards">
                    {filteredBanks.length > 0 ? (
                        filteredBanks.map((bank) => (
                            <BankCard
                                key={bank.bank_id}
                                info={{
                                    ...bank,
                                    id: bank.bank_id,
                                    title: bank.alias,
                                    description:
                                        bank.institution_name ??
                                        `Institución bancaria ${bank.institution_id}`,
                                    notifications: 0,
                                }}
                                onDetails={() => handleNavigate(bank.bank_id)}
                            />
                        ))
                    ) : (
                        <p className="banksEmpty">
                            No se encontraron bancos para esta empresa.
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}