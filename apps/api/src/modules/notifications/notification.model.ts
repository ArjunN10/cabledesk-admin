import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { UserRole } from '@cabledesk/shared';

export type NotificationType =
  | 'SUSPENSION'
  | 'REINSTATEMENT'
  | 'MONTHLY_DUE_UNPAID'
  | 'MULTI_MONTH_OVERDUE'
  | 'OVERDUE'
  | 'RECONCILIATION_MISMATCH'
  | 'BACKUP_SUCCESS'
  | 'BACKUP_FAILURE'
  | 'SYSTEM';

export type NotificationSeverity = 'INFO' | 'WARNING' | 'CRITICAL' | 'SUCCESS';

export interface INotification {
  recipientId?: Types.ObjectId;
  recipientRole?: UserRole;
  title: string;
  message: string;
  type: NotificationType;
  severity: NotificationSeverity;
  metadata?: Record<string, unknown>;
  read: boolean;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationDocument extends INotification, Document {}

const NotificationSchema = new Schema<NotificationDocument>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    recipientRole: { type: String, enum: Object.values(UserRole), index: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: [
        'SUSPENSION',
        'REINSTATEMENT',
        'MONTHLY_DUE_UNPAID',
        'MULTI_MONTH_OVERDUE',
        'OVERDUE',
        'RECONCILIATION_MISMATCH',
        'BACKUP_SUCCESS',
        'BACKUP_FAILURE',
        'SYSTEM',
      ],
      default: 'SYSTEM',
      index: true,
    },
    severity: {
      type: String,
      enum: ['INFO', 'WARNING', 'CRITICAL', 'SUCCESS'],
      default: 'INFO',
      index: true,
    },
    metadata: { type: Schema.Types.Mixed },
    read: { type: Boolean, default: false, index: true },
    readAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'notifications',
  }
);

NotificationSchema.index({ recipientId: 1, read: 1, createdAt: -1 });
NotificationSchema.index({ recipientRole: 1, read: 1, createdAt: -1 });
NotificationSchema.index({ type: 1, createdAt: -1 });
NotificationSchema.index({ severity: 1, createdAt: -1 });

export const NotificationModel = mongoose.model<NotificationDocument>(
  'Notification',
  NotificationSchema
);
