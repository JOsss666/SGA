import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { getCompanyLogo } from '../../services/companyLogoService.js';

const withLogo = (img, bytes) => {
    const requested = [];
    return {
        requested,
        deps: {
            sharp,
            async useDataBase(sql, values) {
                assert.match(sql, /WHERE company_id = \$1/);
                assert.deepEqual(values, ['7']);
                return { img };
            },
            async fetchImpl(url) { requested.push(url); return new Response(bytes); }
        }
    };
};

test('entrega el logo de la compañía como PNG embebible, también desde WebP', async () => {
    const webp = await sharp({ create: { width: 1200, height: 600, channels: 4, background: '#f00' } }).webp().toBuffer();
    const { deps } = withLogo('https://cdnmain.sga360.co/logo.webp', webp);
    const logo = await getCompanyLogo(deps, { company_id: 7 });
    assert.match(logo.dataUrl, /^data:image\/png;base64,/);
    assert.deepEqual([logo.width, logo.height], [600, 300]);
});

test('sin logo o con una URL ajena a SGA no descarga nada', async () => {
    for (const img of [null, '', 'http://cdnmain.sga360.co/a.png', 'https://localhost/a.png', 'https://sga360.co.example.com/a.png']) {
        const { deps, requested } = withLogo(img);
        assert.equal(await getCompanyLogo(deps, { company_id: 7 }), null);
        assert.equal(requested.length, 0);
    }
});
