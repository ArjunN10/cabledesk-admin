import { Router } from 'express';
import { revenueController } from './revenue.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { PERM_REPORTS_VIEW } from '@cabledesk/shared';

const router: Router = Router();

router.use(requireAuth);
router.use(requirePermission(PERM_REPORTS_VIEW));

router.get('/intelligence', (req, res, next) => revenueController.getIntelligence(req, res, next));
router.get('/summary', (req, res, next) => revenueController.getSummary(req, res, next));
router.get('/by-service', (req, res, next) => revenueController.getByService(req, res, next));
router.get('/by-area', (req, res, next) => revenueController.getByArea(req, res, next));
router.get('/by-agent', (req, res, next) => revenueController.getByAgent(req, res, next));
router.get('/trend', (req, res, next) => revenueController.getTrend(req, res, next));

export const revenueRouter: Router = router;

