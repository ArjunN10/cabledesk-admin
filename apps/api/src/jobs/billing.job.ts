import cron from 'node-cron';
import { billingService } from '../modules/billing/billing.service.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { logger } from '../config/logger.js';

export function startBillingCron(): cron.ScheduledTask {
  // Run on the 1st of every month at 00:05
  return cron.schedule('5 0 1 * *', () => {
    void (async () => {
      logger.info('Starting scheduled monthly billing job...');
      try {
        const count = await billingService.runMonthlyBilling();
        logger.info({ msg: 'Scheduled monthly billing job completed', count });

        // Generate cycle notifications for clients with pending monthly dues and multi-month overdue
        const scanRes = await notificationService.scanAndGenerateDueAlerts();
        logger.info({ msg: 'Post-billing due alerts generated', ...scanRes });
      } catch (err) {
        logger.error({ err, msg: 'Scheduled monthly billing job failed' });
      }
    })();
  });
}
