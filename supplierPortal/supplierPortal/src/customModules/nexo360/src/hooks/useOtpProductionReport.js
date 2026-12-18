import { useEffect, useRef, useState } from 'react';
import { getOtpProductionReport, getSupplierOtpProductionReport } from '../services/nexoProcessApi';
import { normalizeOtpResponse } from '../data/otpReport.mjs';
import { useRealtime } from '../../../../utils/useRealTime';

export function useOtpProductionReport(companyId, { minDate, maxDate }, showClient = true, showParentStage = false, supplierAccess) {
    const { companyKey, accessKey, apiBaseUrl } = supplierAccess ?? {};
    const isSupplier = Boolean(supplierAccess);
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [version, setVersion] = useState(0);
    const retry = () => setVersion(current => current + 1);
    // Identifica los filtros ya cargados: un aviso en vivo refresca sin vaciar la tabla.
    const loadedKey = useRef(null);
    useRealtime(companyId, payload => {
        if (['process_instance', 'documents', 'ordersDelegation', 'docs_instances', 'documents_group'].includes(payload?.table)) {
            setVersion(current => current + 1);
        }
    });
    useEffect(() => {
        const controller = new AbortController();
        const requestKey = JSON.stringify([companyId, minDate, maxDate, showClient, showParentStage, companyKey, accessKey, apiBaseUrl]);
        const silent = loadedKey.current === requestKey;
        if (!silent) {
            loadedKey.current = null;
            setRows([]);
            setError('');
        }
        if (!companyId || (isSupplier && (!companyKey || !accessKey || !apiBaseUrl))) { setLoading(false); return () => controller.abort(); }
        if (!silent) setLoading(true);
        const request = isSupplier
            ? getSupplierOtpProductionReport({ companyKey, accessKey, apiBaseUrl }, { minDate, maxDate }, controller.signal)
            : getOtpProductionReport(companyId, { minDate, maxDate, showClient, showParentStage }, controller.signal);
        request
            .then(response => {
                if (controller.signal.aborted) return;
                setRows(normalizeOtpResponse(response));
                loadedKey.current = requestKey;
            })
            .catch(() => { if (!controller.signal.aborted && !silent) setError('No fue posible cargar el informe de OTP. Intenta nuevamente.'); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [companyId, minDate, maxDate, showClient, showParentStage, version, isSupplier, companyKey, accessKey, apiBaseUrl]);
    return { rows, loading, error, retry };
}
