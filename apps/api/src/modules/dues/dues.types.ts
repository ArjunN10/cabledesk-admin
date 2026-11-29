export interface AgeingBucketItem {
  count: number;
  amountMinor: number;
}

export interface AgeingReport {
  current_0_30: AgeingBucketItem;
  days_31_60: AgeingBucketItem;
  days_61_90: AgeingBucketItem;
  days_90_plus: AgeingBucketItem;
  totalOverdueMinor: number;
  totalOverdueClients: number;
}

export interface OverdueClientItem {
  clientId: string;
  clientCode: string;
  name: string;
  phone: string;
  whatsapp?: string;
  address: string;
  assignedAgentName?: string;
  totalDueMinor: number;
  oldestDueMonth: string;
  daysOverdue: number;
  whatsAppReminderUrl: string;
}

