import type { LedgerEntryType, WalletTransactionType, PaymentMethod } from '@cabledesk/shared';

export interface LedgerQueryFilters {
  clientId?: string;
  entryType?: LedgerEntryType;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}

export interface WalletQueryFilters {
  clientId?: string;
  type?: WalletTransactionType;
  direction?: 'IN' | 'OUT';
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}

export interface CashBookQueryFilters {
  startDate?: Date;
  endDate?: Date;
  agentId?: string;
}

export interface CashBookDayEntry {
  date: string;
  collectionsCount: number;
  byMethod: Record<PaymentMethod, number>;
  totalCollectedMinor: number;
}

export interface CashBookSummary {
  days: CashBookDayEntry[];
  totalCollectedMinor: number;
  totalReceiptsCount: number;
  methodTotals: Record<PaymentMethod, number>;
}

export interface CollectionVsBilledSummary {
  period: string;
  totalBilledMinor: number;
  totalCollectedMinor: number;
  totalWaivedMinor: number;
  outstandingBalanceMinor: number;
  collectionRatePercentage: number;
}

