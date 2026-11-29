import mongoose from 'mongoose';
import { PaymentModel, type PaymentDocument } from './payment.model.js';
import { ClientModel } from '../clients/client.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { WalletTransactionModel } from '../wallet/wallet.model.js';
import { LedgerEntryModel } from '../ledger/ledger.model.js';
import { AppError } from '../../core/errors/app-error.js';
import {
  PaymentStatus,
  LedgerEntryType,
  WalletTransactionType,
  determineDueStatus,
  add,
  sub,
} from '@cabledesk/shared';
import { createAuditLog } from '../audit/audit.service.js';

export class VoidService {
  async voidPayment(paymentId: string, voidReason: string, actorId: string): Promise<PaymentDocument> {
    if (!voidReason || voidReason.trim().length < 3) {
      throw new AppError(400, 'REASON_REQUIRED', 'A valid void reason is required');
    }

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const payment = await PaymentModel.findById(paymentId).session(session);
      if (!payment) {
        throw new AppError(404, 'NOT_FOUND', 'Payment not found');
      }

      if (payment.status === PaymentStatus.VOIDED) {
        throw new AppError(400, 'ALREADY_VOIDED', 'Payment has already been voided');
      }

      const client = await ClientModel.findById(payment.clientId).session(session);
      if (!client) {
        throw new AppError(404, 'NOT_FOUND', 'Client not found');
      }

      let totalDuesRestored = 0;

      // 1. Revert each allocation
      for (const alloc of payment.allocations) {
        const due = await MonthlyDueModel.findById(alloc.monthlyDueId).session(session);
        if (due) {
          due.paidAmountMinor = sub(due.paidAmountMinor, alloc.amountMinor);
          due.status = determineDueStatus(due.billedAmountMinor, due.paidAmountMinor, due.waivedAmountMinor);
          await due.save({ session });

          totalDuesRestored = add(totalDuesRestored, alloc.amountMinor);

          // Ledger: Reversal of dues payment
          await LedgerEntryModel.create(
            [
              {
                clientId: client._id,
                entryType: LedgerEntryType.REVERSAL,
                debitMinor: alloc.amountMinor,
                creditMinor: 0,
                refPaymentId: payment._id,
                refMonthlyDueId: due._id,
                description: `Reversal of payment ${payment.receiptNo} applied to ${due.year}-${due.month}`,
                occurredAt: new Date(),
                createdBy: new mongoose.Types.ObjectId(actorId),
              },
            ],
            { session }
          );
        }
      }

      // 2. Revert wallet credit if any
      if (payment.walletCreditedMinor > 0) {
        const newWalletBalance = sub(client.walletBalanceMinor, payment.walletCreditedMinor);
        if (newWalletBalance < 0) {
          throw new AppError(
            400,
            'INSUFFICIENT_WALLET_BALANCE',
            'Cannot void payment because credited wallet funds have already been utilized'
          );
        }

        const [walletTx] = await WalletTransactionModel.create(
          [
            {
              clientId: client._id,
              type: WalletTransactionType.REVERSAL,
              amountMinor: payment.walletCreditedMinor,
              direction: 'OUT',
              balanceAfterMinor: newWalletBalance,
              refPaymentId: payment._id,
              note: `Reversal of excess payment from ${payment.receiptNo}: ${voidReason}`,
              createdBy: new mongoose.Types.ObjectId(actorId),
            },
          ],
          { session }
        );

        await LedgerEntryModel.create(
          [
            {
              clientId: client._id,
              entryType: LedgerEntryType.REVERSAL,
              debitMinor: payment.walletCreditedMinor,
              creditMinor: 0,
              refPaymentId: payment._id,
              refWalletTxId: walletTx?._id,
              description: `Reversal of wallet credit from ${payment.receiptNo}`,
              occurredAt: new Date(),
              createdBy: new mongoose.Types.ObjectId(actorId),
            },
          ],
          { session }
        );

        client.walletBalanceMinor = newWalletBalance;
      }

      // 3. Restore Client denormalized balances
      client.outstandingBalanceMinor = add(client.outstandingBalanceMinor, totalDuesRestored);
      await client.save({ session });

      // 4. Mark payment as voided
      payment.status = PaymentStatus.VOIDED;
      payment.voidedBy = new mongoose.Types.ObjectId(actorId);
      payment.voidReason = voidReason;
      payment.voidedAt = new Date();
      await payment.save({ session });

      // 5. Audit Log
      await createAuditLog({
        actorId,
        action: 'collections:void',
        entity: 'Payment',
        entityId: payment._id.toString(),
        before: { status: PaymentStatus.POSTED },
        after: { status: PaymentStatus.VOIDED, voidReason },
      });

      await session.commitTransaction();
      return payment;
    } catch (err) {
      await session.abortTransaction();
      throw err;
    } finally {
      await session.endSession();
    }
  }
}

export const voidService = new VoidService();

