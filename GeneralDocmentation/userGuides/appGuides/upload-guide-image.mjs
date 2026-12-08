// Sube una captura de una guía de uso a Cloudflare R2 (CDN) y devuelve su URL.
// Las imágenes de las guías no se guardan en el repo: viven en R2 bajo
// static/userGuides/<guía>/<nombre>-<hash>.webp (hash → caché inmutable).
//
// Uso (desde la raíz del repo, con las variables R2_* en .env):
//   node GeneralDocmentation/userGuides/appGuides/upload-guide-image.mjs \
//     <archivo> <guía> <nombre> [--hide x,y,ancho,alto ...]
//
// --hide tapa una zona (en píxeles de la imagen original) con un pixelado
// fuerte: úsalo para llaves, tokens o datos personales. Se puede repetir.
// --box x,y,ancho,alto[,n[,pos]] dibuja un recuadro naranja (color de Claude)
// para señalar una parte importante; n agrega un número y pos lo ubica fuera
// del recuadro: l (izquierda), r (derecha), t (arriba), b (abajo) o c (esquina).
// --color claude|blue|#rrggbb elige el color de los recuadros (por defecto el
// naranja de Claude; blue para guías de ChatGPT/Codex).
// --preview <salida.png> guarda el resultado localmente y NO sube nada.

import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import sharp from 'sharp';
import storage from '../../../api/services/storage.service.js';

const [file, guide, name, ...rest] = process.argv.slice(2);
if (!file || !guide || !name) {
    console.error('Uso: upload-guide-image.mjs <archivo> <guía> <nombre> [--hide x,y,w,h ...]');
    process.exit(1);
}
if (!/^[a-z0-9-]+$/.test(guide) || !/^[a-z0-9-]+$/.test(name)) {
    console.error('La guía y el nombre solo admiten minúsculas, números y guiones.');
    process.exit(1);
}
const BOX_COLORS = { claude: '#D97757', blue: '#0A84FF' };
let boxColor = BOX_COLORS.claude;
const hides = [];
const boxes = [];
let previewPath = null;
const parseRect = (flag, value) => {
    const parts = (value || '').split(',');
    const [left, top, width, height, n] = parts.map(Number);
    if ([left, top, width, height].some(v => !Number.isFinite(v) || v < 0)) {
        console.error(`${flag} inválido: ${value}`);
        process.exit(1);
    }
    const pos = ['l', 'r', 't', 'b', 'c'].includes(parts[5]) ? parts[5] : 'c';
    return { left, top, width, height, n: Number.isFinite(n) ? n : null, pos };
};
for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--hide') hides.push(parseRect('--hide', rest[++i]));
    else if (rest[i] === '--box') boxes.push(parseRect('--box', rest[++i]));
    else if (rest[i] === '--preview') previewPath = rest[++i];
    else if (rest[i] === '--color') {
        const value = rest[++i] || '';
        boxColor = BOX_COLORS[value] || (/^#[0-9a-fA-F]{6}$/.test(value) ? value : null);
        if (!boxColor) {
            console.error(`--color inválido: ${value}`);
            process.exit(1);
        }
    }
}
if (!previewPath && !storage.isR2Configured()) {
    console.error('Faltan variables R2_* en el .env');
    process.exit(1);
}

const original = await fs.readFile(file);
const meta = await sharp(original).metadata();

// Cada zona oculta se reduce a pocos píxeles y se vuelve a ampliar: el texto
// queda ilegible sin posibilidad de recuperarlo.
const overlays = await Promise.all(hides.map(async (h) => {
    const width = Math.min(h.width, meta.width - h.left);
    const height = Math.min(h.height, meta.height - h.top);
    // En sharp dos resize encadenados no se acumulan (gana el último), así que
    // se reduce en un paso y se amplía en otro.
    const small = await sharp(original)
        .extract({ left: h.left, top: h.top, width, height })
        .resize(Math.max(1, Math.round(width / 24)), Math.max(1, Math.round(height / 24)), { kernel: 'nearest' })
        .toBuffer();
    const block = await sharp(small)
        .resize(width, height, { kernel: 'nearest' })
        .toBuffer();
    return { input: block, left: h.left, top: h.top };
}));

// Recuadros naranjas con número opcional, dibujados en un SVG del tamaño de
// la imagen. Escala el trazo con el ancho para que se vea igual en toda captura.
const stroke = Math.max(3, Math.round(meta.width / 400));
const badge = Math.max(13, Math.round(meta.width / 115));
const gap = badge + stroke + 4;
const badgeCenter = (b) => ({
    l: [b.left - gap, b.top + b.height / 2],
    r: [b.left + b.width + gap, b.top + b.height / 2],
    t: [b.left + b.width / 2, b.top - gap],
    b: [b.left + b.width / 2, b.top + b.height + gap],
    c: [b.left, b.top]
})[b.pos];
const boxSvg = boxes.map(b => {
    const rect = `<rect x="${b.left}" y="${b.top}" width="${b.width}" height="${b.height}" rx="${stroke * 2}" fill="none" stroke="${boxColor}" stroke-width="${stroke}"/>`;
    if (b.n === null) return rect;
    const [x, y] = badgeCenter(b);
    const cx = Math.min(Math.max(badge, x), meta.width - badge);
    const cy = Math.min(Math.max(badge, y), meta.height - badge);
    return `${rect}<circle cx="${cx}" cy="${cy}" r="${badge}" fill="${boxColor}"/>`
        + `<text x="${cx}" y="${cy}" dy=".35em" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${Math.round(badge * 1.15)}" fill="#fff">${b.n}</text>`;
}).join('');
if (boxSvg) {
    overlays.push({
        input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}">${boxSvg}</svg>`),
        left: 0,
        top: 0
    });
}

const edited = sharp(original).composite(overlays);

if (previewPath) {
    await edited.png().toFile(previewPath);
    console.log(JSON.stringify({ preview: previewPath, hidden: hides.length, boxes: boxes.length }));
    process.exit(0);
}

const webp = await sharp(await edited.png().toBuffer())
    .resize({ width: 2000, withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer();

const hash = crypto.createHash('sha256').update(webp).digest('hex').slice(0, 12);
const key = `static/userGuides/${guide}/${name}-${hash}.webp`;
const { url } = await storage.uploadBuffer(webp, key, 'image/webp');

const check = await fetch(url, { method: 'HEAD' });
console.log(JSON.stringify({ url, key, status: check.status, width: meta.width, height: meta.height, hidden: hides.length }));
