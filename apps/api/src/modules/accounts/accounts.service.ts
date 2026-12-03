import { Types, type FilterQuery } from 'mongoose';
import { LedgerEntryModel, type LedgerEntryDocument } from '../ledger/ledger.model.js';
import { WalletTransactionModel, type WalletTransactionDocument } from '../wallet/wallet.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { PaymentStatus, PaymentMethod, add } from '@cabledesk/shared';
import type {
  LedgerQueryFilters,
  WalletQueryFilters,
  CashBookQueryFilters,
  CashBookSummary,
  CashBookDayEntry,
  CollectionVsBilledSummary,
} from './accounts.types.js';

interface LedgerTotalsAgg {
  _id: null;
  totalDebitMinor: number;
  totalCreditMinor: number;
}

interface WalletTotalsAgg {
  _id: 'IN' | 'OUT';
  totalAmountMinor: number;
}

interface DueTotalsAgg {
  _id: null;
  totalBilledMinor: number;
  totalPaidMinor: number;
  totalWaivedMinor: number;
}

export interface LedgerStatementResult {
  entries: unknown[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  totalDebitMinor: number;
  totalCreditMinor: number;
}

export interface WalletStatementResult {
  transactions: unknown[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  totalInMinor: number;
  totalOutMinor: number;
}

export class AccountsService {
  async getLedgerStatement(filters: LedgerQueryFilters): Promise<LedgerStatementResult> {
    const query: FilterQuery<LedgerEntryDocument> = {};

    if (filters.clientId) {
      query.clientId = new Types.ObjectId(filters.clientId);
    }

    if (filters.entryType) {
      query.entryType = filters.entryType;
    }

    if (filters.startDate || filters.endDate) {
      const dateFilter: { $gte?: Date; $lte?: Date } = {};
      if (filters.startDate) dateFilter.$gte = new Date(filters.startDate);
      if (filters.endDate) dateFilter.$lte = new Date(filters.endDate);
      query.occurredAt = dateFilter;
    }

    const page = filters.page || 1;
    const limit = filters.limit || 25;
    const skip = (page - 1) * limit;

    const [entries, total, totalsAgg] = await Promise.all([
      LedgerEntryModel.find(query)
        .populate('clientId', 'name clientCode phone')
        .populate('createdBy', 'name role')
        .populate('refPaymentId', 'receiptNo paymentMethod')
        .sort({ occurredAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      LedgerEntryModel.countDocuments(query),
      LedgerEntryModel.aggregate<LedgerTotalsAgg>([
        { $match: query },
        {
          $group: {
            _id: null,
            totalDebitMinor: { $sum: '$debitMinor' },
            totalCreditMinor: { $sum: '$creditMinor' },
          },
        },
      ]),
    ]);

    const summary: LedgerTotalsAgg = totalsAgg[0] || {
      _id: null,
      totalDebitMinor: 0,
      totalCreditMinor: 0,
    };

    return {
      entries,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      totalDebitMinor: summary.totalDebitMinor,
      totalCreditMinor: summary.totalCreditMinor,
    };
  }

  async getWalletStatement(filters: WalletQueryFilters): Promise<WalletStatementResult> {
    const query: FilterQuery<WalletTransactionDocument> = {};

    if (filters.clientId) {
      query.clientId = new Types.ObjectId(filters.clientId);
    }

    if (filters.type) {
      query.type = filters.type;
    }

    if (filters.direction) {
      query.direction = filters.direction;
    }

    if (filters.startDate || filters.endDate) {
      const dateFilter: { $gte?: Date; $lte?: Date } = {};
      if (filters.startDate) dateFilter.$gte = new Date(filters.startDate);
      if (filters.endDate) dateFilter.$lte = new Date(filters.endDate);
      query.createdAt = dateFilter;
    }

    const page = filters.page || 1;
    const limit = filters.limit || 25;
    const skip = (page - 1) * limit;

    const [transactions, total, totalsAgg] = await Promise.all([
      WalletTransactionModel.find(query)
        .populate('clientId', 'name clientCode phone')
        .populate('createdBy', 'name role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      WalletTransactionModel.countDocuments(query),
      WalletTransactionModel.aggregate<WalletTotalsAgg>([
        { $match: query },
        {
          $group: {
            _id: '$direction',
            totalAmountMinor: { $sum: '$amountMinor' },
          },
        },
      ]),
    ]);

    let totalInMinor = 0;
    let totalOutMinor = 0;

    for (const item of totalsAgg) {
      if (item._id === 'IN') totalInMinor = item.totalAmountMinor;
      if (item._id === 'OUT') totalOutMinor = item.totalAmountMinor;
    }

    return {
      transactions,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
      totalInMinor,
      totalOutMinor,
    };
  }

  async getCashBook(filters: CashBookQueryFilters): Promise<CashBookSummary> {
    const match: Record<string, unknown> = {
      status: PaymentStatus.POSTED,
    };

    if (filters.agentId) {
      match['agentId'] = new Types.ObjectId(filters.agentId);
    }

    if (filters.startDate || filters.endDate) {
      const dateFilter: Record<string, Date> = {};
      if (filters.startDate) dateFilter['$gte'] = new Date(filters.startDate);
      if (filters.endDate) dateFilter['$lte'] = new Date(filters.endDate);
      match['collectedAt'] = dateFilter;
    }

    const payments = await PaymentModel.find(match).sort({ collectedAt: 1 }).lean();

    const daysMap = new Map<string, CashBookDayEntry>();
    const methodTotals: Record<PaymentMethod, number> = {
      [PaymentMethod.CASH]: 0,
      [PaymentMethod.UPI]: 0,
      [PaymentMethod.BANK]: 0,
      [PaymentMethod.CARD]: 0,
      [PaymentMethod.OTHER]: 0,
    };

    let totalCollectedMinor = 0;

    for (const p of payments) {
      const dateStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(p.collectedAt);
      let dayEntry = daysMap.get(dateStr);

      if (!dayEntry) {
        dayEntry = {
          date: dateStr,
          collectionsCount: 0,
          byMethod: {
            [PaymentMethod.CASH]: 0,
            [PaymentMethod.UPI]: 0,
            [PaymentMethod.BANK]: 0,
            [PaymentMethod.CARD]: 0,
            [PaymentMethod.OTHER]: 0,
          },
          totalCollectedMinor: 0,
        };
        daysMap.set(dateStr, dayEntry);
      }

      const method = p.method;
      dayEntry.collectionsCount += 1;
      dayEntry.byMethod[method] = add(dayEntry.byMethod[method] || 0, p.amountReceivedMinor);
      dayEntry.totalCollectedMinor = add(dayEntry.totalCollectedMinor, p.amountReceivedMinor);

      methodTotals[method] = add(methodTotals[method] || 0, p.amountReceivedMinor);
      totalCollectedMinor = add(totalCollectedMinor, p.amountReceivedMinor);
    }

    return {
      days: Array.from(daysMap.values()).reverse(),
      totalCollectedMinor,
      totalReceiptsCount: payments.length,
      methodTotals,
    };
  }

  async getCollectionVsBilled(year: number, month?: number): Promise<CollectionVsBilledSummary> {
    const match: Record<string, unknown> = { year };
    if (month) {
      match['month'] = month;
    }

    const agg = await MonthlyDueModel.aggregate<DueTotalsAgg>([
      { $match: match },
      {
        $group: {
          _id: null,
          totalBilledMinor: { $sum: '$billedAmountMinor' },
          totalPaidMinor: { $sum: '$paidAmountMinor' },
          totalWaivedMinor: { $sum: '$waivedAmountMinor' },
        },
      },
    ]);

    const res: DueTotalsAgg = agg[0] || {
      _id: null,
      totalBilledMinor: 0,
      totalPaidMinor: 0,
      totalWaivedMinor: 0,
    };
    const totalBilled = res.totalBilledMinor;
    const totalPaid = res.totalPaidMinor;
    const totalWaived = res.totalWaivedMinor;
    const outstanding = Math.max(0, totalBilled - (totalPaid + totalWaived));

    const collectionRate =
      totalBilled > 0
        ? Math.round(((totalPaid + totalWaived) / totalBilled) * 10000) / 100
        : 100;

    return {
      period: month ? `${year}-${month.toString().padStart(2, '0')}` : `${year}`,
      totalBilledMinor: totalBilled,
      totalCollectedMinor: totalPaid,
      totalWaivedMinor: totalWaived,
      outstandingBalanceMinor: outstanding,
      collectionRatePercentage: collectionRate,
    };
  }
}

export const accountsService = new AccountsService();
