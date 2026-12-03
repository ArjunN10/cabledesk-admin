import mongoose from 'mongoose';
import { ClientModel } from '../clients/client.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { PaymentModel, type PaymentDocument } from './payment.model.js';
import { WalletTransactionModel } from '../wallet/wallet.model.js';
import { LedgerEntryModel } from '../ledger/ledger.model.js';
import { getNextSequence, formatReceiptNo } from '../counters/counter.model.js';
import { billingService } from '../billing/billing.service.js';
import { AppError } from '../../core/errors/app-error.js';
import {
  calculateAllocation,
  assertMinorUnit,
  add,
  sub,
  format,
  type PaymentMethod,
  PaymentStatus,
  PaymentSource,
  WalletTransactionType,
  LedgerEntryType,
  ClientStatus,
  CollectionType,
  UserRole,
  type AllocationPreview,
} from '@cabledesk/shared';
import { createAuditLog } from '../audit/audit.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { UserModel } from '../users/user.model.js';

export interface CollectPaymentInput {
  clientId: string;
  amountReceivedMinor: number;
  method: PaymentMethod;
  referenceNo?: string;
  targetMonth: {
    year: number;
    month: number;
  };
  remarks?: string;
  idempotencyKey: string;
  source?: PaymentSource;
}

export interface CollectionResult {
  payment: PaymentDocument;
  preview: AllocationPreview;
  remainingOutstandingMinor: number;
  clientMonthlyAmountMinor: number;
  receiptShareText: string;
  whatsAppUrl?: string;
}

export class PaymentService {
  /**
   * Previews payment allocation before confirmation.
   */
  async getCollectionPreview(
    clientId: string,
    amountReceivedMinor: number,
    targetYear: number,
    targetMonth: number,
    actorId?: string,
    actorRole?: UserRole
  ): Promise<AllocationPreview> {
    assertMinorUnit(amountReceivedMinor, 'amountReceivedMinor');

    const client = await ClientModel.findById(clientId);
    if (!client || client.deletedAt) {
      throw new AppError(404, 'NOT_FOUND', 'Client not found');
    }

    if (actorRole === UserRole.COLLECTION_AGENT) {
      if (client.collectionType === CollectionType.ONLINE) {
        throw new AppError(403, 'FORBIDDEN', 'Collection agents cannot collect payments for online-collection clients');
      }
      if (actorId && client.assignedAgentId?.toString() !== actorId) {
        throw new AppError(403, 'FORBIDDEN', 'Access denied: You are not the assigned collection agent for this client');
      }
    }

    // Ensure dues up to target month exist
    await billingService.ensureDuesUpTo(client, targetYear, targetMonth);

    // Fetch all outstanding dues sorted oldest first
    const dues = await MonthlyDueModel.find({
      clientId: client._id,
      status: { $ne: 'PAID' },
    }).sort({ year: 1, month: 1 });

    const duesForAlloc = dues.map((d) => ({
      id: d._id.toString(),
      year: d.year,
      month: d.month,
      billedMinor: d.billedAmountMinor,
      paidMinor: d.paidAmountMinor,
      waivedMinor: d.waivedAmountMinor,
    }));

    return calculateAllocation(
      duesForAlloc,
      amountReceivedMinor,
      targetYear,
      targetMonth,
      client.walletBalanceMinor
    );
  }

