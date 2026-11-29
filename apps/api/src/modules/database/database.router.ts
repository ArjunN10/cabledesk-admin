import { Router } from 'express';
import { databaseController } from './database.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { PERM_SETTINGS_VIEW, PERM_SETTINGS_UPDATE } from '@cabledesk/shared';

const router: Router = Router();

router.use(requireAuth);

// Database Storage Metrics (both MB & GB)
router.get('/stats', requirePermission(PERM_SETTINGS_VIEW), databaseController.getStats);

// Database Backup Management & Status
router.get('/backups', requirePermission(PERM_SETTINGS_VIEW), databaseController.getBackups);
router.post('/backups/create', requirePermission(PERM_SETTINGS_UPDATE), databaseController.createBackup);
router.get('/backups/download/:filename', requirePermission(PERM_SETTINGS_VIEW), databaseController.downloadBackup);
router.post('/drive/test', requirePermission(PERM_SETTINGS_UPDATE), databaseController.testDrive);

export const databaseRouter: Router = router;

