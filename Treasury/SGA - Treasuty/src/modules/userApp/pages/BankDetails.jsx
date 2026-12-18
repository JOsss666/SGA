import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useAlert, useAppInfo } from "../../../context/context";
import { postInfo } from "../../../utils/functions";
import { FormNewBankAccount } from "../containers/forms/FormNewBankAccount";
import { FormMovement } from "../containers/forms/FormMovement";
import { ButtonDownload } from "../components/ButtonDownload";
import { MoreOptions } from "../components/MoreOptions";
import { FormInput } from "../components/FormInput";
import { FormButton } from "../components/FormButton";
import { SelectOptions } from "../components/SelectOptions";
import { SearchBar } from "../components/SearchBar";
import { UniversalTable } from "../containers/universalTable";
import { NoAccess } from "../containers/NoAccess";
import { PathLocation } from "../components/PathLocation";
import "./BankDetails.css";

const tabs = [
    "Movimientos",
    "Información general",
    "Cuentas Bancarias",
    "Conciliación Bancaria",
    "Informes",
    "Estadísticas",
];

const movementColumns = [
    { key: "date", label: "Fecha", minWidth: "9rem" },
    { key: "reference", label: "Referencia", minWidth: "9rem" },
    { key: "description", label: "Descripción", minWidth: "14rem" },
    { key: "source", label: "Origen", minWidth: "10rem" },
    { key: "type", label: "Tipo", minWidth: "9rem" },
    { key: "value", label: "Valor", minWidth: "10rem" },
    { key: "balance", label: "Saldo", minWidth: "10rem" },
];

const downloadColumns = movementColumns.map(({ key, label }) => ({
    key,
    header: label,
    width: 20,
}));

const accountDownloadColumns = [
    { key: "name", header: "Cuenta", width: 24 },
    { key: "type", header: "Monedas", width: 22 },
    { key: "number", header: "Número", width: 18 },
    { key: "description", header: "Descripción", width: 48 },
    { key: "balance", header: "Saldos por moneda", width: 28 },
];

const accountOptions = [
    {
        text: "Ver movimientos",
        icon: <i className="fa-solid fa-arrow-right-arrow-left" />,
    },
    {
        text: "Editar cuenta",
        icon: <i className="fa-solid fa-pencil" />,
    },
];

const toRows = (result) => {
    if (Array.isArray(result)) return result;
    if (Array.isArray(result?.[1])) return result[1];
    return [];
};

const formatCurrency = (value, currency = "COP") => {
    const amount = typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value)
        ? value
        : Number(value) || 0;

    try {
        return new Intl.NumberFormat("es-CO", {
            style: "currency",
            currency,
            maximumFractionDigits: 6,
        }).format(amount);
    } catch {
        return `${currency} ${amount}`;
    }
};

const getBalanceLabel = (balances, available, primaryCurrency) => {
    if (!available) return "Saldo no disponible";
    if (balances.length) {
        return balances.map((balance) => `${balance.currency} ${balance.balance}`).join(" / ");
    }
    return primaryCurrency ? formatCurrency(0, primaryCurrency) : "Sin movimientos";
};

const getDirectionLabel = (direction) => {
    const normalizedDirection = String(direction ?? "").toLowerCase();

    const labels = {
        in: "Ingreso",
        income: "Ingreso",
        ingreso: "Ingreso",
        credit: "Crédito",
        credito: "Crédito",
        out: "Egreso",
        expense: "Egreso",
        egreso: "Egreso",
        debit: "Débito",
        debito: "Débito",
    };

    return labels[normalizedDirection] ?? direction ?? "—";
};

