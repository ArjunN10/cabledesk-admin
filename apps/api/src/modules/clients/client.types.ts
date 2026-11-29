import type { Types } from 'mongoose';
import type { ClientStatus, SuspensionType, ServiceType, PaymentMethod, CollectionType } from '@cabledesk/shared';
import type { IClient, ISubscription, ISuspension, IClientRemark, ICollectionEditUnlock } from './client.model.js';

export type { IClient, ISubscription, ISuspension, IClientRemark, ICollectionEditUnlock };

export interface CreateClientSubscriptionInput {
  serviceType: ServiceType;
  providerId: string;
  planId?: string;
  amountMinor?: number;
  planName?: string;
  boxNumber?: string;
  macId?: string;
  additionalProviderIds?: string[];
  startedAt?: Date;
}

export interface CreateClientInput {
  name: string;
  address: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  macId?: string;
  additionalProviderIds?: string[];
  collectionType?: CollectionType;
  assignedAgentId?: string;
  activationDate?: string | Date;
  billingStartMonth?: {
    year: number;
    month: number;
  };
  monthlyAmountMinor?: number;
  subscriptions: CreateClientSubscriptionInput[];
  notes?: string;
  initialPaymentMinor?: number;
  initialPaymentMethod?: PaymentMethod;
  initialPaymentNote?: string;
  initialWalletTopupMinor?: number;
}

export interface UpdateClientInput {
  name?: string;
  address?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  collectionType?: CollectionType;
  assignedAgentId?: string | null;
  notes?: string;
  monthlyAmountMinor?: number;
  macId?: string;
  additionalProviderIds?: string[];
  subscriptions?: CreateClientSubscriptionInput[];
}

export interface SuspendClientInput {
  type: SuspensionType;
  reason: string;
  from?: Date;
  until?: Date;
  confirmationName?: string;
}

export interface AddRemarkInput {
  text: string;
}

export interface ClientListFilters {
  q?: string;
  status?: ClientStatus;
  collectionType?: CollectionType;
  assignedAgentId?: string;
  paymentState?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  scopedAgentId?: Types.ObjectId;
}

export interface MonthGridItem {
  month: number;
  monthName: string;
  status:
    | 'PAID'
    | 'PARTIAL'
    | 'UNPAID'
    | 'WAIVED'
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
    };
  };
  recentPayments: unknown[];
  recentLedgerEntries: unknown[];
  recentWalletTransactions: unknown[];
}

