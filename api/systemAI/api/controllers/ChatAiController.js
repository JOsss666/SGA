import ChatAiService from '../../services/ChatAiService.js';
import aiProjectService from '../../services/aiProjectService.js';

const ChatAiController = {
    list: async (req, res, next) => {
        try { res.json({ ok: true, data: await ChatAiService.list(req.auth, req.query.status, req.query.search, {
            projectId: req.query.project_id, offset: req.query.offset
        }) }); } catch (error) { next(error); }
    },
    create: async (req, res, next) => {
        try { res.status(201).json({ ok: true, data: await ChatAiService.create(req.auth, req.body?.title, req.body?.project_id ?? null) }); } catch (error) { next(error); }
    },
    get: async (req, res, next) => {
        try { res.json({ ok: true, data: await aiProjectService.conversation(req.auth, req.params.id) }); } catch (error) { next(error); }
    },
    move: async (req, res, next) => {
        try { res.json({ ok: true, data: await aiProjectService.moveConversation(req.auth, req.params.id, req.body?.project_id) }); } catch (error) { next(error); }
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
