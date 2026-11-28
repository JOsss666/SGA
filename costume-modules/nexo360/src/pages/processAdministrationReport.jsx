import { WarningForm } from '../../../../Facturation/Facturation/src/modules/userApp/components/WarningForm';
import { FormButton } from '../../../../Facturation/Facturation/src/modules/userApp/components/FormButton';
import { TagIndicator } from '../../../../Facturation/Facturation/src/modules/userApp/components/TagIndicator';
import { UniversalRow } from '../../../../Treasury/SGA - Treasuty/src/modules/userApp/components/universalRow';
import { UniversalTable } from '../../../../Treasury/SGA - Treasuty/src/modules/userApp/containers/universalTable';
import { FormNewThirdPartyDelegation } from '../../../../Facturation/Facturation/src/modules/userApp/containers/forms/FormNewThirdPartyDelegation';
import { CheckSquare } from '../../../../Facturation/Facturation/src/modules/userApp/components/CheckSquare';
import { DocumentPreview } from '../../../../Facturation/Facturation/src/modules/userApp/containers/Alerts/DocumentPreview';
import { ButtonDownload } from '../../../../Facturation/Facturation/src/modules/userApp/components/ButtonDownload';
import { ActionsPannel } from '../../../../Facturation/Facturation/src/modules/userApp/components/actionsPannel';
import { FormNewInvoice } from '../../../../Facturation/Facturation/src/modules/userApp/containers/forms/FormNewInvoice';
import { FormNewPurchaseOrder } from '../../../../Facturation/Facturation/src/modules/userApp/containers/forms/FormNewPurchaseOrder';
import { FormNewFacturationOrder } from '../../../../Facturation/Facturation/src/modules/userApp/components/FormNewFacturationOrder';
import { useMemo, useState } from "react";
import { ProcessAdministrationTable } from "../containers/processAdministrationTable";
import { useProcessAdministrationReport } from "../hooks/useProcessAdministrationReport";
import "./processAdministrationReport.css";
import { PathLocation } from "../../../../Facturation/Facturation/src/modules/userApp/components/PathLocation";
import { BoldTitle } from "../../../../Facturation/Facturation/src/modules/userApp/components/BoldTitle";
import { SearchBar } from "../../../../Facturation/Facturation/src/modules/userApp/components/SearchBar";
import { RangeDate } from "../../../../Treasury/SGA - Treasuty/src/modules/userApp/components/RangeDate";
import { ProcessStatusAlert } from "../../../../Facturation/Facturation/src/modules/userApp/containers/Alerts/ProcessStatusAlert";
import { DescriptionSpan } from '../../../zjSAS.S/src/components/DescriptionSpan';

const exportColumns = ["reference", "clientName", "storeName", "storeCode", "city", "processName", "processInstanceName", "processStage", "deliveryAt", "deliveryAddress", "createdAt", "status", "paramDocReference", "orderTotal"];

// El rango de fechas del informe se evalúa sobre la fecha de creación de la orden.
const withinCreatedRange = (createdAt, { minDate, maxDate }) => {
    if (!minDate && !maxDate) return true;
    if (!createdAt) return false;
    const day = String(createdAt).slice(0, 10); // yyyy-MM-dd
    if (minDate && day < minDate) return false;
    if (maxDate && day > maxDate) return false;
    return true;
};

