import type { ServiceType, PaymentMethod, ClientStatus } from '@cabledesk/shared';

export type ReportPeriodType = 'DAILY' | 'MONTHLY' | 'YEARLY';

export interface MonthSummary {
  year: number;
  month: number;
  monthName: string;
  period: string;
  billedMinor: number;
  collectedMinor: number;
  waivedMinor: number;
  outstandingMinor: number;
  collectionRatePercentage: number;
  pendingAccountsCount: number;
}

export interface RevenueSummary {
  period: string;
  totalBilledMinor: number;
  totalCollectedMinor: number;
  totalWaivedMinor: number;
  totalOutstandingMinor: number;
  collectionRatePercentage: number;
  activeClientsCount: number;
  thisMonth?: MonthSummary;
}

export interface ServiceRevenueBreakdown {
  serviceType: ServiceType;
  activeSubscriptionsCount: number;
  billedMinor: number;
  collectedMinor: number;
}

export interface AreaRevenueBreakdown {
  areaId: string;
  areaName: string;
  areaCode: string;
  clientsCount: number;
  billedMinor: number;
  collectedMinor: number;
  pendingMinor: number;
  collectionRatePercentage: number;
}

export interface AgentRevenueBreakdown {
  agentId: string;
  agentName: string;
  assignedClientsCount: number;
  collectedMinor: number;
  receiptsCount: number;
}

export interface MonthTrendItem {
  month: number;
  monthName: string;
  billedMinor: number;
  collectedMinor: number;
}

export interface PeriodSnapshotMetrics {
  label: string;
  startDate: string;
  endDate: string;
  billedMinor: number;
  collectedMinor: number;
  duePaidMinor: number;
  waivedMinor: number;
  voidedMinor: number;
  voidedCount: number;
  outstandingPendingMinor: number;
  receiptsCount: number;
  walletInflowMinor: number;
  walletAppliedMinor: number;
  collectionRatePercentage: number;
}

export interface PeriodComparisonDeltas {
  billedDeltaMinor: number;
  billedDeltaPercent: number | null;
  collectedDeltaMinor: number;
  collectedDeltaPercent: number | null;
  waivedDeltaMinor: number;
  voidedDeltaMinor: number;
  receiptsDeltaCount: number;
  rateDeltaPoints: number;
  walletInflowDeltaMinor: number;
}

export interface ProfitLossAuditMetrics {
  potentialBilledMinor: number;
  grossBilledMinor: number;
  realizedCollectionsMinor: number;
  voidedReversalsMinor: number;
  voidedReceiptsCount: number;
  netCashRealizedMinor: number;
  waiversGrantedMinor: number;
  suspensionPausedMonthlyMinor: number;
  suspendedAccountsCount: number;
  billingStoppedAdjustmentsMinor: number;
  walletAdvanceFloatMinor: number;
  pendingReceivablesMinor: number;
  overdue61PlusExposureMinor: number;
  critical90PlusExposureMinor: number;
  collectionSurplusVsPrevPeriodMinor: number;
  collectionSurplusVsPrevPeriodPercent: number | null;
}

export interface ClientPortfolioAudit {
  totalClients: number;
  activeClients: number;
  suspendedTempClients: number;
  suspendedScheduledAutoCount: number;
  suspendedManualCount: number;
  suspendedPermClients: number;
  onlineCollectionClients: number;
  agentCollectionClients: number;
  settledClientsCount: number;
  pendingClientsCount: number;
  walletClientsCount: number;
  payingClientsInPeriodCount: number;
  activeMonthlyRecurringMinor: number;
  pausedMonthlyRecurringMinor: number;
  totalPortfolioOutstandingMinor: number;
  totalPortfolioWalletMinor: number;
  suspendedRoster: Array<{
    clientId: string;
    clientCode: string;
    name: string;
    status: ClientStatus;
    monthlyAmountMinor: number;
    outstandingBalanceMinor: number;
    suspendedFrom?: string;
    scheduledUntil?: string;
    reason?: string;
  }>;
}

export interface EnhancedServiceBreakdown {
  serviceType: ServiceType;
  label: string;
  activeClientsCount: number;
  suspendedClientsCount: number;
  monthlyPotentialMinor: number;
  billedMinor: number;
  collectedEstimateMinor: number;
}

export interface ProviderRevenueBreakdown {
  providerId: string;
  providerName: string;
  serviceType: ServiceType;
  activeClientsCount: number;
  suspendedClientsCount: number;
  monthlyValueMinor: number;
}

export interface AgentPerformanceBreakdown {
  agentId: string;
  agentName: string;
  assignedActiveCount: number;
  assignedSuspendedCount: number;
  assignedPendingMinor: number;
  collectedMinor: number;
  cashCollectedMinor: number;
  digitalCollectedMinor: number;
  receiptsCount: number;
  prevCollectedMinor: number;
}

export interface PaymentMethodComparison {
  method: PaymentMethod;
  currentMinor: number;
  currentCount: number;
  previousMinor: number;
  previousCount: number;
  deltaMinor: number;
}

export interface YearlyMonthCrossMatch {
  month: number;
  monthName: string;
  billedMinor: number;
  collectedMinor: number;
  waivedMinor: number;
  pendingMinor: number;
  recoveryPercent: number;
  prevYearBilledMinor: number;
  prevYearCollectedMinor: number;
  yoyCollectedDeltaMinor: number;
  yoyCollectedDeltaPercent: number | null;
}

export interface FinancialIntelligenceReport {
  periodType: ReportPeriodType;
  timezone: string;
  selectedYear: number;
  selectedMonth: number;
  selectedDate: string;
  currentPeriod: PeriodSnapshotMetrics;
  previousPeriod: PeriodSnapshotMetrics;
  deltas: PeriodComparisonDeltas;
  profitLoss: ProfitLossAuditMetrics;
  clientPortfolio: ClientPortfolioAudit;
  serviceBreakdown: EnhancedServiceBreakdown[];
  providerBreakdown: ProviderRevenueBreakdown[];
  agentBreakdown: AgentPerformanceBreakdown[];
  paymentMethods: PaymentMethodComparison[];
  monthlyCrossMatch: YearlyMonthCrossMatch[];
}
