import type { Types } from 'mongoose';
import type { ClientStatus, SuspensionType, ServiceType, PaymentMethod, CollectionType } from '@cabledesk/shared';
import type {
  IClient,
  ISubscription,
  ISuspension,
  ISuspensionHistory,
  IClientRemark,
  ICollectionEditUnlock,
} from './client.model.js';

export type {
  IClient,
  ISubscription,
  ISuspension,
  ISuspensionHistory,
  IClientRemark,
  ICollectionEditUnlock,
};

export interface CreateClientSubscriptionInput {
  serviceType: ServiceType;
  providerId: string;
  planId?: string | null;
  amountMinor?: number;
  planName?: string | null;
  boxNumber?: string | null;
  macId?: string | null;
  additionalProviderIds?: string[] | null;
  startedAt?: Date | null;
}

export interface CreateClientInput {
  name: string;
  address: string;
  phone: string;
  whatsapp?: string | null;
  email?: string | null;
  macId?: string | null;
  additionalProviderIds?: string[] | null;
  collectionType?: CollectionType;
  assignedAgentId?: string | null;
  activationDate?: string | Date | null;
  billingStartMonth?: {
    year: number;
    month: number;
  };
  monthlyAmountMinor?: number;
  subscriptions: CreateClientSubscriptionInput[];
  notes?: string | null;
  initialPaymentMinor?: number;
  initialPaymentMethod?: PaymentMethod;
  initialPaymentNote?: string | null;
  initialWalletTopupMinor?: number;
}

export interface UpdateClientInput {
  name?: string;
  address?: string;
  phone?: string;
  whatsapp?: string | null;
  email?: string | null;
  collectionType?: CollectionType;
  assignedAgentId?: string | null;
  notes?: string | null;
  monthlyAmountMinor?: number;
  macId?: string | null;
  additionalProviderIds?: string[] | null;
  subscriptions?: CreateClientSubscriptionInput[];
}

export interface SuspendClientInput {
  type: SuspensionType;
  reason: string;
  from?: Date;
  until?: Date;
  confirmationName?: string;
}

export interface ReinstateClientInput {
  resumedAt?: Date;
  note?: string;
}

export interface AddRemarkInput {
  text: string;
}

export type ClientSortField =
  | 'name'
  | 'clientCode'
  | 'outstandingBalanceMinor'
  | 'monthlyAmountMinor'
  | 'walletBalanceMinor'
  | 'createdAt'
  | 'activationDate'
  | 'periodCollectedMinor'
  | 'lastCollectedAt';

export interface ClientListFilters {
  q?: string;
  status?: ClientStatus;
  serviceType?: ServiceType;
  collectionType?: CollectionType;
  assignedAgentId?: string | null;
  paymentState?: 'ALL' | 'DUE' | 'PAID' | 'WALLET';
  collectionFrom?: string;
  collectionTo?: string;
  page?: number;
  limit?: number;
  sortBy?: ClientSortField;
  sortOrder?: 'asc' | 'desc';
  scopedAgentId?: Types.ObjectId;
}

export interface ClientListSummary {
  periodCollectedTotalMinor: number;
  periodPaymentsTotalCount: number;
  dateFilterActive: boolean;
}

export interface MonthGridSuspensionInfo {
  type: SuspensionType;
  reason: string;
  from: Date;
  until?: Date;
  resumedAt?: Date;
}

export interface MonthGridItem {
  month: number;
  monthName: string;
  status:
    | 'PAID'
    | 'PARTIAL'
    | 'UNPAID'
    | 'WAIVED'
    | 'SUSPENDED'
    | 'UPCOMING'
    | 'FUTURE'
    | 'NOT_ACTIVE'
    | 'UNBILLED';
  statusLabel?: string;
  note?: string;
  billedMinor: number;
  paidMinor: number;
  waivedMinor: number;
  outstandingMinor: number;
  dueDate?: Date;
  paidDate?: Date;
  collectedBy?: string;
  walletUsedMinor?: number;
  walletCreditedMinor?: number;
  isCurrentMonth?: boolean;
  isBeforeActivation?: boolean;
  isFuture?: boolean;
  suspensionInfo?: MonthGridSuspensionInfo;
}

export interface Client360View {
  client: IClient & { _id: Types.ObjectId };
  calendarGrid: {
    year: number;
    months: MonthGridItem[];
    yearSummary: {
      totalBilledMinor: number;
      totalPaidMinor: number;
      totalWaivedMinor: number;
      totalOutstandingMinor: number;
      collectionRatePercent?: number;
      activeMonthsCount?: number;
      settledMonthsCount?: number;
      pendingMonthsCount?: number;
      preActiveMonthsCount?: number;
      upcomingMonthsCount?: number;
      suspendedMonthsCount?: number;
    };
  };
  recentPayments: unknown[];
  recentLedgerEntries: unknown[];
  recentWalletTransactions: unknown[];
}

