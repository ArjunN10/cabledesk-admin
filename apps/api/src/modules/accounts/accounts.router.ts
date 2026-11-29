import { Router } from 'express';
import { accountsController } from './accounts.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { PERM_ACCOUNTS_VIEW } from '@cabledesk/shared';

const router: Router = Router();

router.use(requireAuth);
router.use(requirePermission(PERM_ACCOUNTS_VIEW));

router.get('/ledger', (req, res, next) => accountsController.getLedger(req, res, next));
router.get('/wallet', (req, res, next) => accountsController.getWallet(req, res, next));
router.get('/cash-book', (req, res, next) => accountsController.getCashBook(req, res, next));
router.get('/collection-vs-billed', (req, res, next) =>
  accountsController.getCollectionVsBilled(req, res, next)
);

export const accountsRouter: Router = router;

