import express from 'express';
import multer from 'multer';
import systemAIController from '../controllers/systemAIController.js';
import ChatAiController from '../controllers/ChatAiController.js';
import AIProjectController from '../controllers/AIProjectController.js';
import { validateAgentRunRequest, validateRouteRequest } from '../../security/guardrails/validateSystemAIRequest.js';
import { systemAIRateLimit } from '../../middleware/systemAIRateLimit.js';
import { systemAIErrorHandler } from '../../middleware/systemAIErrorHandler.js';
import { authenticateSession } from '../../../middleware/authenticateSession.js';
import { requireCompanyAccess } from '../../../middleware/requireCompanyAccess.js';
import { requireTrustedOrigin } from '../../../middleware/requireTrustedOrigin.js';

const systemAIRouter = express.Router();
const documentUpload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 1, fileSize: 10 * 1024 * 1024 }
});

const classifyUpload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 10, fileSize: 10 * 1024 * 1024 }
});

systemAIRouter.use(express.json({ limit: '256kb', strict: true }));
systemAIRouter.get('/health', systemAIController.health);
systemAIRouter.use(requireTrustedOrigin, authenticateSession, requireCompanyAccess, systemAIRateLimit);
systemAIRouter.get('/agents', systemAIController.getAgents);
systemAIRouter.get('/models', systemAIController.getModels);
systemAIRouter.get('/projects', AIProjectController.list);
systemAIRouter.post('/projects', AIProjectController.create);
systemAIRouter.patch('/projects/:id', AIProjectController.update);
systemAIRouter.get('/conversations', ChatAiController.list);
systemAIRouter.post('/conversations', ChatAiController.create);
systemAIRouter.get('/conversations/:id', ChatAiController.get);
systemAIRouter.patch('/conversations/:id', ChatAiController.update);
systemAIRouter.patch('/conversations/:id/project', ChatAiController.move);
systemAIRouter.get('/conversations/:id/messages', ChatAiController.messages);
systemAIRouter.get('/conversations/:id/runs', ChatAiController.runs);
systemAIRouter.get('/conversations/:id/plan', systemAIController.conversationPlan);
systemAIRouter.post('/agents/route', validateRouteRequest, systemAIController.routeAgent);
systemAIRouter.post('/agents/run', validateAgentRunRequest, systemAIController.runAgent);
systemAIRouter.post('/agents/stream', validateAgentRunRequest, systemAIController.streamAgent);
systemAIRouter.post('/actions/confirm', systemAIController.confirmAction);
systemAIRouter.post('/documents/uploads/prepare', systemAIController.prepareDocumentUpload);
systemAIRouter.post('/documents/read', documentUpload.single('document'), systemAIController.readDocument);
systemAIRouter.post('/documents/classify', classifyUpload.array('documents', 10), systemAIController.classifyDocuments);
systemAIRouter.post('/documents/classify/answer', systemAIController.answerDocumentQuestions);
systemAIRouter.post('/documents/classify/third-parties/search', systemAIController.searchDocumentThirdParties);
systemAIRouter.use(systemAIErrorHandler);

export default systemAIRouter;
