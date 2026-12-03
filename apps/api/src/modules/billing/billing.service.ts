import type { ClientSession, Types } from 'mongoose';
import { ClientModel, type ClientDocument } from '../clients/client.model.js';
import { findSuspensionForMonth } from '../clients/suspension.utils.js';
import { MonthlyDueModel, type MonthlyDueDocument } from '../dues/due.model.js';
import { LedgerEntryModel } from '../ledger/ledger.model.js';
import { WalletTransactionModel } from '../wallet/wallet.model.js';
import { getSettings } from '../settings/setting.model.js';
import {
  MonthlyDueStatus,
  LedgerEntryType,
  WalletTransactionType,
  ClientStatus,
  ProrationMode,
  ServiceType,
  assertMinorUnit,
  add,
  sub,
  applyWalletToDue,
} from '@cabledesk/shared';
import { logger } from '../../config/logger.js';

export class BillingService {
  /**
   * Calculates monthly due amount, handling proration if applicable.
   */
  calculateDueAmount(
    monthlyAmountMinor: number,
    isFirstMonth: boolean,
    activationDate: Date,
    year: number,
    month: number,
    prorationMode: ProrationMode
  ): number {
    assertMinorUnit(monthlyAmountMinor, 'monthlyAmountMinor');
    if (!isFirstMonth || prorationMode === ProrationMode.FULL_MONTH) {
      return monthlyAmountMinor;
    }

    // Daily Pro-rata calculation
    const daysInMonth = new Date(year, month, 0).getDate();
    const activeDay = activationDate.getDate();
    const remainingDays = Math.max(1, daysInMonth - activeDay + 1);
    const proratedMinor = Math.round((monthlyAmountMinor / daysInMonth) * remainingDays);
    return proratedMinor;
  }

