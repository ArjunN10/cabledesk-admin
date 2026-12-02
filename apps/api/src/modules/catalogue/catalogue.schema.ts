import { z } from 'zod';
import { ServiceType, BillingCycle, ProrationMode, NOTIFICATION_TONE_IDS } from '@cabledesk/shared';

// ─── Category / Service Schemas ──────────────────────────────────────────────
export const CreateCategorySchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').trim(),
  type: z.nativeEnum(ServiceType),
  description: z.string().optional(),
});
export interface CreateCategoryInput {
  name: string;
  type: ServiceType;
  description?: string;
}

// ─── Provider Schemas ──────────────────────────────────────────────────────────
export const CreateProviderSchema = z.object({
  serviceType: z.nativeEnum(ServiceType),
  name: z.string().min(2, 'Name must be at least 2 characters').trim(),
  contact: z.string().optional(),
});
export interface CreateProviderInput {
  serviceType: ServiceType;
  name: string;
  contact?: string;
}

export const UpdateProviderSchema = z.object({
  name: z.string().min(2).trim().optional(),
  contact: z.string().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateProviderInput = z.infer<typeof UpdateProviderSchema>;

// ─── Plan Schemas ──────────────────────────────────────────────────────────────
export const CreatePlanSchema = z.object({
  serviceType: z.nativeEnum(ServiceType),
  providerId: z.string().min(1, 'Provider is required'),
  name: z.string().min(2, 'Name must be at least 2 characters').trim(),
  amountMinor: z.number().int().min(0, 'Amount must be non-negative integer in minor units'),
  billingCycle: z.enum([BillingCycle.MONTHLY]).default(BillingCycle.MONTHLY),
});
export type CreatePlanInput = z.infer<typeof CreatePlanSchema>;

export const UpdatePlanSchema = z.object({
  name: z.string().min(2).trim().optional(),
  amountMinor: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});
export type UpdatePlanInput = z.infer<typeof UpdatePlanSchema>;

// ─── Area Schemas ──────────────────────────────────────────────────────────────
export const CreateAreaSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').trim(),
  code: z.string().min(2, 'Code must be at least 2 characters').trim().toUpperCase(),
  description: z.string().optional(),
});
export type CreateAreaInput = z.infer<typeof CreateAreaSchema>;

export const UpdateAreaSchema = z.object({
  name: z.string().min(2).trim().optional(),
  code: z.string().min(2).trim().toUpperCase().optional(),
  description: z.string().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateAreaInput = z.infer<typeof UpdateAreaSchema>;

// ─── Settings Schemas ──────────────────────────────────────────────────────────
export const UpdateSettingsSchema = z.object({
  businessName: z.string().min(2).trim().optional(),
  logo: z.string().optional(),
  currency: z.string().min(3).max(3).optional(),
  locale: z.string().optional(),
  timezone: z.string().optional(),
  billingDay: z.number().int().min(1).max(28).optional(),
  dueDay: z.number().int().min(1).max(28).optional(),
  graceDays: z.number().int().min(0).max(30).optional(),
  autoApplyWallet: z.boolean().optional(),
  prorationMode: z.enum([ProrationMode.FULL_MONTH, ProrationMode.DAILY_PRORATA]).optional(),
  pauseBillingOnSuspension: z.boolean().optional(),
  receiptFooter: z.string().optional(),
  reminderTemplates: z
    .object({
      whatsapp: z.string().optional(),
      whatsappCable: z.string().optional(),
      whatsappInternet: z.string().optional(),
      whatsappBoth: z.string().optional(),
      email: z.string().optional(),
      sms: z.string().optional(),
    })
    .optional(),
  backupIntervalMonths: z.number().int().min(1).max(12).optional(),
  retentionCopies: z.number().int().min(1).max(50).optional(),
  lastBackupAt: z.coerce.date().optional(),
  googleDriveEnabled: z.boolean().optional(),
  googleDriveFolderId: z.string().optional(),
  googleDriveEmail: z.string().optional(),
  deleteLocalAfterDriveUpload: z.boolean().optional(),
  notificationsConfig: z
    .object({
      dashboardNotificationsEnabled: z.boolean().optional(),
      systemNotificationsEnabled: z.boolean().optional(),
      soundEnabled: z.boolean().optional(),
      defaultTone: z.enum(NOTIFICATION_TONE_IDS).optional(),
      notifyAgentAuthActivity: z.boolean().optional(),
      notifyWalletExcessCredit: z.boolean().optional(),
      notifyCollectionEditRequest: z.boolean().optional(),
      notifyOverdueAlerts: z.boolean().optional(),
      notifyMonthEndPending: z.boolean().optional(),
      monthEndAlertDaysBefore: z.number().int().min(1).max(10).optional(),
      notifyBackupEvents: z.boolean().optional(),
    })
    .optional(),
});
export type UpdateSettingsInput = z.infer<typeof UpdateSettingsSchema>;

