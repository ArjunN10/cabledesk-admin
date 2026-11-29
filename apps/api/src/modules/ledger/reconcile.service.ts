import { ClientModel } from '../clients/client.model.js';
import { LedgerEntryModel } from './ledger.model.js';
import { logger } from '../../config/logger.js';
import { sub } from '@cabledesk/shared';

export interface ReconciliationReport {
  totalClientsChecked: number;
  mismatchesFound: number;
  details: Array<{
    clientId: string;
    clientCode: string;
    expectedNetMinor: number;
    actualNetMinor: number;
    differenceMinor: number;
  }>;
}

export class ReconcileService {
  /**
   * Verifies the financial invariant for every client:
   * sum(ledger debits) - sum(ledger credits) === client.outstandingBalanceMinor - client.walletBalanceMinor
   */
  async reconcileAllClients(): Promise<ReconciliationReport> {
    const clients = await ClientModel.find({ deletedAt: { $exists: false } });
    const mismatches: ReconciliationReport['details'] = [];

    for (const client of clients) {
      interface LedgerSummary {
        totalDebit: number;
        totalCredit: number;
      }
      const ledgerSummary = await LedgerEntryModel.aggregate<LedgerSummary>([
        { $match: { clientId: client._id } },
        {
          $group: {
            _id: null,
            totalDebit: { $sum: '$debitMinor' },
            totalCredit: { $sum: '$creditMinor' },
          },
        },
      ]);

      const totalDebit: number = ledgerSummary[0]?.totalDebit || 0;
      const totalCredit: number = ledgerSummary[0]?.totalCredit || 0;
      const expectedNetMinor = totalDebit - totalCredit;

      const actualNetMinor = sub(client.outstandingBalanceMinor, client.walletBalanceMinor);

      if (expectedNetMinor !== actualNetMinor) {
        logger.error({
          msg: `Reconciliation MISMATCH detected for client ${client.clientCode}`,
          clientId: client._id,
          expectedNetMinor,
          actualNetMinor,
          difference: expectedNetMinor - actualNetMinor,
        });

        mismatches.push({
          clientId: client._id.toString(),
          clientCode: client.clientCode,
          expectedNetMinor,
          actualNetMinor,
          differenceMinor: expectedNetMinor - actualNetMinor,
        });
      }
    }

    return {
      totalClientsChecked: clients.length,
      mismatchesFound: mismatches.length,
      details: mismatches,
    };
  }
}

export const reconcileService = new ReconcileService();

