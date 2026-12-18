/**
 * Respaldo de medios: algunos operadores (p. ej. Claro) no logran conectarse al
 * CDN, pero sí al API. Cuando el CDN no responde, este service worker pide las
 * imágenes y videos al API (/media). Con el CDN accesible no cambia nada.
 *
 * Archivo idéntico en todos los frontends (lo verifica api/test/middleware).
 */
const CDN = 'https://cdnmain.sga360.co';
const API = self.location.hostname === 'localhost' ? 'http://localhost:3000' : 'https://api.sga360.co';
// Solo para pruebas en local: simula un operador que no llega al CDN.
const FORCE = self.location.hostname === 'localhost' && new URL(self.location.href).searchParams.has('force');
const PROBE_TIMEOUT_MS = 4000;
// El operador cambia al pasar de WiFi a datos: el resultado caduca pronto.
const PROBE_TTL_MS = 60000;

let blocked = FORCE;
let checkedAt = 0;
let inFlight = null;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function probe() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    try {
        await fetch(`${CDN}/cdn-cgi/trace`, { mode: 'no-cors', cache: 'no-store', signal: controller.signal });
        blocked = FORCE;
    } catch {
        blocked = true;
    } finally {
        clearTimeout(timeout);
        checkedAt = Date.now();
    }
}

function refresh() {
    inFlight ??= probe().finally(() => { inFlight = null; });
    return inFlight;
}

async function viaApi(request) {
    const headers = new Headers();
    const range = request.headers.get('range');
    if (range) headers.set('range', range);
    try {
        const response = await fetch(`${API}/media${new URL(request.url).pathname}`, {
            mode: 'cors', credentials: 'omit', headers, signal: request.signal,
        });
        return response.ok ? response : null;
    } catch {
        return null;
    }
}

async function deliver(request) {
    // Solo la primera vez se espera la comprobación; luego va en segundo plano.
    if (!checkedAt) await refresh();
    else if (Date.now() - checkedAt > PROBE_TTL_MS) refresh();

    if (blocked) return (await viaApi(request)) ?? fetch(request);
    try {
        return await fetch(request);
    } catch (error) {
        if (request.signal.aborted) throw error;
        await refresh();
        const fallback = blocked ? await viaApi(request) : null;
        if (fallback) return fallback;
        throw error;
    }
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET' || !request.url.startsWith(`${CDN}/`)) return;
    event.respondWith(deliver(request));
});
