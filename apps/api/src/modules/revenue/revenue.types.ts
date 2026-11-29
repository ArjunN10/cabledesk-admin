import type { ServiceType } from '@cabledesk/shared';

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