export function BankDetails({ info }) {
    const { bank_id: routeBankId } = useParams();
    const { popInAlert } = useAlert();
    const { appInfo } = useAppInfo();

    const [activeTab, setActiveTab] = useState("Movimientos");
    const [activeAccountIndex, setActiveAccountIndex] = useState(0);
    const [showAccountNumber, setShowAccountNumber] = useState(false);
    const [movementSearch, setMovementSearch] = useState("");
    const [accountSearch, setAccountSearch] = useState("");
    const [accountType, setAccountType] = useState("Todas las cuentas");
    const [accountOrder, setAccountOrder] = useState("A-Z");
    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");

    const [bankData, setBankData] = useState(info ?? null);
    const [accounts, setAccounts] = useState([]);
    const [movementRows, setMovementRows] = useState([]);
    const [loadingData, setLoadingData] = useState(true);
    const [loadingMovements, setLoadingMovements] = useState(false);
    const [dataError, setDataError] = useState("");
    const [movementError, setMovementError] = useState("");
    const [statementWarnings, setStatementWarnings] = useState([]);
    const movementRequest = useRef(0);

    const bankId = String(
        routeBankId ?? info?.bank_id ?? info?.id ?? ""
    );

    const loadBankData = useCallback(async () => {
        if (!appInfo?.company_id || !bankId) {
            setLoadingData(false);
            return;
        }

        setLoadingData(true);
        setDataError("");

        try {
            const [banksResult, accountsResult] = await Promise.all([
                postInfo("/treasury/banks/listBanks", {
                    company_id: appInfo.company_id,
                }),
                postInfo("/treasury/banks/listAccounts", {
                    company_id: appInfo.company_id,
                    bank_id: bankId,
                }),
            ]);

            const bankRows = toRows(banksResult);
            const selectedBank = bankRows.find(
                (bank) => String(bank.bank_id) === bankId
            );

            setBankData(selectedBank ?? info ?? null);

            const accountRows = toRows(accountsResult);

            const accountsWithBalances = await Promise.all(
                accountRows.map(async (account) => {
                    let balances = [];
                    let balanceAvailable = false;

                    try {
                        const balanceResult = await postInfo(
                            "/treasury/banks/getAccountStatement",
                            {
                                company_id: appInfo.company_id,
                                bank_account_id: account.bank_account_id,
                                summary_only: true,
                            }
                        );

                        balances = balanceResult.balances ?? [];
                        balanceAvailable = balanceResult.balance_available === true;
                    } catch {
                        balances = [];
                    }

                    const accountNumber = String(
                        account.account_number ?? ""
                    );
                    const currencyPolicy = account.currency_policy ?? {};
                    const allowedCurrencies = Array.isArray(
                        currencyPolicy.allowed_currencies
                    )
                        ? currencyPolicy.allowed_currencies
                        : [];
                    const primaryCurrency =
                        currencyPolicy.primary_currency ?? "";

                    const balanceLabel = getBalanceLabel(balances, balanceAvailable, primaryCurrency);

                    return {
                        ...account,
                        id: String(account.bank_account_id),
                        bank_account_id: String(account.bank_account_id),
                        name: accountNumber
                            ? `Cuenta ••••${accountNumber.slice(-4)}`
                            : "Cuenta bancaria",
                        type: allowedCurrencies.join(", ") || "Sin moneda",
                        number: accountNumber
                            ? `••••${accountNumber.slice(-4)}`
                            : "—",
                        fullNumber: accountNumber,
                        description: primaryCurrency
                            ? `Moneda principal: ${primaryCurrency}`
                            : "Cuenta bancaria",
                        balances,
                        balanceAvailable,
                        balance: balanceLabel,
                        primaryCurrency,
                    };
                })
            );

            setAccounts(accountsWithBalances);
            setActiveAccountIndex((index) =>
                accountsWithBalances.length > index ? index : 0
            );
        } catch (error) {
            setDataError(
                error?.error?.message ??
                    error?.message ??
                    "No fue posible cargar los datos del banco."
            );
        } finally {
            setLoadingData(false);
        }
    }, [appInfo?.company_id, bankId, info]);

    useEffect(() => {
        loadBankData();
    }, [loadBankData]);

    const safeAccountIndex =
        activeAccountIndex < accounts.length ? activeAccountIndex : 0;
    const activeAccount = accounts[safeAccountIndex];

    const loadMovements = useCallback(async () => {
        const request = ++movementRequest.current;
        if (!appInfo?.company_id || !activeAccount?.bank_account_id) {
            setMovementRows([]);
            setStatementWarnings([]);
            setLoadingMovements(false);
            return;
        }

        setLoadingMovements(true);
        setMovementRows([]);
        setMovementError("");
        setStatementWarnings([]);

        try {
            const result = await postInfo(
                "/treasury/banks/getAccountStatement",
                {
                    company_id: appInfo.company_id,
                    bank_account_id: activeAccount.bank_account_id,
                    ...(startDate ? { start_date: startDate } : {}),
                    ...(endDate ? { end_date: endDate } : {}),
                }
            );

            if (request !== movementRequest.current) return;
            const rows = (result.movements ?? []).map((movement) => ({
                id: movement.id,
                date: movement.business_date ?? "—",
                reference: movement.reference ?? "—",
                description: movement.description ?? "Movimiento contable",
                source: movement.source,
                type: getDirectionLabel(movement.direction),
                value: movement.amount == null
                    ? "—"
                    : movement.currency
                      ? formatCurrency(movement.amount, movement.currency)
                      : `${movement.amount} (sin moneda)`,
                balance: movement.balance == null
                    ? "—"
                    : formatCurrency(movement.balance, movement.currency),
            }));

            setMovementRows(rows);
            setStatementWarnings(result.warnings ?? []);
            setAccounts((current) => current.map((account) =>
                account.bank_account_id === activeAccount.bank_account_id
                    ? {
                          ...account,
                          balances: result.balances ?? [],
                          balanceAvailable: result.balance_available === true,
                          balance: getBalanceLabel(
                              result.balances ?? [],
                              result.balance_available === true,
                              account.primaryCurrency
                          ),
                      }
                    : account
            ));
        } catch (error) {
            if (request !== movementRequest.current) return;
            setMovementRows([]);
            setAccounts((current) => current.map((account) =>
                account.bank_account_id === activeAccount.bank_account_id
                    ? { ...account, balances: [], balanceAvailable: false, balance: "Saldo no disponible" }
                    : account
            ));
            setMovementError(
                error?.error?.message ??
                    error?.message ??
                    "No fue posible cargar los movimientos."
            );
        } finally {
            if (request === movementRequest.current) setLoadingMovements(false);
        }
    }, [
        appInfo?.company_id,
        activeAccount?.bank_account_id,
        startDate,
        endDate,
    ]);

    useEffect(() => {
        loadMovements();
        return () => { movementRequest.current += 1; };
    }, [loadMovements]);

    const visibleMovements = useMemo(
        () => movementRows,
        [movementRows]
    );

    const visibleAccounts = useMemo(() => {
        const normalizedSearch = accountSearch
            .trim()
            .toLocaleLowerCase("es");

        return accounts
            .filter((account) => {
                const matchesSearch = [
                    bankData?.alias,
                    account.name,
                    account.type,
                    account.number,
                    account.description,
                ]
                    .filter(Boolean)
                    .join(" ")
                    .toLocaleLowerCase("es")
                    .includes(normalizedSearch);

                const matchesType =
                    accountType === "Todas las cuentas" ||
                    (accountType === "Activas" &&
                        account.status === "active") ||
                    (accountType === "Inactivas" &&
                        account.status === "inactive");

                return matchesSearch && matchesType;
            })
            .sort((first, second) => {
                const comparison = first.name.localeCompare(
                    second.name,
                    "es",
                    { numeric: true }
                );

                return accountOrder === "A-Z"
                    ? comparison
                    : comparison * -1;
            });
    }, [
        accounts,
        accountSearch,
        accountType,
        accountOrder,
        bankData?.alias,
    ]);

    const changeAccount = (direction) => {
        if (accounts.length < 2) return;

        setActiveAccountIndex((currentIndex) => {
            const nextIndex = currentIndex + direction;

            if (nextIndex < 0) return accounts.length - 1;
            if (nextIndex >= accounts.length) return 0;

            return nextIndex;
        });

        setShowAccountNumber(false);
    };

    const handleAccountDetails = (account) => {
        const accountIndex = accounts.findIndex(
            (item) => item.id === account.id
        );

        if (accountIndex >= 0) {
            setActiveAccountIndex(accountIndex);
            setShowAccountNumber(false);
            setActiveTab("Movimientos");
        }
    };

    const displayedBankName =
        bankData?.alias ?? info?.title ?? "Banco";

    const generalInformation = [
        { label: "Nombre del banco", value: displayedBankName },
        { label: "ID del banco", value: bankData?.bank_id ?? bankId },
        {
            label: "Institución bancaria",
            value: bankData?.institution_id ?? "—",
        },
        {
            label: "Estado",
            value:
                bankData?.status === "active"
                    ? "Activo"
                    : bankData?.status === "inactive"
                      ? "Inactivo"
                      : "—",
        },
        {
            label: "Cuentas bancarias",
            value: String(accounts.length),
        },
    ];

    return (
        <section className="bankDetails">
            <PathLocation />

            {dataError && (
                <p className="bankDetailsError" role="alert">
                    {dataError}
                </p>
            )}

            <header className="bankDetailsAccountHeader">
                <button
                    className="bankDetailsCarouselButton"
                    type="button"
                    aria-label="Cuenta anterior"
                    onClick={() => changeAccount(-1)}
                    disabled={accounts.length < 2}
                >
                    <i
                        className="fa-solid fa-chevron-left"
                        aria-hidden="true"
                    />
                </button>

                <div className="bankDetailsAccountSummary">
                    <span>
                        {loadingData
                            ? "Cargando cuentas..."
                            : activeAccount?.name ?? "Sin cuentas bancarias"}
                    </span>

                    <h1>
                        {activeAccount?.balanceAvailable === false
                            ? "Saldo no disponible"
                            : activeAccount?.balances?.length
                            ? activeAccount.balances
                                  .map((balance) =>
                                      formatCurrency(
                                          balance.balance,
                                          balance.currency
                                      )
                                  )
                                  .join(" · ")
                            : activeAccount?.primaryCurrency
                              ? formatCurrency(
                                    0,
                                    activeAccount.primaryCurrency
                                )
                              : "Sin saldo registrado"}
                    </h1>

                    {activeAccount && (
                        <p>
                            {showAccountNumber
                                ? activeAccount.fullNumber
                                : activeAccount.number}

                            <button
                                type="button"
                                className="bankDetailsShowNumber"
                                aria-label={
                                    showAccountNumber
                                        ? "Ocultar número de cuenta"
                                        : "Mostrar número de cuenta"
                                }
                                onClick={() =>
                                    setShowAccountNumber((visible) => !visible)
                                }
                            >
                                <i
                                    className={`fa-regular ${
                                        showAccountNumber
                                            ? "fa-eye-slash"
                                            : "fa-eye"
                                    }`}
                                    aria-hidden="true"
                                />
                            </button>
                        </p>
                    )}

                    <div className="bankDetailsCarouselIndicators">
                        {accounts.map((account, index) => (
                            <button
                                key={account.id}
                                type="button"
                                aria-label={`Ver cuenta ${index + 1}`}
                                aria-current={
                                    index === safeAccountIndex
                                }
                                onClick={() => {
                                    setActiveAccountIndex(index);
                                    setShowAccountNumber(false);
                                }}
                            />
                        ))}
                    </div>
                </div>

                <button
                    className="bankDetailsCarouselButton"
                    type="button"
                    aria-label="Cuenta siguiente"
                    onClick={() => changeAccount(1)}
                    disabled={accounts.length < 2}
                >
                    <i
                        className="fa-solid fa-chevron-right"
                        aria-hidden="true"
                    />
                </button>
            </header>

            <nav className="bankDetailsTabs" aria-label="Secciones del banco">
                {tabs.map((tab) => (
                    <button
                        key={tab}
                        type="button"
                        className={activeTab === tab ? "active" : ""}
                        aria-current={
                            activeTab === tab ? "page" : undefined
                        }
                        onClick={() => setActiveTab(tab)}
                    >
                        {tab}
                    </button>
                ))}
            </nav>

            {activeTab === "Movimientos" && (
                <section className="bankDetailsSection">
                    <div className="bankDetailsToolbar">
                        <SearchBar
                            placeholder="Buscar movimiento"
                            value={movementSearch}
                            action={setMovementSearch}
                        />

                        <div className="bankDetailsDateFilters">
                            <FormInput
                                type="date"
                                ariaLabel="Fecha inicial"
                                value={startDate}
                                hideLabel
                                required={false}
                                action={setStartDate}
                            />
                            <span>–</span>
                            <FormInput
                                type="date"
                                ariaLabel="Fecha final"
                                value={endDate}
                                hideLabel
                                required={false}
                                action={setEndDate}
                            />
                        </div>

                        <div className="bankDetailsToolbarActions">
                            <ButtonDownload
                                info={visibleMovements}
                                columns={downloadColumns}
                                title={`Movimientos_${displayedBankName}`}
                                text="Descargar movimientos"
                            />

                            <div className="bankDetailsNewButtonContainer">
                                <FormButton
                                    className="bankDetailsNewButton"
                                    type="button"
                                    text="Nuevo"
                                    onClick={() =>
                                        popInAlert(
                                            <FormMovement
                                                forUpdate={false}
                                                info={{ bank_id: bankId }}
                                                reloadFun={async () => {
                                                    await loadBankData();
                                                    await loadMovements();
                                                }}
                                            />
                                        )
                                    }
                                >
                                    <i
                                        className="fa-solid fa-plus"
                                        aria-hidden="true"
                                    />
                                </FormButton>
                            </div>
                        </div>
                    </div>

                    {movementError && (
                        <p className="bankDetailsNotice" role="alert">
                            {movementError}
                        </p>
                    )}
                    {statementWarnings.map((warning) => (
                        <p className="bankDetailsNotice" role="status" key={warning}>
                            {warning}
                        </p>
                    ))}

                    <UniversalTable
                        columns={movementColumns}
                        results={visibleMovements}
                        loading={loadingData || loadingMovements}
                        searchValue={movementSearch}
                        getRowKey={(row) => row.id}
                        emptyMessage="No hay movimientos que coincidan con la búsqueda"
                    />
                </section>
            )}

            {activeTab === "Información general" && (
                <section className="bankDetailsSection bankDetailsGeneral">
                    {generalInformation.map((field) => (
                        <div className="bankDetailsField" key={field.label}>
                            <span>{field.label}</span>
                            <FormInput
                                ariaLabel={field.label}
                                type="text"
                                value={field.value}
                                hideLabel
                                readOnly
                                required={false}
                            />
                        </div>
                    ))}
                </section>
            )}

            {activeTab === "Cuentas Bancarias" && (
                <section className="bankDetailsSection">
                    <div className="bankDetailsAccountsToolbar">
                        <SearchBar
                            placeholder="Buscar cuenta bancaria"
                            value={accountSearch}
                            action={setAccountSearch}
                        />

                        <SelectOptions
                            title="Estado"
                            options={[
                                "Todas las cuentas",
                                "Activas",
                                "Inactivas",
                            ]}
                            defaultValue={{ value: accountType }}
                            action={setAccountType}
                        />

                        <SelectOptions
                            title="Orden"
                            options={["A-Z", "Z-A"]}
                            defaultValue={{ value: accountOrder }}
                            action={setAccountOrder}
                        />

                        <ButtonDownload
                            info={visibleAccounts}
                            columns={accountDownloadColumns}
                            title={`Cuentas_bancarias_${displayedBankName}`}
                            text="Descargar cuentas"
                        />

                        <FormButton
                            type="button"
                            text="Crear nueva +"
                            onClick={() =>
                                popInAlert(
                                    <FormNewBankAccount
                                        info={{ bank_id: bankId }}
                                        reloadFun={loadBankData}
                                    />
                                )
                            }
                        />
                    </div>

                    <div className="bankDetailsAccounts">
                        {loadingData ? (
                            <p>Cargando cuentas bancarias...</p>
                        ) : visibleAccounts.length > 0 ? (
                            visibleAccounts.map((account) => (
                                <BankAccountCard
                                    key={account.id}
                                    account={account}
                                    bankName={displayedBankName}
                                    onDetails={() =>
                                        handleAccountDetails(account)
                                    }
                                />
                            ))
                        ) : (
                            <p className="bankDetailsNoAccounts">
                                No se encontraron cuentas bancarias.
                            </p>
                        )}
                    </div>
                </section>
            )}

            {![
                "Movimientos",
                "Información general",
                "Cuentas Bancarias",
            ].includes(activeTab) && (
                <section className="bankDetailsSection bankDetailsEmpty">
                    <NoAccess
                        goOut={false}
                        img="https://cdnmain.sga360.co/static/Gemini_Generated_Image_fx4nzmfx4nzmfx4n-2_fizk0g.webp"
                        title="Sección en desarrollo"
                        message="Sección en desarrollo, estará disponible pronto."
                    />
                </section>
            )}
        </section>
    );
}

