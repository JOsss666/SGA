import ChatAiService from '../../services/ChatAiService.js';

const ChatAiController = {
    list: async (req, res, next) => {
        try { res.json({ ok: true, data: await ChatAiService.list(req.auth, req.query.status) }); } catch (error) { next(error); }
    },
    create: async (req, res, next) => {
        try { res.status(201).json({ ok: true, data: await ChatAiService.create(req.auth, req.body?.title) }); } catch (error) { next(error); }
    },
    messages: async (req, res, next) => {
        try { res.json({ ok: true, data: await ChatAiService.messages(req.auth, req.params.id) }); } catch (error) { next(error); }
    },
    runs: async (req, res, next) => {
        try { res.json({ ok: true, data: await ChatAiService.runs(req.auth, req.params.id) }); } catch (error) { next(error); }
    },
    update: async (req, res, next) => {
        try { res.json({ ok: true, data: await ChatAiService.update(req.auth, req.params.id, req.body) }); } catch (error) { next(error); }
    }
};
export default ChatAiController;
