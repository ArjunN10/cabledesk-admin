import cron from 'node-cron';
import { databaseService } from '../modules/database/database.service.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { getSettings } from '../modules/settings/setting.model.js';
import { UserRole } from '@cabledesk/shared';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';

/**
 * Scheduled background job that checks the configured backup interval
 * and performs automated database backup when due.
 */
export function startBackupCron(): cron.ScheduledTask {
  // Default: run daily check at 02:00 AM (or env.BACKUP_CRON)
  const cronExpr = env.BACKUP_CRON || '0 2 * * *';

  return cron.schedule(cronExpr, () => {
    void (async () => {
      try {
        const settings = await getSettings();
        const intervalMonths = settings.backupIntervalMonths || 6;
        const now = new Date();

        if (settings.lastBackupAt) {
          const nextDue = new Date(settings.lastBackupAt);
          nextDue.setMonth(nextDue.getMonth() + intervalMonths);

          if (now.getTime() < nextDue.getTime()) {
            logger.info({
              msg: 'Automated backup check: backup is not due yet',
              lastBackupAt: settings.lastBackupAt,
              nextDue: nextDue.toISOString(),
            });
            return;
          }
        }

        logger.info('Backup interval elapsed; generating automated database backup...');
        const record = await databaseService.createBackup('auto');
        logger.info({
          msg: 'Automated database backup completed successfully',
          triggerType: record.triggerType,
          filename: record.filename,
          sizeMB: record.sizeMB,
        });

        await notificationService
          .createNotification({
            recipientRole: UserRole.SUPER_ADMIN,
            title: 'Automated Database Backup Completed',
            message: `Scheduled backup "${record.filename}" (${record.sizeMB} MB, ${record.documentCount} docs) completed${
              record.driveUploaded ? ' and uploaded to Google Drive' : ''
            }.`,
            type: 'BACKUP_SUCCESS',
            severity: 'SUCCESS',
            metadata: {
              filename: record.filename,
              sizeMB: record.sizeMB,
              driveUploaded: record.driveUploaded,
            },
          })
          .catch(() => {});
      } catch (err) {
        logger.error({ err, msg: 'Scheduled database backup job failed' });
        await notificationService
          .createNotification({
            recipientRole: UserRole.SUPER_ADMIN,
            title: 'Automated Database Backup Failed',
            message: `Scheduled backup encountered an error: ${
              err instanceof Error ? err.message : 'Unknown backup failure'
            }`,
            type: 'BACKUP_FAILURE',
            severity: 'CRITICAL',
          })
          .catch(() => {});
      }
    })();
  });
}

