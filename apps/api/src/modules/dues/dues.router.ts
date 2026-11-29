import { Router } from 'express';
import { duesController } from './dues.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { PERM_DUES_VIEW, PERM_DUES_WAIVER_APPROVE } from '@cabledesk/shared';

const router: Router = Router();

router.use(requireAuth);

router.get('/ageing', requirePermission(PERM_DUES_VIEW), (req, res, next) =>
  duesController.getAgeing(req, res, next)
);

router.get('/overdue', requirePermission(PERM_DUES_VIEW), (req, res, next) =>
  duesController.getOverdue(req, res, next)
);

router.post('/:id/waive', requirePermission(PERM_DUES_WAIVER_APPROVE), (req, res, next) =>
  duesController.waiveDue(req, res, next)
);

export const duesRouter: Router = router;

