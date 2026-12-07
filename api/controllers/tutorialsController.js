import { queryDataBase, withTransaction } from '../app.js';
import { tutorialsService } from '../services/tutorialsService.js';

// Controlador delgado: resuelve la compañía de la solicitud, llama al servicio y
// traduce errores. Las reglas viven en services/tutorialsService.js.

const db = { query: (sql, values) => queryDataBase(sql, values) };

// En rutas administrativas manda la compañía ya validada contra la sesión.
const companyOf = req => req.auth?.companyId ?? req.get('X-SGA-Company-Id') ?? req.body?.company_id;

function handler(run, status = 200) {
    return async (req, res) => {
        try {
            return res.status(status).json(await run(req.body ?? {}, companyOf(req)));
        } catch (error) {
            const code = Number(error?.statusCode);
            if (code >= 400 && code < 500) return res.status(code).json({ message: error.message });
            console.error('Error en tutoriales:', error);
            return res.status(500).json({ message: 'No fue posible procesar la solicitud de tutoriales.' });
        }
    };
}

const tutorialsController = {
    list: handler((body, companyId) => tutorialsService.list(db, { companyId, filters: body })),

    get: handler(async (body, companyId) => ({
        tutorial: await tutorialsService.get(db, { companyId, tutorialId: body.id })
    })),

    registerView: handler((body, companyId) => tutorialsService.registerView(db, { companyId, tutorialId: body.id })),

    categories: handler(async () => ({ categories: await tutorialsService.listCategories(db) })),

    keywords: handler(async (body, companyId) => ({
        keywords: await tutorialsService.listKeywords(db, { companyId })
    })),

    adminList: handler((body, companyId) => tutorialsService.adminList(db, { companyId, filters: body })),

    adminCategories: handler(async () => ({
        categories: await tutorialsService.listCategories(db, { includeInactive: true })
    })),

    create: handler((body, companyId) => withTransaction(async client => ({
        tutorial: await tutorialsService.create(client, { companyId, data: body.tutorial })
    })), 201),

    update: handler((body, companyId) => withTransaction(async client => ({
        tutorial: await tutorialsService.update(client, { companyId, tutorialId: body.id, data: body.tutorial ?? {} })
    }))),

    createCategory: handler(async body => ({
        category: await tutorialsService.createCategory(db, { data: body.category })
    }), 201),

    updateCategory: handler(async body => ({
        category: await tutorialsService.updateCategory(db, { categoryId: body.id, data: body.category })
    }))
};

export default tutorialsController;
