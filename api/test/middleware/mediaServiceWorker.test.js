import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../../../Facturation/Facturation/public/media-sw.js', import.meta.url), 'utf8');
const CDN = 'https://cdnmain.sga360.co';
const API = 'https://api.sga360.co';

// Carga el service worker con una red simulada.
function load({ cdnUp = true, probeUp = cdnUp, apiStatus = 200 } = {}) {
    const listeners = {};
    const calls = [];
    const self = {
        location: { hostname: 'facturation.sga360.co', href: 'https://facturation.sga360.co/media-sw.js' },
        addEventListener: (type, fn) => { listeners[type] = fn; },
    };
    const fetch = async (input, init) => {
        const url = typeof input === 'string' ? input : input.url;
        calls.push({ url, init });
        if (url.startsWith(API)) return { ok: apiStatus === 200, status: apiStatus, from: 'api' };
        const up = url.endsWith('/cdn-cgi/trace') ? probeUp : cdnUp;
        if (!up) throw new TypeError('Failed to fetch');
        return { ok: true, status: 200, from: 'cdn' };
    };
    vm.runInNewContext(SOURCE, { self, fetch, URL, Headers, AbortController, setTimeout, clearTimeout, Date });
    const request = async (url, headers = {}) => {
        let answer;
        listeners.fetch({
            request: { method: 'GET', url, headers: new Headers(headers), signal: new AbortController().signal },
            respondWith: (promise) => { answer = promise; },
        });
        return answer && await answer;
    };
    return { request, calls };
}

test('con el CDN accesible no usa el API', async () => {
    const { request, calls } = load();
    assert.equal((await request(`${CDN}/static/a.webp`)).from, 'cdn');
    assert.ok(calls.every((call) => !call.url.startsWith(API)));
});

test('con el CDN bloqueado pide el archivo al API, con su rango', async () => {
    const { request, calls } = load({ cdnUp: false });
    assert.equal((await request(`${CDN}/static/LOGO%20SGA.png`, { range: 'bytes=0-9' })).from, 'api');
    const call = calls.find((item) => item.url.startsWith(API));
    assert.equal(call.url, `${API}/media/static/LOGO%20SGA.png`);
    assert.equal(call.init.headers.get('range'), 'bytes=0-9');
});

test('si el respaldo está apagado vuelve a intentar el CDN', async () => {
    const { request } = load({ cdnUp: true, probeUp: false, apiStatus: 404 });
    assert.equal((await request(`${CDN}/static/a.webp`)).from, 'cdn');
});

test('no intercepta lo que no es del CDN', async () => {
    const { request } = load();
    assert.equal(await request(`${API}/getProducts`), undefined);
});