  /**
   * Posts payment inside a MongoDB ACID transaction with idempotency and optimistic locking.
   */
  async collectPayment(input: CollectPaymentInput, actorId: string, actorRole?: UserRole): Promise<CollectionResult> {
    assertMinorUnit(input.amountReceivedMinor, 'amountReceivedMinor');
    if (input.amountReceivedMinor <= 0) {
      throw new AppError(400, 'INVALID_AMOUNT', 'Amount received must be greater than zero');
    }

    // Idempotency check: Return existing payment if duplicate key
    const existingPayment = await PaymentModel.findOne({ idempotencyKey: input.idempotencyKey });
    if (existingPayment) {
      const client = await ClientModel.findById(existingPayment.clientId);
      return {
        payment: existingPayment,
        preview: {
          previousPendingMinor: 0,
          currentMonthDueMinor: 0,
          totalPayableMinor: 0,
          allocations: [],
          allocatedToDuesMinor: existingPayment.amountReceivedMinor - existingPayment.walletCreditedMinor,
          creditedToWalletMinor: existingPayment.walletCreditedMinor,
          remainingPendingMinor: client?.outstandingBalanceMinor || 0,
          walletBalanceAfterMinor: client?.walletBalanceMinor || 0,
        },
        remainingOutstandingMinor: client?.outstandingBalanceMinor || 0,
        clientMonthlyAmountMinor: client?.monthlyAmountMinor || 0,
        receiptShareText: this.generateReceiptText(
          existingPayment,
          client?.name || '',
          client?.clientCode || '',
          client?.phone,
          {
            address: client?.address,
            packageAmountMinor: client?.monthlyAmountMinor,
            outstandingBalanceMinor: client?.outstandingBalanceMinor,
          }
        ),
      };
    }

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      // 1. Fetch client
      const client = await ClientModel.findById(input.clientId).session(session);
      if (!client || client.deletedAt) {
        throw new AppError(404, 'NOT_FOUND', 'Client not found');
      }

      if (actorRole === UserRole.COLLECTION_AGENT) {
        if (client.collectionType === CollectionType.ONLINE) {
          throw new AppError(403, 'FORBIDDEN', 'Collection agents cannot collect payments for online-collection clients');
        }
        if (client.assignedAgentId?.toString() !== actorId) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied: You are not the assigned collection agent for this client');
        }
      }

      if (client.status === ClientStatus.SUSPENDED_PERMANENT) {
        throw new AppError(403, 'CLIENT_SUSPENDED', 'Cannot collect payment for permanently suspended client');
      }

      // 2. Ensure dues exist up to target month
      await billingService.ensureDuesUpTo(
        client,
        input.targetMonth.year,
        input.targetMonth.month,
        new mongoose.Types.ObjectId(actorId),
        session
      );

      // 3. Fetch outstanding dues
      const dues = await MonthlyDueModel.find({
        clientId: client._id,
        status: { $ne: 'PAID' },
      })
        .sort({ year: 1, month: 1 })
        .session(session);

      const duesForAlloc = dues.map((d) => ({
        id: d._id.toString(),
        year: d.year,
        month: d.month,
        billedMinor: d.billedAmountMinor,
        paidMinor: d.paidAmountMinor,
        waivedMinor: d.waivedAmountMinor,
      }));

      // 4. Calculate exact allocation
      const preview = calculateAllocation(
        duesForAlloc,
        input.amountReceivedMinor,
        input.targetMonth.year,
        input.targetMonth.month,
        client.walletBalanceMinor
      );

      // 5. Update Monthly Dues
      const allocationsRecord: Array<{
        monthlyDueId: mongoose.Types.ObjectId;
        year: number;
        month: number;
        amountMinor: number;
      }> = [];

      for (const alloc of preview.allocations) {
        if (alloc.allocatedMinor > 0) {
          const dueDoc = dues.find((d) => d._id.toString() === alloc.dueId);
          if (dueDoc) {
            dueDoc.paidAmountMinor = add(dueDoc.paidAmountMinor, alloc.allocatedMinor);
            dueDoc.status = alloc.statusAfter;
            await dueDoc.save({ session });

            allocationsRecord.push({
              monthlyDueId: dueDoc._id,
              year: dueDoc.year,
              month: dueDoc.month,
              amountMinor: alloc.allocatedMinor,
            });
          }
        }
      }

      // 6. Generate receipt number
      const seq = await getNextSequence('receiptNo', session);
      const receiptNo = formatReceiptNo(seq);

