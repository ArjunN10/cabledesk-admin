import cron from 'node-cron';
import { reconcileService } from '../modules/ledger/reconcile.service.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { logger } from '../config/logger.js';
import { UserRole } from '@cabledesk/shared';

export function startReconcileCron(): cron.ScheduledTask {
  // Run daily at 01:00 AM
  return cron.schedule('0 1 * * *', () => {
    void (async () => {
      logger.info('Starting scheduled financial reconciliation job...');
      try {
        const report = await reconcileService.reconcileAllClients();
        if (report.mismatchesFound > 0) {
          logger.warn({
            msg: `Financial reconciliation found ${report.mismatchesFound} balance discrepancies`,
            details: report.details,
          });

          await notificationService.createNotification({
            recipientRole: UserRole.SUPER_ADMIN,
            title: `Account Balance Audit: ${report.mismatchesFound} account${report.mismatchesFound > 1 ? 's' : ''} have balance discrepancies`,
            message: `Nightly automated check detected that ${report.mismatchesFound} client account${report.mismatchesFound > 1 ? 's' : ''} have wallet or pending dues balances that differ from their payment receipt history. View Reports > General Ledger to inspect the audit log.`,
            type: 'RECONCILIATION_MISMATCH',
            metadata: {
              mismatchesFound: report.mismatchesFound,
              totalClientsChecked: report.totalClientsChecked,
              details: report.details,
            },
          });
        } else {
          logger.info({
            msg: 'Financial reconciliation verified: 100% ledger consistency with zero mismatches.',
            totalClientsChecked: report.totalClientsChecked,
          });
        }
      } catch (err) {
        logger.error({ err, msg: 'Scheduled reconciliation job failed' });
      }
    })();
  });
}


