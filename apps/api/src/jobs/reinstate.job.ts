import cron from 'node-cron';
import { ClientModel } from '../modules/clients/client.model.js';
import { clientService } from '../modules/clients/client.service.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { getSettings } from '../modules/settings/setting.model.js';
import { logger } from '../config/logger.js';
import { ClientStatus, UserRole } from '@cabledesk/shared';
import { Types } from 'mongoose';

const SYSTEM_ACTOR_ID = new Types.ObjectId('000000000000000000000000');
const PRE_ALERT_WINDOW_MS = 24 * 60 * 60 * 1000;

let isReinstateJobRunning = false;

function formatScheduleDateTime(date: Date, timeZone: string): string {
  try {
    return date.toLocaleString('en-IN', {
      timeZone,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toISOString();
  }
}

/**
 * Per-client, conflict-free scheduled suspension manager:
 * 1. Activates all temporary suspensions whose scheduled deadline (`suspension.until <= now`)
 *    has elapsed, restarting billing cleanly from the activation month.
 * 2. Dispatches a 1-day-prior pre-alert notification to Super Admin once per scheduled
 *    suspension (`now < suspension.until <= now + 24h`) using an atomic claim so multiple
 *    cron runs or multiple suspended clients never double-notify or interfere with each other.
 */
export async function runAutoReinstatement(): Promise<{
  reinstatedCount: number;
  preAlertCount: number;
}> {
  if (isReinstateJobRunning) {
    return { reinstatedCount: 0, preAlertCount: 0 };
  }

  isReinstateJobRunning = true;
  try {
    const now = new Date();
    const settings = await getSettings();
    const tz = settings.timezone || 'Asia/Kolkata';

    // ─── Phase 1: Activate all clients whose scheduled suspension deadline has passed ───
    const expiredClients = await ClientModel.find({
      status: ClientStatus.SUSPENDED_TEMPORARY,
      'suspension.until': { $lte: now },
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    })
      .select('_id clientCode name suspension')
      .lean();

    let reinstatedCount = 0;

    for (const client of expiredClients) {
      const priorUntilLabel = client.suspension?.until
        ? formatScheduleDateTime(new Date(client.suspension.until), tz)
        : 'scheduled deadline';

      try {
        await clientService.reinstateClient(
          client._id.toString(),
          SYSTEM_ACTOR_ID,
          undefined,
          {
            resumedAt: now,
            note: `Automatic scheduled activation completed (deadline ${priorUntilLabel} elapsed).`,
          },
          { isAutomatic: true }
        );
        reinstatedCount += 1;
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code !== 'NOT_SUSPENDED') {
          logger.error({
            err,
            clientId: client._id,
            clientCode: client.clientCode,
            msg: 'Failed to auto-reinstate scheduled client',
          });
        }
      }
    }

    // ─── Phase 2: Send 1-Day Pre-Alert to Super Admin for upcoming auto-activations ───
    const preAlertHorizon = new Date(now.getTime() + PRE_ALERT_WINDOW_MS);
    const upcomingClients = await ClientModel.find({
      status: ClientStatus.SUSPENDED_TEMPORARY,
      'suspension.until': { $gt: now, $lte: preAlertHorizon },
      'suspension.preActivationNotifiedAt': { $exists: false },
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    })
      .select('_id')
      .lean();

    let preAlertCount = 0;

    for (const candidate of upcomingClients) {
      try {
        // Atomic per-client claim prevents duplicate pre-alerts across overlapping runs
        const claimed = await ClientModel.findOneAndUpdate(
          {
            _id: candidate._id,
            status: ClientStatus.SUSPENDED_TEMPORARY,
            'suspension.until': { $gt: now, $lte: preAlertHorizon },
            'suspension.preActivationNotifiedAt': { $exists: false },
            $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
          },
          { $set: { 'suspension.preActivationNotifiedAt': now } },
          { new: true }
        );

        if (!claimed?.suspension?.until) {
          continue;
        }

        const scheduledUntil = new Date(claimed.suspension.until);
        const scheduledLabel = formatScheduleDateTime(scheduledUntil, tz);
        const suspendedFromLabel = claimed.suspension.from
          ? formatScheduleDateTime(new Date(claimed.suspension.from), tz)
          : 'suspension start';

        await notificationService.createNotification({
          recipientRole: UserRole.SUPER_ADMIN,
          title: `Pre-Alert: Scheduled Auto-Activation Tomorrow — ${claimed.name} (${claimed.clientCode})`,
          message: `${claimed.name} (${claimed.clientCode}), temporarily suspended since ${suspendedFromLabel}, will be automatically activated at ${scheduledLabel}. Monthly billing will restart automatically upon activation.`,
          type: 'REINSTATEMENT',
          severity: 'INFO',
          metadata: {
            event: 'AUTO_REINSTATE_PRE_ALERT',
            clientId: claimed._id,
            clientCode: claimed.clientCode,
            clientName: claimed.name,
            suspendedFrom: claimed.suspension.from,
            scheduledActivationAt: scheduledUntil,
          },
        });

        preAlertCount += 1;
      } catch (err) {
        logger.error({
          err,
          clientId: candidate._id,
          msg: 'Failed to dispatch auto-activation pre-alert notification',
        });
      }
    }

    return { reinstatedCount, preAlertCount };
  } finally {
    isReinstateJobRunning = false;
  }
}

export function startReinstateCron(): cron.ScheduledTask {
  // Catch up any missed schedules shortly after server boot
  setTimeout(() => {
    void runAutoReinstatement().catch((err: unknown) => {
      logger.error({ err, msg: 'Startup auto-reinstatement catch-up failed' });
    });
  }, 5_000).unref();

  // Check every minute so next-day 00:00 scheduled activations & 1-day pre-alerts trigger promptly
  return cron.schedule('* * * * *', () => {
    void (async () => {
      try {
        const result = await runAutoReinstatement();
        if (result.reinstatedCount > 0 || result.preAlertCount > 0) {
          logger.info({ msg: 'Scheduled suspension check completed', ...result });
        }
      } catch (err) {
        logger.error({ err, msg: 'Auto-reinstatement cron job failed' });
      }
    })();
  });
}