export function BankAccountCard({ account, bankName, onDetails }) {
    const [isFavorite, setIsFavorite] = useState(false);
    const [showBalance, setShowBalance] = useState(true);

    const balanceText = account.balanceAvailable === false
        ? "Saldo no disponible"
        : account.balances?.length
        ? account.balances
              .map((balance) =>
                  formatCurrency(balance.balance, balance.currency)
              )
              .join(" · ")
        : account.primaryCurrency
          ? formatCurrency(0, account.primaryCurrency)
          : "Sin movimientos";

    return (
        <article className="bankAccountCard">
            <div className="bankAccountCardHeading">
                <h3>{bankName ?? "Banco"}</h3>
                <span>{account.number}</span>
            </div>

            <p className="bankAccountCardDescription">
                {account.description ?? account.name}
            </p>

            <div className="bankAccountCardBalance">
                <strong>
                    {showBalance ? balanceText : "••••••••"}
                </strong>

                <button
                    type="button"
                    aria-label={
                        showBalance ? "Ocultar saldo" : "Mostrar saldo"
                    }
                    title={
                        showBalance ? "Ocultar saldo" : "Mostrar saldo"
                    }
                    onClick={() =>
                        setShowBalance((visible) => !visible)
                    }
                >
                    <i
                        className={`fa-regular ${
                            showBalance ? "fa-eye" : "fa-eye-slash"
                        }`}
                        aria-hidden="true"
                    />
                </button>
            </div>

            <div className="bankAccountCardActions">
                <button
                    className={`bankAccountFavorite ${
                        isFavorite ? "favorite" : ""
                    }`}
                    type="button"
                    aria-label={
                        isFavorite
                            ? "Quitar de favoritos"
                            : "Agregar a favoritos"
                    }
                    title={
                        isFavorite
                            ? "Quitar de favoritos"
                            : "Agregar a favoritos"
                    }
                    onClick={() =>
                        setIsFavorite((favorite) => !favorite)
                    }
                >
                    <i
                        className={`fa-${
                            isFavorite ? "solid" : "regular"
                        } fa-heart`}
                        aria-hidden="true"
                    />
                </button>

                <button
                    className="bankAccountDetails"
                    type="button"
                    onClick={onDetails}
                >
                    Ver detalles
                </button>

                <div className="bankAccountOptions">
                    <MoreOptions
                        options={accountOptions}
                        children={<i className="fa-solid fa-gear" />}
                    />
                </div>
            </div>
        </article>
    );
};