  /**
   * Ensures all monthly dues exist up to the given year and month for a client.
   * If any months were missed, generates them in chronological order.
   */
  async ensureDuesUpTo(
    client: ClientDocument,
    targetYear: number,
    targetMonth: number,
    actorId?: Types.ObjectId,
    session?: ClientSession
  ): Promise<MonthlyDueDocument[]> {
    const settings = await getSettings();
    const startYear = client.billingStartMonth.year;
    const startMonth = client.billingStartMonth.month;

    const startTotalMonths = startYear * 12 + startMonth;
    const targetTotalMonths = targetYear * 12 + targetMonth;

    if (targetTotalMonths < startTotalMonths) {
      return [];
    }

    const createdDues: MonthlyDueDocument[] = [];

    for (let m = startTotalMonths; m <= targetTotalMonths; m++) {
      const year = Math.floor((m - 1) / 12);
      const month = ((m - 1) % 12) + 1;

      // Check if due already exists
      const existing = await MonthlyDueModel.findOne(
        { clientId: client._id, year, month },
        null,
        { session }
      );

      if (existing) {
        continue;
      }

      // Check suspension rule: skip both active and historical suspension months when pauseBillingOnSuspension is enabled
      if (
        settings.pauseBillingOnSuspension &&
        findSuspensionForMonth(client, year, month, { timeZone: settings.timezone })
      ) {
        // Skip billing during suspended month (never back-bill suspended periods)
        continue;
      }

      const isFirstMonth = m === startTotalMonths;
      const billedMinor = this.calculateDueAmount(
        client.monthlyAmountMinor,
        isFirstMonth,
        client.activationDate,
        year,
        month,
        settings.prorationMode
      );

      // Due date calculation
      const dueDate = new Date(year, month - 1, settings.dueDay, 23, 59, 59);

      // Plan snapshots
      const planSnapshot = client.subscriptions
        .filter((s) => s.isActive)
        .map((s) => ({
          serviceType: s.serviceType,
          providerId: s.providerId,
          planId: s.planId || undefined,
          planName:
            s.planName ||
            (s.serviceType === ServiceType.CABLE_TV
              ? 'Cable TV Subscription'
              : s.serviceType === ServiceType.INTERNET
              ? 'Broadband Internet Subscription'
              : 'Cable & Broadband Combo'),
          amountMinor: s.planAmountSnapshotMinor,
        }));

      // Create due
      const [due] = await MonthlyDueModel.create(
        [
          {
            clientId: client._id,
            year,
            month,
            billedAmountMinor: billedMinor,
            paidAmountMinor: 0,
            waivedAmountMinor: 0,
            status: MonthlyDueStatus.UNPAID,
            dueDate,
            planSnapshot,
          },
        ],
        { session }
      );

      if (!due) continue;

      // Ledger: CHARGE entry
      await LedgerEntryModel.create(
        [
          {
            clientId: client._id,
            entryType: LedgerEntryType.CHARGE,
            debitMinor: billedMinor,
            creditMinor: 0,
            refMonthlyDueId: due._id,
            description: `Monthly subscription charge for ${year}-${month.toString().padStart(2, '0')}`,
            occurredAt: new Date(year, month - 1, settings.billingDay),
            createdBy: actorId || client.assignedAgentId || client._id,
          },
        ],
        { session }
      );

      // Update client outstanding
      client.outstandingBalanceMinor = add(client.outstandingBalanceMinor, billedMinor);

      // Auto-apply wallet if enabled and wallet has balance
      if (settings.autoApplyWallet && client.walletBalanceMinor > 0) {
        const walletResult = applyWalletToDue(
          {
            id: due._id.toString(),
            year: due.year,
            month: due.month,
            billedMinor: due.billedAmountMinor,
            paidMinor: due.paidAmountMinor,
            waivedMinor: due.waivedAmountMinor,
          },
          client.walletBalanceMinor
        );

        if (walletResult.appliedMinor > 0) {
          due.paidAmountMinor = walletResult.newPaidMinor;
          due.status = walletResult.statusAfter;
          await due.save({ session });

          // Wallet transaction
          const [walletTx] = await WalletTransactionModel.create(
            [
              {
                clientId: client._id,
                type: WalletTransactionType.DEBIT_APPLIED_TO_DUE,
                amountMinor: walletResult.appliedMinor,
                direction: 'OUT',
                balanceAfterMinor: walletResult.walletBalanceAfterMinor,
                refMonthlyDueId: due._id,
                note: `Auto-applied wallet balance to ${year}-${month} bill`,
                createdBy: actorId || client._id,
              },
            ],
            { session }
          );

          // Ledger entry: WALLET_OUT
          await LedgerEntryModel.create(
            [
              {
                clientId: client._id,
                entryType: LedgerEntryType.WALLET_OUT,
                debitMinor: 0,
                creditMinor: walletResult.appliedMinor,
                refMonthlyDueId: due._id,
                refWalletTxId: walletTx?._id,
                description: `Applied wallet to bill ${year}-${month}`,
                occurredAt: new Date(),
                createdBy: actorId || client._id,
              },
            ],
            { session }
          );

          client.walletBalanceMinor = walletResult.walletBalanceAfterMinor;
          client.outstandingBalanceMinor = sub(client.outstandingBalanceMinor, walletResult.appliedMinor);
        }
      }

      await client.save({ session });
      createdDues.push(due);
    }

    return createdDues;
  }

  /**
   * Generates monthly bills for all active clients for the current month.
   */
  async runMonthlyBilling(now: Date = new Date()): Promise<number> {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    logger.info({ msg: `Running monthly billing generator for ${year}-${month}` });

    const activeClients = await ClientModel.find({
      status: ClientStatus.ACTIVE,
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    });

    let count = 0;
    for (const client of activeClients) {
      try {
        await this.ensureDuesUpTo(client, year, month);
        count++;
      } catch (err) {
        logger.error({ err, clientId: client._id, msg: 'Error generating bill for client' });
      }
    }

    logger.info({ msg: `Monthly billing completed. Generated for ${count} clients.` });
    return count;
  }
}

export const billingService = new BillingService();

