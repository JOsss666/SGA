import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../');
const catalogPath = path.join(projectRoot, 'api/systemAI/agents/guides.md');
const userGuidesRoot = path.resolve(projectRoot, 'GeneralDocmentation/userGuides');
const MAX_GUIDES = 2;
const MAX_CONTENT_LENGTH = 24000;

const normalize = value => value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .trim();

const readCatalog = async () => {
    const catalog = await readFile(catalogPath, 'utf8');
    return catalog.split('\n')
        .filter(line => /^\|\s*[^-].*\|$/.test(line) && !line.includes('ruta relativa'))
        .map(line => {
            const columns = line.split('|').slice(1, -1).map(column => column.trim());
            if (columns.length !== 4) return null;
            const [id, title, relativePath, keywords] = columns;
            const pathMatch = relativePath.match(/^`(GeneralDocmentation\/userGuides\/[\w./-]+)`$/);
            if (!pathMatch || relativePath.includes('..')) return null;
            return { id, title, relativePath: pathMatch[1], keywords };
        })
        .filter(Boolean);
};

const scoreGuide = (guide, terms) => {
    const title = normalize(guide.title);
    const keywords = normalize(guide.keywords);
    const id = normalize(guide.id);
    return terms.reduce((score, term) => score
        + (title.includes(term) ? 3 : 0)
        + (keywords.includes(term) ? 2 : 0)
        + (id.includes(term) ? 1 : 0), 0);
};

const executeGetUserGuides = async ({ arguments: { query } }) => {
    const terms = normalize(query).split(/[^a-z0-9]+/).filter(term => term.length > 1);
    const catalog = await readCatalog();
    const matches = catalog
        .map(guide => ({ ...guide, score: scoreGuide(guide, terms) }))
        .filter(guide => guide.score > 0)
        .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'es'))
        .slice(0, MAX_GUIDES);

    if (!matches.length) {
        return { query, found: false, message: 'No se encontró una guía para ese tema en el índice maestro.' };
    }

    const guides = await Promise.all(matches.map(async guide => {
        const absolutePath = path.resolve(projectRoot, guide.relativePath);
        if (!absolutePath.startsWith(`${userGuidesRoot}${path.sep}`)) return null;
        const content = await readFile(absolutePath, 'utf8');
        return {
            id: guide.id,
            title: guide.title,
            path: guide.relativePath,
            content: content.slice(0, MAX_CONTENT_LENGTH),
            truncated: content.length > MAX_CONTENT_LENGTH
        };
    }));

    return { query, found: true, guides: guides.filter(Boolean) };
};

export default executeGetUserGuides;
