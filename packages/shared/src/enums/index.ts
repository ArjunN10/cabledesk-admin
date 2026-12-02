// ─── User Domain ──────────────────────────────────────────────────────────────

export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  COLLECTION_AGENT = 'COLLECTION_AGENT',
}

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  RESTRICTED = 'RESTRICTED',
  DISABLED = 'DISABLED',
}

// ─── Service / Plan ───────────────────────────────────────────────────────────

export enum ServiceType {
  INTERNET = 'INTERNET',
  CABLE_TV = 'CABLE_TV',
  BOTH_BUNDLE = 'BOTH_BUNDLE',
}

export enum ProrationMode {
  FULL_MONTH = 'FULL_MONTH',
  DAILY_PRORATA = 'DAILY_PRORATA',
}

export enum BillingCycle {
  MONTHLY = 'MONTHLY',
}

// ─── Client ───────────────────────────────────────────────────────────────────

export enum ClientStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED_TEMPORARY = 'SUSPENDED_TEMPORARY',
  SUSPENDED_PERMANENT = 'SUSPENDED_PERMANENT',
  INACTIVE = 'INACTIVE',
}

export enum ClientPaymentState {
  PAID_UP = 'PAID_UP',
  ADVANCE = 'ADVANCE',
  PARTIAL = 'PARTIAL',
  PENDING = 'PENDING',
  OVERDUE = 'OVERDUE',
}

export enum CollectionType {
  ONLINE = 'ONLINE',
  AGENT = 'AGENT',
}

// ─── Payment ──────────────────────────────────────────────────────────────────

export enum PaymentMethod {
  CASH = 'CASH',
  UPI = 'UPI',
  BANK = 'BANK',
  CARD = 'CARD',
  OTHER = 'OTHER',
}

export enum PaymentStatus {
  POSTED = 'POSTED',
  VOIDED = 'VOIDED',
}

export enum PaymentSource {
  WEB = 'WEB',
  MOBILE = 'MOBILE',
  OFFLINE_SYNC = 'OFFLINE_SYNC',
  CLIENT_CREATION = 'CLIENT_CREATION',
  WALLET_TOPUP = 'WALLET_TOPUP',
}

// ─── Monthly Due ──────────────────────────────────────────────────────────────

export enum MonthlyDueStatus {
  UNPAID = 'UNPAID',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
  WAIVED = 'WAIVED',
  VOID = 'VOID',
}

// ─── Wallet ───────────────────────────────────────────────────────────────────

export enum WalletTransactionType {
  CREDIT_EXTRA_PAYMENT = 'CREDIT_EXTRA_PAYMENT',
  CREDIT_TOPUP = 'CREDIT_TOPUP',
  DEBIT_APPLIED_TO_DUE = 'DEBIT_APPLIED_TO_DUE',
  REVERSAL = 'REVERSAL',
  ADJUSTMENT = 'ADJUSTMENT',
}

// ─── Ledger ───────────────────────────────────────────────────────────────────

export enum LedgerEntryType {
  CHARGE = 'CHARGE',
  PAYMENT = 'PAYMENT',
  WALLET_IN = 'WALLET_IN',
  WALLET_OUT = 'WALLET_OUT',
  WAIVER = 'WAIVER',
  REVERSAL = 'REVERSAL',
  ADJUSTMENT = 'ADJUSTMENT',
}

// ─── Suspension ───────────────────────────────────────────────────────────────

export enum SuspensionType {
  TEMPORARY = 'TEMPORARY',
  PERMANENT = 'PERMANENT',
}

// ─── Backup ───────────────────────────────────────────────────────────────────

export enum BackupStatus {
  RUNNING = 'RUNNING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
}

export enum BackupTrigger {
  SCHEDULED = 'SCHEDULED',
  MANUAL = 'MANUAL',
}

// ─── Notifications ────────────────────────────────────────────────────────────

export enum NotificationSeverity {
  INFO = 'INFO',
  WARNING = 'WARNING',
  CRITICAL = 'CRITICAL',
}

export const NOTIFICATION_TONE_IDS = [
  'chime',
  'aurora',
  'sonar',
  'bell',
  'urgent',
  'digital-ring',
  'loud-siren',
  'melody-long',
  'cash-register',
  'loud-chime',
  'broadcast',
] as const;
export type NotificationToneId = (typeof NOTIFICATION_TONE_IDS)[number];

export type NotificationCategoryType =
  | 'SUSPENSION'
  | 'REINSTATEMENT'
  | 'MONTHLY_DUE_UNPAID'
  | 'MULTI_MONTH_OVERDUE'
  | 'OVERDUE'
  | 'RECONCILIATION_MISMATCH'
  | 'BACKUP_SUCCESS'
  | 'BACKUP_FAILURE'
  | 'AGENT_LOGIN'
  | 'AGENT_LOGOUT'
  | 'WALLET_CREDIT'
  | 'COLLECTION_EDIT_REQUEST'
  | 'MONTH_END_PENDING'
  | 'SYSTEM';

export interface NotificationSettingsConfig {
  dashboardNotificationsEnabled: boolean;
  systemNotificationsEnabled: boolean;
  soundEnabled: boolean;
  defaultTone: NotificationToneId;
  notifyAgentAuthActivity: boolean;
  notifyWalletExcessCredit: boolean;
  notifyCollectionEditRequest: boolean;
  notifyOverdueAlerts: boolean;
  notifyMonthEndPending: boolean;
  monthEndAlertDaysBefore: number;
  notifyBackupEvents: boolean;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettingsConfig = {
  dashboardNotificationsEnabled: true,
  systemNotificationsEnabled: true,
  soundEnabled: true,
  defaultTone: 'chime',
  notifyAgentAuthActivity: true,
  notifyWalletExcessCredit: true,
  notifyCollectionEditRequest: true,
  notifyOverdueAlerts: true,
  notifyMonthEndPending: true,
  monthEndAlertDaysBefore: 3,
  notifyBackupEvents: true,
};
