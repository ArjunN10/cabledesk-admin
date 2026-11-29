// ─── Permission constants (resource:action format) ───────────────────────────

// Clients
export const PERM_CLIENTS_VIEW = 'clients:view' as const;
export const PERM_CLIENTS_CREATE = 'clients:create' as const;
export const PERM_CLIENTS_UPDATE = 'clients:update' as const;
export const PERM_CLIENTS_DELETE = 'clients:delete' as const;
export const PERM_CLIENTS_EXPORT = 'clients:export' as const;

// Collections / Payments
export const PERM_COLLECTIONS_VIEW = 'collections:view' as const;
export const PERM_COLLECTIONS_CREATE = 'collections:create' as const;
export const PERM_COLLECTIONS_VOID = 'collections:void' as const;
export const PERM_COLLECTIONS_EXPORT = 'collections:export' as const;

// Users
export const PERM_USERS_VIEW = 'users:view' as const;
export const PERM_USERS_CREATE = 'users:create' as const;
export const PERM_USERS_UPDATE = 'users:update' as const;
export const PERM_USERS_DELETE = 'users:delete' as const;
export const PERM_USERS_MANAGE_PERMISSIONS = 'users:manage_permissions' as const;

// Services
export const PERM_SERVICES_VIEW = 'services:view' as const;
export const PERM_SERVICES_CREATE = 'services:create' as const;
export const PERM_SERVICES_UPDATE = 'services:update' as const;
export const PERM_SERVICES_DELETE = 'services:delete' as const;

// Plans
export const PERM_PLANS_VIEW = 'plans:view' as const;
export const PERM_PLANS_CREATE = 'plans:create' as const;
export const PERM_PLANS_UPDATE = 'plans:update' as const;
export const PERM_PLANS_DELETE = 'plans:delete' as const;

// Areas
export const PERM_AREAS_VIEW = 'areas:view' as const;
export const PERM_AREAS_CREATE = 'areas:create' as const;
export const PERM_AREAS_UPDATE = 'areas:update' as const;
export const PERM_AREAS_DELETE = 'areas:delete' as const;

// Accounts
export const PERM_ACCOUNTS_VIEW = 'accounts:view' as const;
export const PERM_ACCOUNTS_UPDATE = 'accounts:update' as const;

// Reports
export const PERM_REPORTS_VIEW = 'reports:view' as const;
export const PERM_REPORTS_EXPORT = 'reports:export' as const;

// Dues
export const PERM_DUES_VIEW = 'dues:view' as const;
export const PERM_DUES_GENERATE = 'dues:generate' as const;

// Notifications
export const PERM_NOTIFICATIONS_VIEW = 'notifications:view' as const;
export const PERM_NOTIFICATIONS_SEND = 'notifications:send' as const;
export const PERM_NOTIFICATIONS_DISMISS = 'notifications:dismiss' as const;

// Settings
export const PERM_SETTINGS_VIEW = 'settings:view' as const;
export const PERM_SETTINGS_UPDATE = 'settings:update' as const;

// Backups
export const PERM_BACKUPS_VIEW = 'backups:view' as const;
export const PERM_BACKUPS_CREATE = 'backups:create' as const;
export const PERM_BACKUPS_RESTORE = 'backups:restore' as const;
export const PERM_BACKUPS_DELETE = 'backups:delete' as const;

// Audit
export const PERM_AUDIT_VIEW = 'audit:view' as const;
export const PERM_AUDIT_EXPORT = 'audit:export' as const;

// Suspension
export const PERM_SUSPENSION_APPLY = 'suspension:apply' as const;
export const PERM_SUSPENSION_LIFT = 'suspension:lift' as const;

// Wallet
export const PERM_WALLET_VIEW = 'wallet:view' as const;
export const PERM_WALLET_TOPUP = 'wallet:topup' as const;
export const PERM_WALLET_ADJUST = 'wallet:adjust' as const;

// Dues Waiver
export const PERM_DUES_WAIVER_APPLY = 'dues_waiver:apply' as const;
export const PERM_DUES_WAIVER_APPROVE = 'dues_waiver:approve' as const;

// ─── Permission role sets ─────────────────────────────────────────────────────

