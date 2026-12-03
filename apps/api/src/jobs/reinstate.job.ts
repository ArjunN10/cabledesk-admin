import cron from 'node-cron';
import { ClientModel } from '../modules/clients/client.model.js';
import { clientService } from '../modules/clients/client.service.js';
import { logger } from '../config/logger.js';
import { ClientStatus } from '@cabledesk/shared';
import { Types } from 'mongoose';

const SYSTEM_ACTOR_ID = new Types.ObjectId('000000000000000000000000');

/**
 * Automatically checks and reinstates clients whose temporary suspension period has elapsed.
 * Uses `clientService.reinstateClient` so suspensionHistory, billing restart, remarks,
 * audit logs, and notifications are updated atomically in one consistent code path.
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
    const priorUntil = client.suspension?.until
      ? client.suspension.until.toISOString().slice(0, 10)
      : 'scheduled date';

    try {
      await clientService.reinstateClient(
        client._id.toString(),
        SYSTEM_ACTOR_ID,
        undefined,
        {
          resumedAt: now,
          note: `Temporary suspension scheduled end date (${priorUntil}) reached.`,
        },
        { isAutomatic: true }
      );
      reinstatedCount += 1;
    } catch (err) {
      logger.error({
        err,
        clientId: client._id,
        msg: 'Failed to auto-reinstate client',
      });
    }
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

