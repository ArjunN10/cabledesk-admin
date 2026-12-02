import { Router } from 'express';
import { notificationController } from './notification.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requirePermission, requireRole } from '../../middleware/rbac.middleware.js';
import { PERM_NOTIFICATIONS_VIEW, UserRole } from '@cabledesk/shared';

const router: Router = Router();

router.use(requireAuth);

router.get('/stream', (req, res) => void notificationController.streamNotifications(req, res));
router.get('/', (req, res, next) => notificationController.getNotifications(req, res, next));
router.get('/unread-count', (req, res, next) => notificationController.getUnreadCount(req, res, next));
router.patch('/:id/read', (req, res, next) => notificationController.markAsRead(req, res, next));
router.post('/read-all', (req, res, next) => notificationController.markAllAsRead(req, res, next));
router.delete('/:id', (req, res, next) => notificationController.deleteNotification(req, res, next));
router.post('/clear-all', (req, res, next) => notificationController.clearAllNotifications(req, res, next));
router.post('/scan', requirePermission(PERM_NOTIFICATIONS_VIEW), (req, res, next) =>
  notificationController.scanAlerts(req, res, next)
);
router.post('/month-end-scan', requireRole(UserRole.SUPER_ADMIN), (req, res, next) =>
  notificationController.scanMonthEndPending(req, res, next)
);
router.post('/test', requireRole(UserRole.SUPER_ADMIN), (req, res, next) =>
  notificationController.sendTestNotification(req, res, next)
);
router.post('/push/subscribe', (req, res, next) =>
  notificationController.subscribePush(req, res, next)
);
router.post('/push/unsubscribe', (req, res, next) =>
  notificationController.unsubscribePush(req, res, next)
);
router.get('/push/vapid-key', (req, res) => notificationController.getVapidPublicKey(req, res));

export const notificationRouter: Router = router;
