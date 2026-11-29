import { Router } from 'express';
import { userController } from './user.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { UserRole } from '@cabledesk/shared';

const router: Router = Router();

router.use(requireAuth);

// Allow SUPER_ADMIN and ADMIN to list users (e.g. for agent assignment)
router.get('/', requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN), userController.listUsers);

// Mutating staff management routes strictly require SUPER_ADMIN role per Section 4
router.post('/', requireRole(UserRole.SUPER_ADMIN), userController.createUser);
router.get('/:id', requireRole(UserRole.SUPER_ADMIN), userController.getUserById);
router.patch('/:id', requireRole(UserRole.SUPER_ADMIN), userController.updateUser);
router.patch('/:id/permissions', requireRole(UserRole.SUPER_ADMIN), userController.updatePermissions);
router.post('/:id/reset-password', requireRole(UserRole.SUPER_ADMIN), userController.resetPassword);
router.delete('/:id', requireRole(UserRole.SUPER_ADMIN), userController.deleteUser);

export const userRouter: Router = router;

