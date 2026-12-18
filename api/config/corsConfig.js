import 'dotenv/config';

const productionOrigins = [
    'https://facturation.sga360.co',
    'https://www.inventory.sga360.co',
    'https://inventory.sga360.co',
    'https://www.management.sga360.co',
    'https://management.sga360.co',
    'https://www.process.sga360.co',
    'https://process.sga360.co',
    'https://treasury.sga360.co',
    // External connections
    'https://suppliers.sga360.co',
    'https://clients.sga360.co',
    // Despliegues en Render
    'https://sga-1-wv7x.onrender.com',
    'https://clients-portal-bulx.onrender.com',
    'https://suppliers-portal.onrender.com'
];

// Solo para desarrollo local: se declaran en el .env de la máquina del
// desarrollador (nunca en producción) y solo se aceptan orígenes localhost.
const localDevOrigins = (process.env.CORS_DEV_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => /^http:\/\/localhost:\d+$/.test(origin));

export const allowedOrigins = Object.freeze([...productionOrigins, ...localDevOrigins]);

export default allowedOrigins;
