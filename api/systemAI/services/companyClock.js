import { getCompanyTimeZone } from '../../services/businessTimeZoneService.js';

export const formatBusinessDate = (instant, timeZone) => new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
}).format(instant);

/** Fecha comercial de hoy según la zona de la compañía; null si no se puede saber. */
export const getCompanyClock = async (companyId, instant = new Date()) => {
    try {
        const timeZone = await getCompanyTimeZone(companyId);
        return { timeZone, today: formatBusinessDate(instant, timeZone) };
    } catch (error) {
        console.warn('No fue posible obtener la fecha comercial para la IA:', error.message);
        return null;
    }
};
