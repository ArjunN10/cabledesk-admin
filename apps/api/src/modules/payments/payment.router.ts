import { Router } from 'express';
import { paymentController } from './payment.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import {
  PERM_COLLECTIONS_VIEW,
  PERM_COLLECTIONS_CREATE,
  PERM_COLLECTIONS_VOID,
} from '@cabledesk/shared';

const router: Router = Router();

router.use(requireAuth);

router.get('/preview', requirePermission(PERM_COLLECTIONS_CREATE), paymentController.getPreview);
router.post('/collect', requirePermission(PERM_COLLECTIONS_CREATE), paymentController.collectPayment);
router.post('/', requirePermission(PERM_COLLECTIONS_CREATE), paymentController.collectPayment);
router.post('/:id/void', requirePermission(PERM_COLLECTIONS_VOID), paymentController.voidPayment);
router.get('/', requirePermission(PERM_COLLECTIONS_VIEW), paymentController.listPayments);
router.get('/:id', requirePermission(PERM_COLLECTIONS_VIEW), paymentController.getPaymentById);
router.get('/:id/receipt-pdf', requirePermission(PERM_COLLECTIONS_VIEW), paymentController.downloadReceiptPdf);

export const paymentRouter: Router = router;

