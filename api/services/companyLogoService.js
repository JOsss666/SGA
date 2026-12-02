// Logo de la compañía como PNG embebible en un PDF. El navegador no puede leer los
// bytes del CDN (no envía CORS), así que la descarga se hace en el servidor.
import { fail, id } from './inputValidators.js';

const MAX_BYTES = 5 * 1024 * 1024;

// La URL sale de la base; aun así solo se descarga desde los almacenamientos de SGA.
const isAllowedUrl = value => {
    try {
        const url = new URL(value);
        return url.protocol === 'https:'
            && (url.hostname.endsWith('.sga360.co') || url.hostname === 'res.cloudinary.com');
    } catch {
        return false;
    }
};

/** Devuelve { dataUrl, width, height } o null si la compañía no tiene un logo utilizable. */
export async function getCompanyLogo({ useDataBase, sharp, fetchImpl = fetch }, { company_id }) {
    const company = await useDataBase(
        'SELECT img FROM "Ecosystem".companies WHERE company_id = $1',
        [id(company_id, 'company_id')], 3
    );
    if (!isAllowedUrl(company?.img)) return null;

    const response = await fetchImpl(company.img, { redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!response.ok) fail('No fue posible descargar el logo de la compañía.', 502);
    const source = Buffer.from(await response.arrayBuffer());
    if (source.length > MAX_BYTES) return null;

    const { data, info } = await sharp(source)
        .resize({ width: 600, height: 600, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer({ resolveWithObject: true });
    return { dataUrl: `data:image/png;base64,${data.toString('base64')}`, width: info.width, height: info.height };
}
