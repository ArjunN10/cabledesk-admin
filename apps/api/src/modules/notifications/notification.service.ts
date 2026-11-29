import * as webpush from 'web-push';
import { Types, type FilterQuery } from 'mongoose';
import {
  NotificationModel,
  type NotificationDocument,
  type NotificationType,
  type NotificationSeverity,
} from './notification.model.js';
import { PushSubscriptionModel, type PushSubscriptionDocument } from './push-subscription.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { ClientModel } from '../clients/client.model.js';
import { getSettings } from '../settings/setting.model.js';
import { sendEmailAlert } from '../../config/mailer.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  UserRole,
  ClientStatus,
  MonthlyDueStatus,
  format,
} from '@cabledesk/shared';
import { AppError } from '../../core/errors/app-error.js';

// Initialize web-push if VAPID keys are configured
if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    env.VAPID_SUBJECT,
    env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY
  );
}

export interface CreateNotificationParams {
  recipientId?: Types.ObjectId;
  recipientRole?: UserRole;
  title: string;
  message: string;
  type: NotificationType;
  severity?: NotificationSeverity;
  metadata?: Record<string, unknown>;
}

export interface GetNotificationsOptions {
  unreadOnly?: boolean;
  type?: string;
  severity?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export class NotificationService {
  private resolveDefaultSeverity(type: NotificationType): NotificationSeverity {
    switch (type) {
      case 'MULTI_MONTH_OVERDUE':
      case 'RECONCILIATION_MISMATCH':
      case 'BACKUP_FAILURE':
        return 'CRITICAL';
      case 'SUSPENSION':
      case 'MONTHLY_DUE_UNPAID':
      case 'OVERDUE':
        return 'WARNING';
      case 'REINSTATEMENT':
      case 'BACKUP_SUCCESS':
        return 'SUCCESS';
      case 'SYSTEM':
      default:
        return 'INFO';
    }
  }

  /**
   * Dispatches an in-app notification, triggers web push, and dispatches email for critical alerts.
   */
  async createNotification(params: CreateNotificationParams): Promise<NotificationDocument> {
    const severity = params.severity || this.resolveDefaultSeverity(params.type);

    const notification = await NotificationModel.create({
      recipientId: params.recipientId,
      recipientRole: params.recipientRole,
      title: params.title,
      message: params.message,
      type: params.type,
      severity,
      metadata: params.metadata,
      read: false,
    });

    // Send push notification if recipient is a specific user
    if (params.recipientId) {
      void this.sendPushToUser(params.recipientId, {
        title: params.title,
        body: params.message,
      });
    }

    // Critical events trigger email alerts to administrators
    if (
      severity === 'CRITICAL' ||
      params.type === 'RECONCILIATION_MISMATCH' ||
      params.type === 'BACKUP_FAILURE' ||
      params.type === 'MULTI_MONTH_OVERDUE'
    ) {
      void sendEmailAlert(
        `[CRITICAL ALERT] ${params.title}`,
        `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; background: #0f172a; color: #f8fafc; border-radius: 12px;">
          <div style="background: #ef4444; color: white; display: inline-block; padding: 4px 10px; border-radius: 6px; font-weight: bold; font-size: 12px; margin-bottom: 12px;">
            ${severity}
          </div>
          <h2 style="margin: 0 0 12px 0; color: #ffffff;">${params.title}</h2>
          <p style="font-size: 14px; line-height: 1.6; color: #cbd5e1;">${params.message}</p>
          ${
            params.metadata
              ? `<pre style="background: #1e293b; padding: 14px; border-radius: 8px; color: #38bdf8; font-size: 12px; overflow-x: auto;">${JSON.stringify(
                  params.metadata,
                  null,
                  2
                )}</pre>`
              : ''
          }
          <hr style="border: 0; border-top: 1px solid #334155; margin: 20px 0;" />
          <p style="font-size: 11px; color: #94a3b8; margin: 0;">CableDesk CRM Automated Telemetry & Resilience Alert System</p>
        </div>`
      );
    }

    return notification;
  }

  /**
   * Retrieves paginated notifications matching the user's ID or role with rich filtering.
   */
  async getNotifications(
    userId: Types.ObjectId,
    role: UserRole,
    options: GetNotificationsOptions = {}
  ) {
    const page = Math.max(1, options.page || 1);
    const limit = Math.min(100, Math.max(1, options.limit || 20));
    const skip = (page - 1) * limit;

    const query: FilterQuery<NotificationDocument> = {
      $or: [
        { recipientId: userId },
        { recipientRole: role },
        { recipientId: { $exists: false }, recipientRole: { $exists: false } },
      ],
    };

    if (options.unreadOnly) {
      query.read = false;
    }

    if (options.type && options.type !== 'ALL') {
      query.type = options.type as NotificationType;
    }

    if (options.severity && options.severity !== 'ALL') {
      query.severity = options.severity as NotificationSeverity;
    }

    if (options.search && options.search.trim()) {
      const searchRegex = new RegExp(options.search.trim(), 'i');
      query.$and = [
        {
          $or: [
            { title: searchRegex },
            { message: searchRegex },
            { 'metadata.clientCode': searchRegex },
            { 'metadata.clientName': searchRegex },
          ],
        },
      ];
    }

    const [notifications, total, unreadCount] = await Promise.all([
      NotificationModel.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      NotificationModel.countDocuments(query),
      this.getUnreadCount(userId, role),
    ]);

    return {
      notifications,
      total,
      unreadCount,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Counts unread notifications accessible to the user.
   */
  async getUnreadCount(userId: Types.ObjectId, role: UserRole): Promise<number> {
    return NotificationModel.countDocuments({
      read: false,
      $or: [
        { recipientId: userId },
        { recipientRole: role },
        { recipientId: { $exists: false }, recipientRole: { $exists: false } },
      ],
    });
  }

  /**
   * Marks a single notification as read.
   */
  async markAsRead(
    notificationId: string,
    userId: Types.ObjectId,
    role: UserRole
  ): Promise<NotificationDocument> {
    const notification = await NotificationModel.findOne({
      _id: new Types.ObjectId(notificationId),
      $or: [
        { recipientId: userId },
        { recipientRole: role },
        { recipientId: { $exists: false }, recipientRole: { $exists: false } },
      ],
    });

    if (!notification) {
      throw new AppError(404, 'NOT_FOUND', 'Notification not found');
    }

    notification.read = true;
    notification.readAt = new Date();
    await notification.save();

    return notification;
  }

  /**
   * Marks all accessible notifications as read for the user.
   */
  async markAllAsRead(userId: Types.ObjectId, role: UserRole): Promise<number> {
    const result = await NotificationModel.updateMany(
      {
        read: false,
        $or: [
          { recipientId: userId },
          { recipientRole: role },
          { recipientId: { $exists: false }, recipientRole: { $exists: false } },
        ],
      },
      {
        $set: {
          read: true,
          readAt: new Date(),
        },
      }
    );

    return result.modifiedCount;
  }

  /**
   * Deletes a single notification.
   */
  async deleteNotification(
    notificationId: string,
    userId: Types.ObjectId,
    role: UserRole
  ): Promise<boolean> {
    const res = await NotificationModel.deleteOne({
      _id: new Types.ObjectId(notificationId),
      $or: [
        { recipientId: userId },
        { recipientRole: role },
        { recipientId: { $exists: false }, recipientRole: { $exists: false } },
      ],
    });
    return res.deletedCount > 0;
  }

  /**
   * Clears all notifications accessible to the user (or all read ones).
   */
  async clearAllNotifications(
    userId: Types.ObjectId,
    role: UserRole,
    onlyRead = false
  ): Promise<number> {
    const filter: FilterQuery<NotificationDocument> = {
      $or: [
        { recipientId: userId },
        { recipientRole: role },
        { recipientId: { $exists: false }, recipientRole: { $exists: false } },
      ],
    };
    if (onlyRead) {
      filter.read = true;
    }
    const res = await NotificationModel.deleteMany(filter);
    return res.deletedCount;
  }

  /**
   * Core Delinquency & Dues Alert Engine:
   * 1. Scans for current month unpaid dues (`MONTHLY_DUE_UNPAID`).
   * 2. Scans for multi-month delinquency (> 1 month dues unpaid: `MULTI_MONTH_OVERDUE`).
   * 3. Scans for dues past grace period (`OVERDUE`).
   * Deduplicates alerts so clients are not spammed repeatedly within the same cycle.
   */
  async scanAndGenerateDueAlerts(): Promise<{
    checkedClients: number;
    currentMonthDueAlerts: number;
    multiMonthOverdueAlerts: number;
    graceOverdueAlerts: number;
  }> {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    const settings = await getSettings();
    const graceDays = typeof settings.graceDays === 'number' ? settings.graceDays : 5;
    const gracePeriodMs = graceDays * 24 * 60 * 60 * 1000;

    const startOfCurrentMonth = new Date(currentYear, currentMonth - 1, 1);

    // Fetch all active clients
    const clients = await ClientModel.find({
      status: { $in: [ClientStatus.ACTIVE, ClientStatus.SUSPENDED_TEMPORARY] },
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    }).lean();

    let currentMonthDueAlerts = 0;
    let multiMonthOverdueAlerts = 0;
    let graceOverdueAlerts = 0;

    for (const client of clients) {
      // Find all unpaid or partially paid dues for this client
      const unpaidDues = await MonthlyDueModel.find({
        clientId: client._id,
        status: { $in: [MonthlyDueStatus.UNPAID, MonthlyDueStatus.PARTIAL] },
      })
        .sort({ year: 1, month: 1 })
        .lean();

      if (unpaidDues.length === 0) {
        continue;
      }

      // ──────────────────────────────────────────────────────────────────────────
      // 1. Current Month Unpaid Bill Alert (`MONTHLY_DUE_UNPAID`)
      // ──────────────────────────────────────────────────────────────────────────
      const currentMonthDue = unpaidDues.find(
        (d) => d.year === currentYear && d.month === currentMonth
      );
      if (currentMonthDue) {
        const pendingCurrentMinor = Math.max(
          0,
          currentMonthDue.billedAmountMinor -
            (currentMonthDue.paidAmountMinor + currentMonthDue.waivedAmountMinor)
        );

        if (pendingCurrentMinor > 0) {
          // Deduplication: check if alert already exists for this due
          const existingCurrentAlert = await NotificationModel.findOne({
            type: 'MONTHLY_DUE_UNPAID',
            'metadata.dueId': currentMonthDue._id,
          });

          if (!existingCurrentAlert) {
            const dueDateStr = currentMonthDue.dueDate
              ? new Date(currentMonthDue.dueDate).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : `${settings.dueDay || 10}th of this month`;

            await this.createNotification({
              recipientRole: UserRole.ADMIN,
              title: `Current Month Due Pending: ${client.name} (${client.clientCode})`,
              message: `${client.name} has pending subscription dues of ${format(pendingCurrentMinor)} for ${currentYear}-${String(currentMonth).padStart(2, '0')}. Due date: ${dueDateStr}.`,
              type: 'MONTHLY_DUE_UNPAID',
              severity: 'WARNING',
              metadata: {
                clientId: client._id,
                clientCode: client.clientCode,
                clientName: client.name,
                dueId: currentMonthDue._id,
                year: currentYear,
                month: currentMonth,
                pendingMinor: pendingCurrentMinor,
                dueDate: currentMonthDue.dueDate,
                phone: client.phone,
              },
            });

            if (client.assignedAgentId) {
              await this.createNotification({
                recipientId: client.assignedAgentId,
                title: `Current Month Due: ${client.name} (${client.clientCode})`,
                message: `${client.name} has pending dues of ${format(pendingCurrentMinor)} for ${currentYear}-${String(currentMonth).padStart(2, '0')}.`,
                type: 'MONTHLY_DUE_UNPAID',
                severity: 'WARNING',
                metadata: {
                  clientId: client._id,
                  clientCode: client.clientCode,
                  clientName: client.name,
                  dueId: currentMonthDue._id,
                  pendingMinor: pendingCurrentMinor,
                },
              });
            }

            currentMonthDueAlerts += 1;
          }
        }
      }

      // ──────────────────────────────────────────────────────────────────────────
      // 2. Multi-Month Overdue Alert (> 1 Month Due: `MULTI_MONTH_OVERDUE`)
      // ──────────────────────────────────────────────────────────────────────────
      if (unpaidDues.length > 1) {
        let totalOutstandingMinor = 0;
        const unpaidMonthsList: string[] = [];

        for (const d of unpaidDues) {
          const balanceMinor = Math.max(
            0,
            d.billedAmountMinor - (d.paidAmountMinor + d.waivedAmountMinor)
          );
          totalOutstandingMinor += balanceMinor;
          unpaidMonthsList.push(`${d.year}-${String(d.month).padStart(2, '0')}`);
        }

        // Deduplicate: Check if a multi-month alert for this client was created within the current calendar month
        const existingMultiAlert = await NotificationModel.findOne({
          type: 'MULTI_MONTH_OVERDUE',
          'metadata.clientId': client._id,
          createdAt: { $gte: startOfCurrentMonth },
        });

        if (!existingMultiAlert) {
          await this.createNotification({
            recipientRole: UserRole.ADMIN,
            title: `CRITICAL: ${unpaidDues.length} Months Overdue — ${client.name} (${client.clientCode})`,
            message: `${client.name} (${client.clientCode}) has ${unpaidDues.length} consecutive unpaid billing cycles (${unpaidMonthsList.join(', ')}). Total outstanding debt: ${format(totalOutstandingMinor)}. Immediate collection or signal suspension required.`,
            type: 'MULTI_MONTH_OVERDUE',
            severity: 'CRITICAL',
            metadata: {
              clientId: client._id,
              clientCode: client.clientCode,
              clientName: client.name,
              unpaidMonthsCount: unpaidDues.length,
              unpaidMonths: unpaidMonthsList,
              totalOutstandingMinor,
              phone: client.phone,
            },
          });

          if (client.assignedAgentId) {
            await this.createNotification({
              recipientId: client.assignedAgentId,
              title: `CRITICAL OVERDUE: ${client.name} (${unpaidDues.length} Months Due)`,
              message: `Your assigned client ${client.name} has ${unpaidDues.length} months unpaid (${unpaidMonthsList.join(', ')}). Total: ${format(totalOutstandingMinor)}. Please follow up immediately.`,
              type: 'MULTI_MONTH_OVERDUE',
              severity: 'CRITICAL',
              metadata: {
                clientId: client._id,
                clientCode: client.clientCode,
                clientName: client.name,
                unpaidMonthsCount: unpaidDues.length,
                totalOutstandingMinor,
                phone: client.phone,
              },
            });
          }

          multiMonthOverdueAlerts += 1;
        }
      }

      // ──────────────────────────────────────────────────────────────────────────
      // 3. Grace Period Overdue Alerts (`OVERDUE`)
      // ──────────────────────────────────────────────────────────────────────────
      for (const due of unpaidDues) {
        if (!due.dueDate) continue;

        const overdueThreshold = new Date(new Date(due.dueDate).getTime() + gracePeriodMs);
        if (now <= overdueThreshold) {
          continue;
        }

        const existingGraceAlert = await NotificationModel.findOne({
          type: 'OVERDUE',
          'metadata.dueId': due._id,
        });

        if (!existingGraceAlert) {
          const daysOverdue = Math.floor(
            (now.getTime() - new Date(due.dueDate).getTime()) / (1000 * 60 * 60 * 24)
          );
          const pendingMinor = Math.max(
            0,
            due.billedAmountMinor - (due.paidAmountMinor + due.waivedAmountMinor)
          );

          await this.createNotification({
            recipientRole: UserRole.ADMIN,
            title: `Overdue Bill: ${client.name} (${client.clientCode})`,
            message: `${client.name} is ${daysOverdue} days past the grace period for ${due.year}-${String(due.month).padStart(2, '0')}. Outstanding: ${format(pendingMinor)}.`,
            type: 'OVERDUE',
            severity: 'WARNING',
            metadata: {
              clientId: client._id,
              dueId: due._id,
              clientCode: client.clientCode,
              clientName: client.name,
              daysOverdue,
              pendingMinor,
              phone: client.phone,
            },
          });

          if (client.assignedAgentId) {
            await this.createNotification({
              recipientId: client.assignedAgentId,
              title: `Assigned Client Overdue: ${client.name}`,
              message: `${client.name} (${client.clientCode}) is ${daysOverdue} days overdue for ${due.year}-${String(due.month).padStart(2, '0')}.`,
              type: 'OVERDUE',
              severity: 'WARNING',
              metadata: {
                clientId: client._id,
                dueId: due._id,
                clientCode: client.clientCode,
                daysOverdue,
              },
            });
          }

          graceOverdueAlerts += 1;
        }
      }
    }

    return {
      checkedClients: clients.length,
      currentMonthDueAlerts,
      multiMonthOverdueAlerts,
      graceOverdueAlerts,
    };
  }

  /**
   * Subscribes a client browser/PWA to Web Push notifications.
   */
  async subscribePush(
    userId: Types.ObjectId,
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } }
  ): Promise<PushSubscriptionDocument | null> {
    return PushSubscriptionModel.findOneAndUpdate(
      { endpoint: subscription.endpoint },
      {
        userId,
        endpoint: subscription.endpoint,
        keys: subscription.keys,
      },
      { upsert: true, new: true }
    );
  }

  /**
   * Unsubscribes a client from Web Push notifications.
   */
  async unsubscribePush(userId: Types.ObjectId, endpoint: string): Promise<boolean> {
    const res = await PushSubscriptionModel.deleteOne({ userId, endpoint });
    return res.deletedCount > 0;
  }

  /**
   * Sends a Web Push notification to all active devices registered for a user.
   */
  async sendPushToUser(
    userId: Types.ObjectId,
    payload: { title: string; body: string; url?: string }
  ): Promise<void> {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
      return;
    }

    try {
      const subscriptions = await PushSubscriptionModel.find({ userId });
      const payloadString = JSON.stringify(payload);

      for (const sub of subscriptions) {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: sub.keys,
            },
            payloadString
          );
        } catch (err: unknown) {
          const webPushErr = err as { statusCode?: number };
          if (webPushErr.statusCode === 410 || webPushErr.statusCode === 404) {
            await PushSubscriptionModel.deleteOne({ _id: sub._id });
          } else {
            logger.error({ err, endpoint: sub.endpoint, msg: 'Push notification delivery failed' });
          }
        }
      }
    } catch (err) {
      logger.error({ err, userId, msg: 'Error dispatching web push to user' });
    }
  }
}

export const notificationService = new NotificationService();
