import cron from 'node-cron';
import { ClientModel } from '../modules/clients/client.model.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { createAuditLog } from '../modules/audit/audit.service.js';
import { logger } from '../config/logger.js';
import { ClientStatus, UserRole } from '@cabledesk/shared';
import { Types } from 'mongoose';

/**
 * Automatically checks and reinstates clients whose temporary suspension period has elapsed.
 */
export async function runAutoReinstatement(): Promise<{ reinstatedCount: number }> {
  const now = new Date();

  const suspendedClients = await ClientModel.find({
    status: ClientStatus.SUSPENDED_TEMPORARY,
    'suspension.until': { $lte: now },
    $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
  });

  let reinstatedCount = 0;

  for (const client of suspendedClients) {
    const priorUntil = client.suspension?.until ? client.suspension.until.toISOString().slice(0, 10) : 'scheduled date';

    await ClientModel.updateOne(
      { _id: client._id },
      {
        $set: { status: ClientStatus.ACTIVE },
        $unset: { suspension: 1 },
        $push: {
          remarks: {
            text: `Automatically reinstated: temporary suspension ended on ${priorUntil}.`,
            createdBy: new Types.ObjectId('000000000000000000000000'),
            createdAt: now,
          },
        },
      }
    );

    await createAuditLog({
      actorId: new Types.ObjectId('000000000000000000000000'),
      action: 'CLIENT_REINSTATED_AUTOMATIC',
      entity: 'Client',
      entityId: client._id.toString(),
      after: {
        clientCode: client.clientCode,
        name: client.name,
        priorStatus: ClientStatus.SUSPENDED_TEMPORARY,
      },
    });

    // Notify admins of reinstatement
    await notificationService.createNotification({
      recipientRole: UserRole.ADMIN,
      title: `Client Reinstated: ${client.name}`,
      message: `${client.name} (${client.clientCode}) has been automatically reinstated following the end of their temporary suspension period.`,
      type: 'REINSTATEMENT',
      metadata: {
        clientId: client._id,
        clientCode: client.clientCode,
      },
    });

    reinstatedCount += 1;
  }

  return { reinstatedCount };
}

export function startReinstateCron(): cron.ScheduledTask {
  // Run hourly at minute 0
  return cron.schedule('0 * * * *', () => {
    void (async () => {
      logger.info('Starting scheduled temporary suspension auto-reinstatement job...');
      try {
        const result = await runAutoReinstatement();
        if (result.reinstatedCount > 0) {
          logger.info({ msg: 'Auto-reinstatement completed', ...result });
        }
      } catch (err) {
        logger.error({ err, msg: 'Auto-reinstatement job failed' });
      }
    })();
  });
}

