import { Router } from 'express';
import { clientController } from './client.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requirePermission, requireRole } from '../../middleware/rbac.middleware.js';
import {
  PERM_CLIENTS_VIEW,
  PERM_CLIENTS_CREATE,
  PERM_CLIENTS_UPDATE,
  UserRole,
} from '@cabledesk/shared';

const router: Router = Router();

router.use(requireAuth);

router.get('/', requirePermission(PERM_CLIENTS_VIEW), (req, res, next) =>
  clientController.list(req, res, next)
);

router.post('/', requirePermission(PERM_CLIENTS_CREATE), (req, res, next) =>
  clientController.create(req, res, next)
);

router.get('/:id', requirePermission(PERM_CLIENTS_VIEW), (req, res, next) =>
  clientController.getById(req, res, next)
);

router.get('/:id/360', requirePermission(PERM_CLIENTS_VIEW), (req, res, next) =>
  clientController.get360(req, res, next)
);

router.patch('/:id', requirePermission(PERM_CLIENTS_UPDATE), (req, res, next) =>
  clientController.update(req, res, next)
);

router.post('/:id/remarks', requirePermission(PERM_CLIENTS_VIEW), (req, res, next) =>
  clientController.addRemark(req, res, next)
);

// Collection amount correction & Super Admin approval workflow
router.post('/:id/request-collection-edit', (req, res, next) =>
  clientController.requestCollectionEdit(req, res, next)
);

router.post('/:id/approve-collection-edit', requireRole(UserRole.SUPER_ADMIN), (req, res, next) =>
  clientController.approveCollectionEdit(req, res, next)
);

router.post('/:id/revoke-collection-edit', requireRole(UserRole.SUPER_ADMIN), (req, res, next) =>
  clientController.revokeCollectionEdit(req, res, next)
);

router.post('/:id/correct-collection', (req, res, next) =>
  clientController.correctCollection(req, res, next)
);

// Only Super Admin can suspend, reinstate, or delete clients
router.post('/:id/suspend', requireRole(UserRole.SUPER_ADMIN), (req, res, next) =>
  clientController.suspend(req, res, next)
);

router.post('/:id/reinstate', requireRole(UserRole.SUPER_ADMIN), (req, res, next) =>
  clientController.reinstate(req, res, next)
);

router.delete('/:id', requireRole(UserRole.SUPER_ADMIN), (req, res, next) =>
  clientController.delete(req, res, next)
);

export const clientRouter: Router = router;
