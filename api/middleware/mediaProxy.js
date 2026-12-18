/**
 * Camino alterno para los medios: entrega a través del API lo que normalmente
 * sale del CDN (R2). Existe porque algunos operadores (p. ej. Claro) no logran
 * conectarse a las IP del CDN, pero sí a las del API.
 *
 * Cada archivo pasa en trozos (con contrapresión), nunca entero en memoria, y
 * hay un tope de entregas simultáneas: lo que sobra espera su turno.
 *
 * Variables de entorno:
 *   MEDIA_PROXY_MODE           off (por defecto) | auto
 *   MEDIA_PROXY_MAX_CONCURRENT tope de entregas simultáneas (64)
 *   R2_PUBLIC_BASE_URL         origen de los archivos
 */
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// Solo rutas de nuestro bucket. Se admiten caracteres codificados (hay nombres
// con espacios), pero no un punto, barra o "%" codificados, ni "..".
const MEDIA_PATH = /^\/[A-Za-z0-9_-](?:[A-Za-z0-9_.\/()~-]|%(?!2[5EF]|5C)[0-9A-F]{2})*$/i;
const REQUEST_HEADERS = ['accept', 'range', 'if-none-match', 'if-modified-since'];
const RESPONSE_HEADERS = [
    'content-type', 'content-length', 'content-range', 'accept-ranges',
    'cache-control', 'etag', 'last-modified', 'vary',
];
const PASSTHROUGH_STATUS = new Set([200, 206, 304, 404, 416]);

function createSlotQueue(max) {
    let active = 0;
    const waiting = [];
    const release = () => {
        const next = waiting.shift();
        if (next) next();
        else active -= 1;
    };
    return ({ timeoutMs, signal }) => new Promise((resolve, reject) => {
        const once = () => {
            let done = false;
            return () => { if (!done) { done = true; release(); } };
        };
        if (active < max) {
            active += 1;
            resolve(once());
            return;
        }
        const leave = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', cancel);
        };
        const grant = () => { leave(); resolve(once()); };
        const cancel = () => {
            leave();
            waiting.splice(waiting.indexOf(grant), 1);
            reject(new Error('Sin cupo para entregar el medio'));
        };
        const timer = setTimeout(cancel, timeoutMs);
        signal.addEventListener('abort', cancel);
        waiting.push(grant);
    });
}

export function mediaProxy({
    mode = process.env.MEDIA_PROXY_MODE,
    originUrl = process.env.R2_PUBLIC_BASE_URL,
    maxConcurrent = Number(process.env.MEDIA_PROXY_MAX_CONCURRENT) || 64,
    queueTimeoutMs = 15_000,
    originTimeoutMs = 15_000,
    idleTimeoutMs = 30_000,
} = {}) {
    const acquire = createSlotQueue(maxConcurrent);
    const origin = (originUrl ?? '').trim().replace(/\/+$/, '');
    const enabled = mode === 'auto' && Boolean(origin);

    return async (req, res) => {
        // El contenido ya es público en el CDN y no se envían cookies.
        res.set({
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
            'X-Content-Type-Options': 'nosniff',
        });
        const path = req.path;
        if (!enabled || !MEDIA_PATH.test(path) || path.includes('..')) {
            res.status(404).end();
            return;
        }
        if (req.method === 'OPTIONS') {
            res.status(204).set({
                'Access-Control-Allow-Methods': 'GET, HEAD',
                'Access-Control-Allow-Headers': 'Range',
                'Access-Control-Max-Age': '86400',
            }).end();
            return;
        }
        if (!['GET', 'HEAD'].includes(req.method)) {
            res.status(404).end();
            return;
        }

        const aborted = new AbortController();
        res.on('close', () => aborted.abort());

        let release;
        try {
            release = await acquire({ timeoutMs: queueTimeoutMs, signal: aborted.signal });
        } catch {
            if (!res.destroyed) res.status(503).set({ 'Retry-After': '2', 'Cache-Control': 'no-store' }).end();
            return;
        }

        const originTimer = setTimeout(() => aborted.abort(), originTimeoutMs);
        try {
            const headers = { 'accept-encoding': 'identity' };
            for (const name of REQUEST_HEADERS) {
                if (req.headers[name]) headers[name] = req.headers[name];
            }
            const upstream = await fetch(`${origin}${path}`, {
                method: req.method, headers, signal: aborted.signal,
            });
            clearTimeout(originTimer);

            if (!PASSTHROUGH_STATUS.has(upstream.status)) {
                await upstream.body?.cancel();
                res.status(502).set('Cache-Control', 'no-store').end();
                return;
            }

            res.status(upstream.status);
            for (const name of RESPONSE_HEADERS) {
                const value = upstream.headers.get(name);
                if (value) res.setHeader(name, value);
            }
            // Los archivos los suben usuarios: nada debe ejecutarse en el dominio
            // del API. El visor de PDF del navegador no funciona con sandbox.
            if (!/^application\/pdf\b/i.test(upstream.headers.get('content-type') ?? '')) {
                res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
            }
            if (!upstream.body) {
                res.end();
                return;
            }
            // Un cliente que deja de leer (p. ej. video en pausa) no retiene el cupo.
            res.setTimeout(idleTimeoutMs, () => res.destroy());
            await pipeline(Readable.fromWeb(upstream.body), res);
        } catch (error) {
            // Que el cliente corte a mitad de camino es normal.
            if (res.destroyed) return;
            console.warn(`[media] no se pudo entregar ${path}: ${error.message}`);
            if (res.headersSent) res.destroy();
            else res.status(502).set('Cache-Control', 'no-store').end();
        } finally {
            clearTimeout(originTimer);
            release();
        }
    };
}
