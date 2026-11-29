import { Router } from 'express';
import { catalogueController } from './catalogue.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requirePermission, requireRole } from '../../middleware/rbac.middleware.js';
import {
  PERM_SERVICES_CREATE,
  PERM_SERVICES_UPDATE,
  PERM_PLANS_CREATE,
  PERM_PLANS_UPDATE,
  PERM_AREAS_CREATE,
  PERM_AREAS_UPDATE,
  PERM_SETTINGS_UPDATE,
  UserRole,
} from '@cabledesk/shared';

const router: Router = Router();

// Public brand settings endpoint (accessible without authentication for login and pre-auth UI)
router.get('/settings/brand', catalogueController.getBrand);

router.use(requireAuth);

// Services / Categories
router.get('/services', catalogueController.getServices);
router.post('/services', requirePermission(PERM_SERVICES_CREATE), catalogueController.createCategory);

// Providers / Subcategories
router.get('/providers', catalogueController.getProviders);
router.post('/providers', requirePermission(PERM_SERVICES_CREATE), catalogueController.createProvider);
router.patch('/providers/:id', requirePermission(PERM_SERVICES_UPDATE), catalogueController.updateProvider);
router.delete('/providers/:id', requireRole(UserRole.SUPER_ADMIN), catalogueController.deleteProvider);

// Plans
router.get('/plans', catalogueController.getPlans);
router.post('/plans', requirePermission(PERM_PLANS_CREATE), catalogueController.createPlan);
router.patch('/plans/:id', requirePermission(PERM_PLANS_UPDATE), catalogueController.updatePlan);

// Areas
router.get('/areas', catalogueController.getAreas);
router.post('/areas', requirePermission(PERM_AREAS_CREATE), catalogueController.createArea);
router.patch('/areas/:id', requirePermission(PERM_AREAS_UPDATE), catalogueController.updateArea);

// Settings
router.get('/settings', catalogueController.getSettings);
router.patch('/settings', requirePermission(PERM_SETTINGS_UPDATE), catalogueController.updateSettings);

export const catalogueRouter: Router = router;

