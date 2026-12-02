import { useEffect, useMemo, useRef, useState } from "react";
import { processAdministrationDemo } from "../data/processAdministrationDemo";
import { getProcessAdministrationReport } from "../services/nexoProcessApi";
import { useRealtime } from "../../utils/useRealTime";

const normalizeResponse = (response) => {
    if (Array.isArray(response?.data)) return response.data;
    if (Array.isArray(response?.[1])) return response[1];
    return Array.isArray(response) ? response : [];
};

export function useProcessAdministrationReport(companyId) {
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadingRows, setLoadingRows] = useState([]);
    const [notice, setNotice] = useState("");
    const [isDemo, setIsDemo] = useState(false);
    const [quickFilter, setQuickFilter] = useState("all");
    const [search, setSearch] = useState("");
    const ordersRef = useRef(orders);
    const pendingRowsRef = useRef(new Map());
    const latestRequestByRowRef = useRef(new Map());
    const requestSequenceRef = useRef(0);
    ordersRef.current = orders;

    const changeLoadingRows = (rowIds, change) => {
        for (const rowId of rowIds) {
            const count = pendingRowsRef.current.get(rowId) ?? 0;
            const nextCount = change === 'start' ? count + 1 : Math.max(0, count - 1);
            if (nextCount === 0) pendingRowsRef.current.delete(rowId);
            else pendingRowsRef.current.set(rowId, nextCount);
        }
        setLoadingRows([...pendingRowsRef.current.keys()]);
    };

    const belongsToProcessInstance = (order, processInstanceId) => (
        String(order.parentInstanceId ?? '') === processInstanceId
        || String(order.instance_id ?? '') === processInstanceId
        || (order.subprocesses || []).some(({ instance_id: childId }) => String(childId ?? '') === processInstanceId)
    );

    useRealtime(companyId, async (payload) => {
        if (payload?.table !== "process_instance") return;
        const processInstanceId = Number(payload?.data?.id);
        if (!Number.isSafeInteger(processInstanceId) || processInstanceId <= 0) return;

        const matchingOrders = ordersRef.current.filter((order) => (
            belongsToProcessInstance(order, String(processInstanceId))
        ));
        const initiallyAffectedIds = matchingOrders.map(({ id }) => String(id));
        const initiallyAffectedIdSet = new Set(initiallyAffectedIds);
        let affectedIds = initiallyAffectedIds;
        const requestSequence = ++requestSequenceRef.current;
        for (const rowId of initiallyAffectedIds) latestRequestByRowRef.current.set(rowId, requestSequence);
        changeLoadingRows(initiallyAffectedIds, 'start');

        try {
            const response = await getProcessAdministrationReport(companyId, processInstanceId);
            const refreshedOrders = normalizeResponse(response);
            const newlyAffectedIds = refreshedOrders
                .map(({ id }) => String(id))
                .filter((id) => !initiallyAffectedIdSet.has(id));
            affectedIds = [...initiallyAffectedIds, ...newlyAffectedIds];
            for (const rowId of newlyAffectedIds) latestRequestByRowRef.current.set(rowId, requestSequence);
            changeLoadingRows(newlyAffectedIds, 'start');

            setOrders((currentOrders) => {
                const mergedOrders = new Map(currentOrders.map((order) => [String(order.id), order]));
                refreshedOrders.forEach((order) => {
                    if (latestRequestByRowRef.current.get(String(order.id)) === requestSequence) {
                        mergedOrders.set(String(order.id), order);
                    }
                });
                return [...mergedOrders.values()].sort((first, second) => (
                    new Date(second.createdAt ?? 0).getTime() - new Date(first.createdAt ?? 0).getTime()
                    || Number(second.id) - Number(first.id)
                ));
            });
        } catch (error) {
            console.error("No fue posible actualizar la orden afectada por el evento NEXO 360", error);
            setNotice("No fue posible actualizar una orden en tiempo real. El resto del informe sigue disponible.");
        } finally {
            changeLoadingRows(affectedIds, 'end');
        }
    });

    useEffect(() => {
        let active = true;
        (async () => {
            setLoading(true);
            try {
                const response = await getProcessAdministrationReport(companyId);
                if (active) {
                    setOrders(normalizeResponse(response));
                    setIsDemo(false);
                    setNotice("");
                }
            } catch (error) {
                console.error("No fue posible cargar el informe administrativo NEXO 360", error);
                if (active && import.meta.env.DEV) {
                    setOrders(processAdministrationDemo);
                    setNotice("Vista de desarrollo: el endpoint NEXO 360 aún no está disponible; se muestran datos demostrativos.");
                    setIsDemo(true);
                } else if (active) {
                    setNotice("No fue posible cargar el informe. Intenta nuevamente.");
                }
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => { active = false; };
    }, [companyId]);

    const totals = useMemo(() => ({
        total: orders.length,
        unassigned: orders.filter(({ status: value }) => value === "Por asignar").length,
        active: orders.filter(({ status: value }) => value === "En producción").length,
        approval: orders.filter(({ status: value }) => value === "Pendiente de aprobación").length,
        overdue: orders.filter(({ priority }) => priority === "Vencido").length
    }), [orders]);

    const filteredOrders = useMemo(() => orders.filter((order) => {
        const quickMatches = quickFilter === "all"
            || (quickFilter === "unassigned" && order.status === "Por asignar")
            || (quickFilter === "active" && order.status === "En producción")
            || (quickFilter === "approval" && order.status === "Pendiente de aprobación")
            || (quickFilter === "overdue" && order.priority === "Vencido");
        return quickMatches;
    }), [orders, quickFilter]);

    const selectQuickFilter = (value) => {
        setQuickFilter((current) => current === value && value !== "all" ? "all" : value);
    };
    return { orders, filteredOrders, loading, loadingRows, notice, isDemo, search, setSearch, quickFilter, selectQuickFilter, totals };
}
