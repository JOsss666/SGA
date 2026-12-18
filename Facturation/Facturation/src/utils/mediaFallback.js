/**
 * Activa el respaldo de medios (ver public/media-sw.js) y cubre lo que un
 * service worker no puede interceptar: enlaces, pestañas nuevas e iframes que
 * apuntan al CDN.
 *
 * Archivo idéntico en todos los frontends (lo verifica api/test/middleware).
 */
const CDN = 'https://cdnmain.sga360.co/';
const PROBE_TIMEOUT_MS = 4000;
const PROBE_TTL_MS = 60000;

export function setupMediaFallback() {
    if (!('serviceWorker' in navigator)) return;

    const local = window.location.hostname === 'localhost';
    const api = local ? 'http://localhost:3000' : 'https://api.sga360.co';
    // Solo en local: localStorage.setItem('sga.forceMediaProxy', '1')
    const force = local && window.localStorage.getItem('sga.forceMediaProxy') === '1';
    let blocked = false;
    let checkedAt = 0;

    const isCdn = (url) => typeof url === 'string' && url.startsWith(CDN);
    const toApi = (url) => `${api}/media/${url.slice(CDN.length)}`;

    const rewriteFrames = () => {
        if (!blocked) return;
        document.querySelectorAll(`iframe[src^="${CDN}"]`).forEach((frame) => {
            frame.src = toApi(frame.src);
        });
    };

    // Imágenes que se pidieron antes de que el respaldo estuviera activo.
    const retryImages = () => {
        if (!blocked || !navigator.serviceWorker.controller) return;
        document.querySelectorAll(`img[src^="${CDN}"]`).forEach((image) => {
            if (!image.complete || image.naturalWidth === 0) image.src = image.getAttribute('src');
        });
    };

    const probe = async () => {
        checkedAt = Date.now();
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
        try {
            await fetch(`${CDN}cdn-cgi/trace`, { mode: 'no-cors', cache: 'no-store', signal: controller.signal });
            blocked = force;
        } catch {
            blocked = true;
        } finally {
            clearTimeout(timeout);
        }
        rewriteFrames();
        retryImages();
    };

    navigator.serviceWorker.register(force ? '/media-sw.js?force=1' : '/media-sw.js')
        .catch((error) => console.warn('No se pudo activar el respaldo de medios:', error.message));
    navigator.serviceWorker.addEventListener('controllerchange', retryImages);

    new MutationObserver(rewriteFrames).observe(document.documentElement, {
        subtree: true, childList: true, attributes: true, attributeFilter: ['src'],
    });

    document.addEventListener('click', (event) => {
        const link = event.target.closest?.('a[href]');
        if (blocked && link && isCdn(link.href)) link.href = toApi(link.href);
    }, true);

    const nativeOpen = window.open.bind(window);
    window.open = (url, ...rest) => nativeOpen(blocked && isCdn(String(url)) ? toApi(String(url)) : url, ...rest);

    const recheck = () => {
        if (document.visibilityState === 'visible' && Date.now() - checkedAt > PROBE_TTL_MS) probe();
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('online', probe);
    probe();
}
