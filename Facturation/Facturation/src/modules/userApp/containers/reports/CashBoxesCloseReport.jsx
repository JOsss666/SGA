import { useEffect, useMemo, useState } from "react";
import { useAppInfo } from "../../../../context/context";
import { postInfo, parseSettlementReportByPeriodToXlsx } from "../../../../utils/functions";
import { BoldTitle } from "../../components/BoldTitle";
import { ButtonMenu } from "../../components/ButtonMenu";
import { DescriptionSpan } from "../../components/DescriptionSpan";
import { FormInput } from "../../components/FormInput";
import { PathLocation } from "../../components/PathLocation";
import { SearchBar } from "../../components/SearchBar";
import "./ReportDocuments.css";
import { ButtonDownload } from "../../components/ButtonDownload";
import { AiButton } from "../../components/ChatAiComponents/AiButton";
import { TableCashBoxClose } from "../TableCashBoxClose";

const columnsOp = [
    "Responsable",
    "Caja",
    "Saldo inicial",
    "Saldo actual",
    "Saldo final",
    "Fecha de inicio",
    "Fecha de cierre",
    "Estado"
];

// Constante: si el arreglo cambia en cada render, la tabla entra en un bucle de actualizaciones.
const singleBoxColumns = columnsOp.filter((column) => column !== 'Caja');

// Con cashBoxId el informe queda limitado a esa caja y se muestra dentro de su detalle.
export function CashBoxesCloseReport({ cashBoxId, cashBoxName } = {}) {
    const embedded = cashBoxId != undefined;

    // Prev Info
    const [info, setInfo] = useState([]);
    const [visibleRows, setVisibleRows] = useState([]);
    const [loadError, setLoadError] = useState('');
    const { appInfo } = useAppInfo();
    const [searchValue,setSearchValue] = useState("");

    // Actions Page
    const [loading, setLoading] = useState(true);


    // Filters
    const [startDate,setStartDate] = useState();
    const [endDate,setEndDate] = useState();
    const [cashStore_id] = useState();

    // Settings Report
    useEffect(() => {
        let active = true;
        const getDocuments = async () => {
            setLoading(true);
            setLoadError('');
            try {
                const res = await postInfo('/facturation/getRegisterShift', {
                    columns: columnsOp,
                    company_id: appInfo.company_id,
                    cashBox_id: cashBoxId
                });
                if (!res?.[0] || !Array.isArray(res[1])) throw new Error('Invalid shift response');
                if (active) setInfo(res[1].map((shift) => ({
                    ...shift,
                    // Se muestran en hora de la compañía; un turno abierto no tiene cierre.
                    opening_time: shift.opening_time_local,
                    closing_time: shift.closing_time_local
                })));
            } catch {
                if (active) {
                    setInfo([]);
                    setLoadError('No se pudieron cargar los cierres de caja. Vuelve a abrir el informe para intentarlo de nuevo.');
                }
            } finally {
                if (active) setLoading(false);
            }
        };
        getDocuments();
        return () => { active = false; };
    }, [appInfo.company_id, cashBoxId]);

    const columns = embedded ? singleBoxColumns : columnsOp;
    const rows = useMemo(() => (embedded
        ? info.filter((shift) => (!startDate || shift.business_date >= startDate)
            && (!endDate || shift.business_date <= endDate))
        : info), [embedded, info, startDate, endDate]);
    const fileName = embedded ? `Informe_Cierres_${cashBoxName}` : 'Informe_Cierres_Caja';

    const columnMap = {
        "Responsable": "responsable",
        "Caja": "cashBox_name",
        "Saldo inicial": "initialBalance",
        "Saldo actual": "actual_balance",
        "Saldo final": "expectedBalance",
        "Fecha de inicio": "opening_time",
        "Fecha de cierre": "closing_time",
        "Estado": "status"
    };

    const setInfoForReportDownload = () => {
        return visibleRows.map(element => {
            let row = {};

            columns.forEach(col => {
                const key = columnMap[col];

                // ✔ trae el dato tal cual
                // ✔ si no existe → vacío
                row[col] = (key && element[key] !== undefined)
                    ? element[key]
                    : "";
            });

            return row;
        });
    };

    // Descarga el informe consolidado (liquidaciones de caja por periodo).
    const downloadConsolidado = async () => {
        let res = await postInfo('/facturation/getSettlementReportByPeriod', {
            company_id: appInfo.company_id,
            start_date: startDate || undefined,
            end_date: endDate || undefined,
            store_id: cashStore_id || undefined,
            cash_box_id: cashBoxId
        });
        if (!res[0]) {
            throw new Error('No se pudo obtener el informe consolidado.');
        }
        await parseSettlementReportByPeriodToXlsx(res[1], {
            title: embedded
                ? `Informe_Consolidado_${cashBoxName}`
                : `Informe_Consolidado_Cierres_Caja_${appInfo.legal_name}`,
            period: startDate && endDate ? `${startDate} a ${endDate}` : '',
            companyName: appInfo.legal_name
        });
    };

    return (
        <div className="ReportDocument">
        {!embedded && <PathLocation />}
        {!embedded && <div className="headReport">
            <BoldTitle text={`Informe Cierres de caja`} />
            <DescriptionSpan text={`Informe de los cierres de caja.`} />
        </div>}
        <div className="settingsReport">
            <SearchBar placeholder={"Buscar"} action={setSearchValue}/>
            <div className="rangeInput">
            <FormInput type={"date"} title={"Fecha Inicial"} action={setStartDate} />
            <span>-</span>
            <FormInput type={"date"} title={"Fecha Final"} action={setEndDate} />
            </div>
            <ButtonMenu title={"Mas Ajustes"} children={<i className="fa-solid fa-sliders" />} noRotate={true} />
            <ButtonMenu title={"Agregar a favoritos"} children={<i className="fa-regular fa-star" />} noRotate={true} />
            <AiButton attached={visibleRows} sugerence={[
                {text:'¿Que representa este informe?',context:`Procesos - Informe `},
                {text:'Realiza un analisis de este informe',context:`Procesos - Informe - `},
                {text:'¿Que acciones me recomiendas basado en este informe?',context:`Procesos - Informe - `}
            ]}/>
            <div className="downloadContainer">
                <ButtonDownload
                    info={setInfoForReportDownload()}
                    title={fileName}
                    text={'Consolidado'}
                    onDownload={downloadConsolidado}
                />
                <ButtonDownload
                    info={setInfoForReportDownload()}
                    title={fileName}
                />
            </div>
        </div>
        {loadError && <p role="alert">{loadError}</p>}
        <div className="SpaceReport" id="SpaceReport">
            <TableCashBoxClose
                info={rows}
                columns={columns}
                searchValue={searchValue}
                loading={loading}
                onResultsChange={setVisibleRows}
            />
        </div>
        </div>
    );
}