      // 7. Create Payment record
      const [payment] = await PaymentModel.create(
        [
          {
            receiptNo,
            clientId: client._id,
            agentId: new mongoose.Types.ObjectId(actorId),
            amountReceivedMinor: input.amountReceivedMinor,
            method: input.method,
            referenceNo: input.referenceNo,
            targetMonth: input.targetMonth,
            remarks: input.remarks,
            allocations: allocationsRecord,
            walletCreditedMinor: preview.creditedToWalletMinor,
            walletUsedMinor: 0,
            status: PaymentStatus.POSTED,
            idempotencyKey: input.idempotencyKey,
            source: input.source || PaymentSource.WEB,
            collectedAt: new Date(),
          },
        ],
        { session }
      );

      if (!payment) {
        throw new AppError(500, 'PAYMENT_FAILED', 'Failed to record payment');
      }

      // 8. Ledger: PAYMENT entry
      if (preview.allocatedToDuesMinor > 0) {
        await LedgerEntryModel.create(
          [
            {
              clientId: client._id,
              entryType: LedgerEntryType.PAYMENT,
              debitMinor: 0,
              creditMinor: preview.allocatedToDuesMinor,
              refPaymentId: payment._id,
              description: `Payment collection ${receiptNo} for subscription dues`,
              occurredAt: payment.collectedAt,
              createdBy: new mongoose.Types.ObjectId(actorId),
            },
          ],
          { session }
        );
      }

      // 9. If extra money credited to wallet
      if (preview.creditedToWalletMinor > 0) {
        const [walletTx] = await WalletTransactionModel.create(
          [
            {
              clientId: client._id,
              type: WalletTransactionType.CREDIT_EXTRA_PAYMENT,
              amountMinor: preview.creditedToWalletMinor,
              direction: 'IN',
              balanceAfterMinor: preview.walletBalanceAfterMinor,
              refPaymentId: payment._id,
              note: `Excess payment from receipt ${receiptNo}`,
              createdBy: new mongoose.Types.ObjectId(actorId),
            },
          ],
          { session }
        );

        await LedgerEntryModel.create(
          [
            {
              clientId: client._id,
              entryType: LedgerEntryType.WALLET_IN,
              debitMinor: 0,
              creditMinor: preview.creditedToWalletMinor,
              refPaymentId: payment._id,
              refWalletTxId: walletTx?._id,
              description: `Excess payment credited to wallet from receipt ${receiptNo}`,
              occurredAt: payment.collectedAt,
              createdBy: new mongoose.Types.ObjectId(actorId),
            },
          ],
          { session }
        );
      }

      // 10. Update Client denormalised balances
      client.walletBalanceMinor = preview.walletBalanceAfterMinor;
      client.outstandingBalanceMinor = sub(client.outstandingBalanceMinor, preview.allocatedToDuesMinor);
      await client.save({ session });

      // 11. Audit Log
      await createAuditLog({
        actorId,
        action: 'collections:create',
        entity: 'Payment',
        entityId: payment._id.toString(),
        after: {
          receiptNo,
          amountReceivedMinor: payment.amountReceivedMinor,
          clientId: client._id.toString(),
        },
      });

      await session.commitTransaction();

      // Notify Super Admin when excess collected amount is credited to client wallet
      if (preview.creditedToWalletMinor > 0) {
        try {
          const collector = await UserModel.findById(actorId).select('name role').lean();
          const byAgent = collector?.role === UserRole.COLLECTION_AGENT;
          await notificationService.createNotification({
            recipientRole: UserRole.SUPER_ADMIN,
            title: byAgent
              ? `Wallet Excess Credited by ${collector?.name || 'Agent'}`
              : `Excess Payment Added to Client Wallet`,
            message: `${collector?.name || 'Staff'} collected ${format(input.amountReceivedMinor)} from ${client.name} (${client.clientCode}) via ${receiptNo}. Excess of ${format(preview.creditedToWalletMinor)} added to wallet (New wallet balance: ${format(preview.walletBalanceAfterMinor)}).`,
            type: 'WALLET_CREDIT',
            severity: 'SUCCESS',
            metadata: {
              clientId: client._id.toString(),
              clientCode: client.clientCode,
              clientName: client.name,
              paymentId: payment._id.toString(),
              receiptNo,
              collectedAmountMinor: input.amountReceivedMinor,
              creditedToWalletMinor: preview.creditedToWalletMinor,
              walletBalanceAfterMinor: preview.walletBalanceAfterMinor,
              actorId: actorId.toString(),
              agentName: collector?.name || 'Staff',
              actorRole: collector?.role,
            },
          });
        } catch {
          // Non-fatal: payment transaction is already committed cleanly
        }
      }

