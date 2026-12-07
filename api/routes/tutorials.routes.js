import express from 'express';
import tutorialsController from '../controllers/tutorialsController.js';
import { authenticateSession } from '../middleware/authenticateSession.js';
import { requireCompanyAccess } from '../middleware/requireCompanyAccess.js';
import { requireTrustedOrigin } from '../middleware/requireTrustedOrigin.js';
import { requireTutorialAdmin } from '../middleware/requireTutorialAdmin.js';
import { sessionErrorHandler } from '../middleware/sessionErrorHandler.js';

// Montado en /api/tutorials/v1. Todo es POST porque CORS solo permite GET y POST.
const tutorialsRouter = express.Router();

tutorialsRouter.use(express.json({ limit: '64kb', strict: true }));
tutorialsRouter.use(requireTrustedOrigin);

// Consulta: la compañía llega en X-SGA-Company-Id o company_id, como en el resto de la app.
tutorialsRouter.post('/list', tutorialsController.list);
tutorialsRouter.post('/get', tutorialsController.get);
tutorialsRouter.post('/view', tutorialsController.registerView);
tutorialsRouter.post('/categories', tutorialsController.categories);
tutorialsRouter.post('/keywords', tutorialsController.keywords);

// Administración: exige sesión, membresía y compañía autorizada.
const admin = [authenticateSession, requireCompanyAccess, requireTutorialAdmin];
tutorialsRouter.post('/admin/list', admin, tutorialsController.adminList);
tutorialsRouter.post('/admin/create', admin, tutorialsController.create);
tutorialsRouter.post('/admin/update', admin, tutorialsController.update);
tutorialsRouter.post('/admin/categories/list', admin, tutorialsController.adminCategories);
tutorialsRouter.post('/admin/categories/create', admin, tutorialsController.createCategory);
tutorialsRouter.post('/admin/categories/update', admin, tutorialsController.updateCategory);

tutorialsRouter.use(sessionErrorHandler);

export default tutorialsRouter;
