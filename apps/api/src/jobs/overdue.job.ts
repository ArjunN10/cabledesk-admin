import cron from 'node-cron';
import { MonthlyDueModel } from '../modules/dues/due.model.js';
import { ClientModel } from '../modules/clients/client.model.js';
import { NotificationModel } from '../modules/notifications/notification.model.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { getSettings } from '../modules/settings/setting.model.js';
import { logger } from '../config/logger.js';
import { MonthlyDueStatus, ClientStatus, UserRole, format } from '@cabledesk/shared';

/**
 * Runs the overdue evaluation check across all unpaid dues.
 * Deduplicates alerts so a client/due is not repeatedly notified on every run.
 */
export async function runOverdueCheck(): Promise<{ checked: number; alertsCreated: number }> {
  const settings = await getSettings();
  const graceDays = typeof settings.graceDays === 'number' ? settings.graceDays : 5;
  const now = new Date();
  const gracePeriodMs = graceDays * 24 * 60 * 60 * 1000;

  const dues = await MonthlyDueModel.find({
    status: { $in: [MonthlyDueStatus.UNPAID, MonthlyDueStatus.PARTIAL] },
  }).lean();

  let alertsCreated = 0;

  for (const due of dues) {
    if (!due.dueDate) continue;

    const overdueThreshold = new Date(new Date(due.dueDate).getTime() + gracePeriodMs);
    if (now <= overdueThreshold) {
      continue;
    }

    const client = await ClientModel.findById(due.clientId).lean();
    if (!client || client.deletedAt || client.status === ClientStatus.SUSPENDED_PERMANENT) {
      continue;
    }

    // Deduplication check: Has an overdue alert already been sent for this due?
    const existingAlert = await NotificationModel.findOne({
      type: 'OVERDUE',
      'metadata.dueId': due._id,
    });

    if (existingAlert) {
      continue;
    }

    const daysOverdue = Math.floor(
      (now.getTime() - new Date(due.dueDate).getTime()) / (1000 * 60 * 60 * 24)
    );
    const pendingMinor = Math.max(
      0,
      due.billedAmountMinor - (due.paidAmountMinor + due.waivedAmountMinor)
    );

    // Notify admins
    await notificationService.createNotification({
      recipientRole: UserRole.ADMIN,
      title: `Overdue Bill: ${client.name} (${client.clientCode})`,
      message: `${client.name} is ${daysOverdue} days past the grace period for ${due.year}-${due.month}. Outstanding: ${format(pendingMinor)}.`,
      type: 'OVERDUE',
      metadata: {
        clientId: client._id,
        dueId: due._id,
        clientCode: client.clientCode,
        daysOverdue,
        pendingMinor,
      },
    });

    // Also notify assigned collection agent if assigned
    if (client.assignedAgentId) {
      await notificationService.createNotification({
        recipientId: client.assignedAgentId,
        title: `Assigned Client Overdue: ${client.name}`,
        message: `${client.name} (${client.clientCode}) is ${daysOverdue} days overdue for ${due.year}-${due.month}.`,
        type: 'OVERDUE',
        metadata: {
          clientId: client._id,
          dueId: due._id,
          clientCode: client.clientCode,
          daysOverdue,
        },
      });
    }

    alertsCreated += 1;
  }

  return { checked: dues.length, alertsCreated };
}

export function startOverdueCron(): cron.ScheduledTask {
  // Run daily at 02:00 AM
  return cron.schedule('0 2 * * *', () => {
    void (async () => {
      logger.info('Starting scheduled overdue dues & delinquency scan...');
      try {
        const result = await notificationService.scanAndGenerateDueAlerts();
        logger.info({ msg: 'Scheduled dues & delinquency scan completed', ...result });
      } catch (err) {
        logger.error({ err, msg: 'Scheduled overdue check failed' });
      }
    })();
  });
}