      const actorUser = await UserModel.findById(actorId).select('name role').lean();
      const collectedByLabel =
        actorUser?.role === UserRole.SUPER_ADMIN || actorRole === UserRole.SUPER_ADMIN
          ? 'Admin'
          : actorUser?.name || 'Staff';

      const receiptText = this.generateReceiptText(
        payment,
        client.name,
        client.clientCode,
        client.phone,
        {
          address: client.address,
          packageAmountMinor: client.monthlyAmountMinor,
          outstandingBalanceMinor: client.outstandingBalanceMinor,
          collectedByLabel,
        }
      );
      const whatsAppUrl = client.phone ? `https://wa.me/${client.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(receiptText)}` : undefined;

      return {
        payment,
        preview,
        remainingOutstandingMinor: client.outstandingBalanceMinor,
        clientMonthlyAmountMinor: client.monthlyAmountMinor,
        receiptShareText: receiptText,
        whatsAppUrl,
      };
    } catch (err) {
      await session.abortTransaction();
      throw err;
    } finally {
      await session.endSession();
    }
  }

  generateReceiptText(
    payment: PaymentDocument,
    clientName: string,
    clientCode: string,
    _phone?: string,
    extra?: {
      address?: string;
      packageAmountMinor?: number;
      outstandingBalanceMinor?: number;
      businessName?: string;
      collectedByLabel?: string;
    }
  ): string {
    const formattedAmount = format(payment.amountReceivedMinor);
    const dateStr = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(payment.collectedAt));
    const pkgMinor = extra?.packageAmountMinor ?? 0;
    const remDueMinor = Math.max(0, extra?.outstandingBalanceMinor ?? 0);
    const targetM = payment.targetMonth?.month || new Date(payment.collectedAt).getMonth() + 1;
    const targetY = payment.targetMonth?.year || new Date(payment.collectedAt).getFullYear();
    const nextM = targetM === 12 ? 1 : targetM + 1;
    const nextY = targetM === 12 ? targetY + 1 : targetY;
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const nextMonthPayable = remDueMinor > 0 ? add(pkgMinor, remDueMinor) : pkgMinor;
    const brandName = extra?.businessName || 'Digital Cable Vision';

    const lines = [
      `*${brandName} — Official Payment Invoice*`,
      `Invoice / Receipt No: ${payment.receiptNo}`,
      `Date Paid: ${dateStr}`,
      `Client: ${clientName} (${clientCode})`,
      extra?.address ? `Address: ${extra.address}` : undefined,
      pkgMinor > 0 ? `Package Amount: ${format(pkgMinor)}/mo` : undefined,
      `Paid Cycle: ${monthNames[targetM - 1]} ${targetY}`,
      `Amount Paid: ${formattedAmount}`,
      `Payment Method: ${payment.method}${payment.referenceNo ? ` (Ref: ${payment.referenceNo})` : ''}`,
      extra?.collectedByLabel ? `Collected By: ${extra.collectedByLabel}` : undefined,
      `Pending / Overdue Due: ${remDueMinor > 0 ? format(remDueMinor) : '₹0.00 (Settled)'}`,
      pkgMinor > 0
        ? `Next Month (${monthNames[nextM - 1]} ${nextY}) Payable: ${format(nextMonthPayable)}`
        : undefined,
      `Status: Paid & Verified`,
      `Thank you for choosing ${brandName}!`,
    ];
    return lines.filter((l): l is string => Boolean(l)).join('\n');
  }
}

export const paymentService = new PaymentService();

