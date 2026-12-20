import aiProjectService from '../../services/aiProjectService.js';

const AIProjectController = {
    list: async (req, res, next) => {
        try { res.json({ ok: true, data: await aiProjectService.list(req.auth) }); } catch (error) { next(error); }
    },
    create: async (req, res, next) => {
        try { res.status(201).json({ ok: true, data: await aiProjectService.create(req.auth, req.body) }); } catch (error) { next(error); }
    },
    update: async (req, res, next) => {
        try { res.json({ ok: true, data: await aiProjectService.update(req.auth, req.params.id, req.body) }); } catch (error) { next(error); }
    }
};

export default AIProjectController;
