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
