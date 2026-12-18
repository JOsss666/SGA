import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { test } from 'node:test';
import express from 'express';
import { mediaProxy } from '../../middleware/mediaProxy.js';

async function listen(t, handler) {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => { server.closeAllConnections(); server.close(); });
    return `http://127.0.0.1:${server.address().port}`;
}

async function proxyFor(t, originHandler, options) {
    const seen = [];
    const originUrl = await listen(t, (req, res) => { seen.push(req); originHandler(req, res); });
    const app = express();
    app.use('/media', mediaProxy({ mode: 'auto', originUrl, ...options }));
    return { url: await listen(t, app), seen };
}

test('entrega el archivo aislado, sin cookies y accesible desde los frontends', async (t) => {
    const { url } = await proxyFor(t, (req, res) => {
        res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=60', 'set-cookie': 'a=1' });
        res.end('<svg/>');
    });
    const res = await fetch(`${url}/media/static/a.svg`);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), '<svg/>');
    assert.equal(res.headers.get('cache-control'), 'public, max-age=60');
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.match(res.headers.get('content-security-policy'), /^sandbox/);
    assert.equal(res.headers.get('set-cookie'), null);
});

test('respeta los rangos de video y deja los PDF sin sandbox', async (t) => {
    const { url, seen } = await proxyFor(t, (req, res) => {
        res.writeHead(206, { 'content-type': 'application/pdf', 'content-range': 'bytes 0-3/10' });
        res.end('0123');
    });
    const res = await fetch(`${url}/media/uuid/files/a.pdf`, { headers: { range: 'bytes=0-3' } });
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('content-range'), 'bytes 0-3/10');
    assert.equal(res.headers.get('content-security-policy'), null);
    assert.equal(seen[0].headers.range, 'bytes=0-3');
});

test('entrega nombres con espacios', async (t) => {
    const { url, seen } = await proxyFor(t, (req, res) => res.end('ok'));
    assert.equal((await fetch(`${url}/media/static/LOGO%20SGA.png`)).status, 200);
    assert.equal(seen[0].url, '/static/LOGO%20SGA.png');
});

test('apagado o con rutas extrañas responde 404 sin llamar al origen', async (t) => {
    const off = await proxyFor(t, (req, res) => res.end('x'), { mode: undefined });
    assert.equal((await fetch(`${off.url}/media/static/a.png`)).status, 404);
    const on = await proxyFor(t, (req, res) => res.end('x'));
    for (const path of ['/media/', '/media/a%2F..%2Fb.jpg', '/media//evil.test/a.jpg', '/media/a%2Eb.jpg', '/media/a%5Cb.jpg']) {
        assert.equal((await fetch(`${on.url}${path}`)).status, 404, path);
    }
    assert.equal(off.seen.length + on.seen.length, 0);
});

test('por encima del tope hace esperar y responde 503 si no hay cupo', async (t) => {
    const pending = [];
    const { url } = await proxyFor(t, (req, res) => pending.push(res), { maxConcurrent: 1, queueTimeoutMs: 100 });
    const first = fetch(`${url}/media/a.jpg`);
    while (pending.length === 0) await new Promise((r) => setTimeout(r, 5));
    const second = await fetch(`${url}/media/b.jpg`);
    assert.equal(second.status, 503);
    pending[0].end('ok');
    assert.equal(await (await first).text(), 'ok');
});

test('todos los frontends usan la misma copia del respaldo', () => {
    const apps = [
        'Facturation/Facturation', 'SGA-management/SGA-managment', 'supplierPortal/supplierPortal',
        'clientsPortal/clientsPortal', 'Inventory/SGA-inventory', 'Treasury/SGA - Treasuty', 'Process/SGA-process',
    ];
    const root = new URL('../../../', import.meta.url);
    for (const file of ['public/media-sw.js', 'src/utils/mediaFallback.js']) {
        const [first, ...rest] = apps.map((app) => readFileSync(new URL(encodeURI(`${app}/${file}`), root), 'utf8'));
        for (const copy of rest) assert.equal(copy, first, file);
    }
});
