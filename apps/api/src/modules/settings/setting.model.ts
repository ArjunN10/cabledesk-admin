import mongoose, { Schema, type Document } from 'mongoose';
import {
  ProrationMode,
  NOTIFICATION_TONE_IDS,
  DEFAULT_NOTIFICATION_SETTINGS,
  type NotificationSettingsConfig,
  DEFAULT_WHATSAPP_CABLE_TEMPLATE,
  DEFAULT_WHATSAPP_INTERNET_TEMPLATE,
  DEFAULT_WHATSAPP_BOTH_TEMPLATE,
} from '@cabledesk/shared';

export interface ISetting {
  businessName: string;
  logo?: string;
  currency: string;
  locale: string;
  timezone: string;
  billingDay: number;
  dueDay: number;
  graceDays: number;
  autoApplyWallet: boolean;
  prorationMode: ProrationMode;
  pauseBillingOnSuspension: boolean;
  receiptFooter: string;
  reminderTemplates: {
    whatsapp: string;
    whatsappCable?: string;
    whatsappInternet?: string;
    whatsappBoth?: string;
    email: string;
    sms: string;
  };
  backupIntervalMonths: number;
  retentionCopies: number;
  lastBackupAt?: Date;
  googleDriveEnabled?: boolean;
  googleDriveFolderId?: string;
  googleDriveEmail?: string;
  deleteLocalAfterDriveUpload?: boolean;
  notificationsConfig: NotificationSettingsConfig;
  createdAt: Date;
  updatedAt: Date;
}

export interface SettingDocument extends ISetting, Document {}

const SettingSchema = new Schema<SettingDocument>(
  {
    businessName: { type: String, default: 'CableDesk CRM', trim: true },
    logo: { type: String },
    currency: { type: String, default: 'INR' },
    locale: { type: String, default: 'en-IN' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    billingDay: { type: Number, default: 1, min: 1, max: 28 },
    dueDay: { type: Number, default: 10, min: 1, max: 28 },
    graceDays: { type: Number, default: 5, min: 0, max: 30 },
    autoApplyWallet: { type: Boolean, default: true },
    prorationMode: {
      type: String,
      enum: Object.values(ProrationMode),
      default: ProrationMode.FULL_MONTH,
    },
    pauseBillingOnSuspension: { type: Boolean, default: true },
    receiptFooter: { type: String, default: 'Thank you for choosing our services!' },
    reminderTemplates: {
      whatsapp: {
        type: String,
        default: 'Dear {clientName}, your bill for {month} is {amount}. Due date: {dueDate}. Please pay to avoid suspension.',
      },
      whatsappCable: {
        type: String,
        default: DEFAULT_WHATSAPP_CABLE_TEMPLATE,
      },
      whatsappInternet: {
        type: String,
        default: DEFAULT_WHATSAPP_INTERNET_TEMPLATE,
      },
      whatsappBoth: {
        type: String,
        default: DEFAULT_WHATSAPP_BOTH_TEMPLATE,
      },
      email: {
        type: String,
        default: 'Dear {clientName}, your bill of {amount} is pending. Please pay by {dueDate}.',
      },
      sms: {
        type: String,
        default: 'Bill reminder: {amount} due on {dueDate} for {clientCode}.',
      },
    },
    backupIntervalMonths: { type: Number, default: 6 },
    retentionCopies: { type: Number, default: 10 },
    lastBackupAt: { type: Date },
    googleDriveEnabled: { type: Boolean, default: false },
    googleDriveFolderId: { type: String, default: '' },
    googleDriveEmail: { type: String, default: '' },
    deleteLocalAfterDriveUpload: { type: Boolean, default: false },
    notificationsConfig: {
      dashboardNotificationsEnabled: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_SETTINGS.dashboardNotificationsEnabled,
      },
      systemNotificationsEnabled: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_SETTINGS.systemNotificationsEnabled,
      },
      soundEnabled: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_SETTINGS.soundEnabled,
      },
      defaultTone: {
        type: String,
        enum: [...NOTIFICATION_TONE_IDS],
        default: DEFAULT_NOTIFICATION_SETTINGS.defaultTone,
      },
      notifyAgentAuthActivity: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_SETTINGS.notifyAgentAuthActivity,
      },
      notifyWalletExcessCredit: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_SETTINGS.notifyWalletExcessCredit,
      },
      notifyCollectionEditRequest: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_SETTINGS.notifyCollectionEditRequest,
      },
      notifyOverdueAlerts: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_SETTINGS.notifyOverdueAlerts,
      },
      notifyMonthEndPending: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_SETTINGS.notifyMonthEndPending,
      },
      monthEndAlertDaysBefore: {
        type: Number,
        default: DEFAULT_NOTIFICATION_SETTINGS.monthEndAlertDaysBefore,
        min: 1,
        max: 10,
      },
      notifyBackupEvents: {
        type: Boolean,
        default: DEFAULT_NOTIFICATION_SETTINGS.notifyBackupEvents,
      },
    },
  },
  {
    timestamps: true,
    collection: 'settings',
  }
);

export const SettingModel = mongoose.model<SettingDocument>('Setting', SettingSchema);

export async function getSettings(): Promise<SettingDocument> {
  let settings = await SettingModel.findOne();
  if (!settings) {
    settings = await SettingModel.create({});
  }
  return settings;
}