export const SUPER_ADMIN_PERMISSIONS = [
  PERM_CLIENTS_VIEW,
  PERM_CLIENTS_CREATE,
  PERM_CLIENTS_UPDATE,
  PERM_CLIENTS_DELETE,
  PERM_CLIENTS_EXPORT,
  PERM_COLLECTIONS_VIEW,
  PERM_COLLECTIONS_CREATE,
  PERM_COLLECTIONS_VOID,
  PERM_COLLECTIONS_EXPORT,
  PERM_USERS_VIEW,
  PERM_USERS_CREATE,
  PERM_USERS_UPDATE,
  PERM_USERS_DELETE,
  PERM_USERS_MANAGE_PERMISSIONS,
  PERM_SERVICES_VIEW,
  PERM_SERVICES_CREATE,
  PERM_SERVICES_UPDATE,
  PERM_SERVICES_DELETE,
  PERM_PLANS_VIEW,
  PERM_PLANS_CREATE,
  PERM_PLANS_UPDATE,
  PERM_PLANS_DELETE,
  PERM_AREAS_VIEW,
  PERM_AREAS_CREATE,
  PERM_AREAS_UPDATE,
  PERM_AREAS_DELETE,
  PERM_ACCOUNTS_VIEW,
  PERM_ACCOUNTS_UPDATE,
  PERM_REPORTS_VIEW,
  PERM_REPORTS_EXPORT,
  PERM_DUES_VIEW,
  PERM_DUES_GENERATE,
  PERM_NOTIFICATIONS_VIEW,
  PERM_NOTIFICATIONS_SEND,
  PERM_NOTIFICATIONS_DISMISS,
  PERM_SETTINGS_VIEW,
  PERM_SETTINGS_UPDATE,
  PERM_BACKUPS_VIEW,
  PERM_BACKUPS_CREATE,
  PERM_BACKUPS_RESTORE,
  PERM_BACKUPS_DELETE,
  PERM_AUDIT_VIEW,
  PERM_AUDIT_EXPORT,
  PERM_SUSPENSION_APPLY,
  PERM_SUSPENSION_LIFT,
  PERM_WALLET_VIEW,
  PERM_WALLET_TOPUP,
  PERM_WALLET_ADJUST,
  PERM_DUES_WAIVER_APPLY,
  PERM_DUES_WAIVER_APPROVE,
] as const;

export const ADMIN_DEFAULT_PERMISSIONS = [
  PERM_CLIENTS_VIEW,
  PERM_CLIENTS_CREATE,
  PERM_CLIENTS_UPDATE,
  PERM_CLIENTS_EXPORT,
  PERM_COLLECTIONS_VIEW,
  PERM_COLLECTIONS_CREATE,
  PERM_COLLECTIONS_VOID,
  PERM_COLLECTIONS_EXPORT,
  PERM_USERS_VIEW,
  PERM_SERVICES_VIEW,
  PERM_PLANS_VIEW,
  PERM_AREAS_VIEW,
  PERM_ACCOUNTS_VIEW,
  PERM_REPORTS_VIEW,
  PERM_REPORTS_EXPORT,
  PERM_DUES_VIEW,
  PERM_DUES_GENERATE,
  PERM_NOTIFICATIONS_VIEW,
  PERM_NOTIFICATIONS_SEND,
  PERM_SETTINGS_VIEW,
  PERM_BACKUPS_VIEW,
  PERM_AUDIT_VIEW,
  PERM_SUSPENSION_APPLY,
  PERM_SUSPENSION_LIFT,
  PERM_WALLET_VIEW,
  PERM_WALLET_TOPUP,
  PERM_DUES_WAIVER_APPLY,
] as const;

export const AGENT_DEFAULT_PERMISSIONS = [
  PERM_CLIENTS_VIEW,
  PERM_COLLECTIONS_VIEW,
  PERM_COLLECTIONS_CREATE,
  PERM_DUES_VIEW,
  PERM_WALLET_VIEW,
  PERM_NOTIFICATIONS_VIEW,
] as const;

export type Permission = (typeof SUPER_ADMIN_PERMISSIONS)[number];