export function ProcessAdministrationReport({ appInfo, useAlert }) {
    const { popInAlert } = useAlert();
    const report = useProcessAdministrationReport(appInfo?.company_id);
    const [selectedOrderIds, setSelectedOrderIds] = useState([]);
    const [filteredRows, setFilteredRows] = useState([]);
    const [selectionNotice, setSelectionNotice] = useState("");
    const [dateRange, setDateRange] = useState({ minDate: "", maxDate: "" });
    const visibleTotal = filteredRows.reduce((sum, order) => sum + (Number(order.orderTotal) || 0), 0);
    const visibleOrders = useMemo(
        () => report.filteredOrders.filter((order) => withinCreatedRange(order.createdAt, dateRange)),
        [report.filteredOrders, dateRange]
    );
    const openProcess = (instanceId) => { if (instanceId) popInAlert(<ProcessStatusAlert instance_id={instanceId} />); };
    const openClientOrder = (order) => popInAlert(<DocumentPreview data={{
        ...order,
        doc_id: order.doc_id || order.documentId || order.id,
        doc_type: "Client Order",
        ownSerial: order.ownSerial || order.id,
        created_at: order.createdAt
    }} />);
    const toggleOrder = (order) => setSelectedOrderIds((current) => (
        current.includes(order.id) ? current.filter((id) => id !== order.id) : [...current, order.id]
    ));
    const toggleFilteredOrders = (filteredOrders, shouldSelect) => {
        const filteredIds = new Set(filteredOrders.map(({ id }) => String(id)));
        setSelectedOrderIds((current) => {
            if (!shouldSelect) return current.filter((id) => !filteredIds.has(String(id)));
            const selectedById = new Map(current.map((id) => [String(id), id]));
            filteredOrders.forEach(({ id }) => selectedById.set(String(id), id));
            return [...selectedById.values()];
        });
    };
    const openBulkAssignment = () => {
        if (report.isDemo) {
            setSelectionNotice("No es posible delegar órdenes demostrativas. El servidor local aún debe publicar el informe NEXO 360 con IDs reales de Client Order.");
            return;
        }
        const selectedOrders = report.orders.filter(({ id }) => selectedOrderIds.includes(id));
        popInAlert(<FormNewThirdPartyDelegation
            clientOrders={selectedOrders.map((order) => order.doc_id || order.documentId || order.id)}
            reloadFun={() => setSelectedOrderIds([])}
        />);
    };

    const openInvoice = () => {
        if (report.isDemo) {
            setSelectionNotice("No es posible facturar órdenes demostrativas. El servidor local aún debe publicar el informe NEXO 360 con IDs reales de Client Order.");
            return;
        }
        const selectedOrders = report.orders.filter(({ id }) => selectedOrderIds.includes(id));
        popInAlert(<FormNewInvoice
            clientOrders={selectedOrders.map((order) => order.doc_id || order.documentId || order.id)}
        />);
    };

    // La compra es a un proveedor: las órdenes pueden ser de cualquier cliente (sin bloqueo por tercero).
    const openPurchaseOrder = () => {
        if (report.isDemo) {
            setSelectionNotice("No es posible generar órdenes de compra con órdenes demostrativas. El servidor local aún debe publicar el informe NEXO 360 con IDs reales de Client Order.");
            return;
        }
        const selectedOrders = report.orders.filter(({ id }) => selectedOrderIds.includes(id));
        popInAlert(<FormNewPurchaseOrder
            clientOrders={selectedOrders.map((order) => order.doc_id || order.documentId || order.id)}
        />);
    };

    const openFacturationOrder = () => {
        if (report.isDemo) {
            setSelectionNotice("No es posible generar órdenes de facturación con órdenes demostrativas. El servidor local aún debe publicar el informe NEXO 360 con IDs reales de Client Order.");
            return;
        }
        const selectedOrders = report.orders.filter(({ id }) => selectedOrderIds.includes(id));
        popInAlert(<FormNewFacturationOrder
            clientOrders={selectedOrders.map((order) => order.doc_id || order.documentId || order.id)}
        />);
    };

    // Panel de acciones sobre las órdenes seleccionadas. Las acciones sin `action` quedan
    // visibles pero deshabilitadas hasta que se conecten.
    const openActionsPannel = () => {
        // Las acciones de documentos (facturar, cobro, orden de facturación) se hacen por tercero.
        const selectedOrders = report.orders.filter(({ id }) => selectedOrderIds.includes(id));
        const clientKeys = new Set(selectedOrders.map((order) => `${order.thirdPartyId ?? order.clientName ?? ''}`));
        const multipleClients = clientKeys.size > 1;
        return popInAlert(
        <div className="actionsAlert">
            <BoldTitle text={'Acciones ordenes'}/>
            <DescriptionSpan text={`Se han seleccionado ${selectedOrderIds.length} ordenes.`}/>
            {multipleClients && (
                <WarningForm tittle={'Varios terceros seleccionados'} desc={`Tienes seleccionadas órdenes de ${clientKeys.size} terceros distintos. Las acciones de órdenes están bloqueadas: selecciona órdenes de un solo tercero.`}/>
            )}
            <ActionsPannel actions={[
                {
                    title: 'Ordenes',
                    actions: [
                        { icon: <i className="bi bi-receipt" />, name: 'Facturar', action: openInvoice, disabled: multipleClients },
                        { icon: <i className="bi bi-file-earmark-text" />, name: 'Generar orden de facturación', action: openFacturationOrder, disabled: multipleClients },
                        { icon: <i className="bi bi-cash-coin" />, name: 'Generar orden de compra', action: openPurchaseOrder }
                    ]
                },
                {
                    title: 'Procesos',
                    actions: [
                        { icon: <i className="bi bi-people" />, name: 'Asignar a proveedores', action: openBulkAssignment },
                        { icon: <i className="bi bi-arrow-up" />, name: 'Avanzar', disabled: true },
                        { icon: <i className="bi bi-x-circle" />, name: 'Cancelar', disabled: true }
                    ]
                }
            ]} />
        </div>
        );
    };

    return <main className="processAdministrationReport ReportDocument">
        <header className="processAdministrationReportHeader">
            <div>
                <PathLocation/>
                <BoldTitle text={'Administración de procesos 4K 360'}/>
            </div>
        </header>
        <div className="settingsReport">
            <SearchBar placeholder={'Buscar documento'} value={report.search} action={report.setSearch}/>
            <div className="sgaTreasury">
                <RangeDate label="Rango de creación" updateRange={setDateRange} align="left"/>
            </div>
            {!report.loading && <ButtonDownload info={filteredRows} columns={exportColumns} title="Informe administración procesos NEXO 360" text="Descargar informe" />}
        </div>
        {report.notice && <div className="processAdministrationReportNotice" role="status"><i className="fa-solid fa-circle-info" aria-hidden="true" />{report.notice}</div>}
        {selectionNotice && <div className="processAdministrationReportNotice" role="alert"><i className="fa-solid fa-circle-exclamation" aria-hidden="true" />{selectionNotice}</div>}
        <ProcessAdministrationTable UniversalTable={UniversalTable} UniversalRow={UniversalRow} TagIndicator={TagIndicator} SearchBar={SearchBar} CheckSquare={CheckSquare} FormButton={FormButton} loading={report.loading} loadingRows={report.loadingRows} search={report.search} setSearch={report.setSearch} orders={visibleOrders} onFilteredResultsChange={setFilteredRows} totalValue={visibleTotal} total={report.orders.length} selectedOrderIds={selectedOrderIds} onToggleOrder={toggleOrder} onToggleFilteredOrders={toggleFilteredOrders} onBulkAssign={openActionsPannel} onOpen={openClientOrder} onOpenProcess={openProcess} />
    </main>;
}
