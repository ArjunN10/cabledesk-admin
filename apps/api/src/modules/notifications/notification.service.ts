import { EventEmitter } from 'node:events';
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
import { UserModel } from '../users/user.model.js';
import { getSettings } from '../settings/setting.model.js';
import { sendEmailAlert } from '../../config/mailer.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import {
  UserRole,
  UserStatus,
  ClientStatus,
  MonthlyDueStatus,
  DEFAULT_NOTIFICATION_SETTINGS,
  type NotificationSettingsConfig,
  format,
} from '@cabledesk/shared';
import { AppError } from '../../core/errors/app-error.js';

export const notificationBus = new EventEmitter();
notificationBus.setMaxListeners(100);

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
  bypassPreferenceCheck?: boolean;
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
  private mergeConfig(raw?: Partial<NotificationSettingsConfig> | null): NotificationSettingsConfig {
    return {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      ...(raw || {}),
    };
  }

  async getEffectiveConfig(): Promise<NotificationSettingsConfig> {
    const settings = await getSettings();
    return this.mergeConfig(settings.notificationsConfig);
  }

  broadcastSettingsUpdated(config?: Partial<NotificationSettingsConfig> | null): void {
    notificationBus.emit('settings_updated', this.mergeConfig(config));
  }

  buildAccessibleFilter(userId: Types.ObjectId, role: UserRole): FilterQuery<NotificationDocument> {
    const roleMatch =
      role === UserRole.SUPER_ADMIN
        ? { recipientRole: { $in: [UserRole.SUPER_ADMIN, UserRole.ADMIN] } }
        : { recipientRole: role };

    return {
      $or: [
        { recipientId: userId },
        roleMatch,
        { recipientId: { $exists: false }, recipientRole: { $exists: false } },
      ],
    };
  }

  isAccessibleToUser(
    notification: { recipientId?: Types.ObjectId | string | null; recipientRole?: UserRole | string | null },
    userId: string,
    role: UserRole
  ): boolean {
    if (!notification.recipientId && !notification.recipientRole) {
      return true;
    }
    if (notification.recipientId && String(notification.recipientId) === userId) {
      return true;
    }
    if (notification.recipientRole) {
      if (role === UserRole.SUPER_ADMIN) {
        return (
          notification.recipientRole === UserRole.SUPER_ADMIN ||
          notification.recipientRole === UserRole.ADMIN
        );
      }
      return notification.recipientRole === role;
    }
    return false;
  }

  private resolveDefaultSeverity(type: NotificationType): NotificationSeverity {
    switch (type) {
      case 'MULTI_MONTH_OVERDUE':
      case 'RECONCILIATION_MISMATCH':
      case 'BACKUP_FAILURE':
        return 'CRITICAL';
      case 'SUSPENSION':
      case 'MONTHLY_DUE_UNPAID':
      case 'OVERDUE':
      case 'COLLECTION_EDIT_REQUEST':
      case 'MONTH_END_PENDING':
        return 'WARNING';
      case 'REINSTATEMENT':
      case 'BACKUP_SUCCESS':
      case 'WALLET_CREDIT':
        return 'SUCCESS';
      case 'AGENT_LOGIN':
      case 'AGENT_LOGOUT':
      case 'SYSTEM':
      default:
        return 'INFO';
    }
  }

  private isEventEnabled(type: NotificationType, cfg: NotificationSettingsConfig): boolean {
    switch (type) {
      case 'AGENT_LOGIN':
      case 'AGENT_LOGOUT':
        return cfg.notifyAgentAuthActivity;
      case 'WALLET_CREDIT':
        return cfg.notifyWalletExcessCredit;
      case 'COLLECTION_EDIT_REQUEST':
        return cfg.notifyCollectionEditRequest;
      case 'MONTHLY_DUE_UNPAID':
      case 'MULTI_MONTH_OVERDUE':
      case 'OVERDUE':
        return cfg.notifyOverdueAlerts;
      case 'MONTH_END_PENDING':
        return cfg.notifyMonthEndPending;
      case 'BACKUP_SUCCESS':
      case 'BACKUP_FAILURE':
        return cfg.notifyBackupEvents;
      default:
        return true;
    }
  }

  private isBackgroundSystemType(type: NotificationType): boolean {
    return (
      type === 'MONTHLY_DUE_UNPAID' ||
      type === 'MULTI_MONTH_OVERDUE' ||
      type === 'OVERDUE' ||
      type === 'MONTH_END_PENDING' ||
      type === 'RECONCILIATION_MISMATCH' ||
      type === 'BACKUP_SUCCESS' ||
      type === 'BACKUP_FAILURE'
    );
  }

  /**
   * Dispatches an in-app notification, streams via SSE, triggers web push, and dispatches email for critical alerts.
   */
  async createNotification(params: CreateNotificationParams): Promise<NotificationDocument | null> {
    const cfg = await this.getEffectiveConfig();

    if (!params.bypassPreferenceCheck) {
      if (!this.isEventEnabled(params.type, cfg)) {
        return null;
      }
      if (!cfg.dashboardNotificationsEnabled && !cfg.systemNotificationsEnabled) {
        return null;
      }
      // When system notifications are disabled, suppress automated background system notifications
      if (!cfg.systemNotificationsEnabled && this.isBackgroundSystemType(params.type)) {
        return null;
      }
    }

    const severity = params.severity || this.resolveDefaultSeverity(params.type);
    const shouldDeliverDashboard = params.bypassPreferenceCheck || cfg.dashboardNotificationsEnabled;
    const shouldDeliverSystem = params.bypassPreferenceCheck || cfg.systemNotificationsEnabled;

    let notification: NotificationDocument | null = null;

    if (shouldDeliverDashboard) {
      notification = await NotificationModel.create({
        recipientId: params.recipientId,
        recipientRole: params.recipientRole,
        title: params.title,
        message: params.message,
        type: params.type,
        severity,
        metadata: params.metadata,
        read: false,
      });

      const serialized = notification.toObject();
      notificationBus.emit('notification', serialized);
    }

    if (shouldDeliverSystem) {
      if (params.recipientId) {
        void this.sendPushToUser(params.recipientId, {
          title: params.title,
          body: params.message,
          url: params.metadata?.clientId ? `/clients/${String(params.metadata.clientId)}` : '/notifications',
        });
      } else if (params.recipientRole) {
        void this.sendPushToRole(params.recipientRole, {
          title: params.title,
          body: params.message,
          url: params.metadata?.clientId ? `/clients/${String(params.metadata.clientId)}` : '/notifications',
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

    const query: FilterQuery<NotificationDocument> = this.buildAccessibleFilter(userId, role);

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
      ...this.buildAccessibleFilter(userId, role),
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
      ...this.buildAccessibleFilter(userId, role),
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
        ...this.buildAccessibleFilter(userId, role),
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
      ...this.buildAccessibleFilter(userId, role),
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
      ...this.buildAccessibleFilter(userId, role),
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
    monthEndPendingClients: number;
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

    const monthEndResult = await this.checkMonthEndPendingCollections({ force: false });

    return {
      checkedClients: clients.length,
      currentMonthDueAlerts,
      multiMonthOverdueAlerts,
      graceOverdueAlerts,
      monthEndPendingClients: monthEndResult.pendingCount,
    };
  }

  /**
   * Generates a consolidated Month-End Pending Collection Alert for Super Admin
   * listing clients whose payments for the current calendar month remain uncollected/unpaid.
   */
  async checkMonthEndPendingCollections(options: {
    force?: boolean;
    targetDate?: Date;
  } = {}): Promise<{
    triggered: boolean;
    pendingCount: number;
    totalPendingMinor: number;
    reason?: string;
    notification?: NotificationDocument | null;
  }> {
    const settings = await getSettings();
    const cfg = this.mergeConfig(settings.notificationsConfig);

    if (!options.force && !cfg.notifyMonthEndPending) {
      return { triggered: false, pendingCount: 0, totalPendingMinor: 0, reason: 'Disabled in settings' };
    }

    const tz = settings.timezone || 'Asia/Kolkata';
    const refDate = options.targetDate || new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(refDate);

    const year = Number(parts.find((p) => p.type === 'year')?.value || refDate.getFullYear());
    const month = Number(parts.find((p) => p.type === 'month')?.value || refDate.getMonth() + 1);
    const dayOfMonth = Number(parts.find((p) => p.type === 'day')?.value || refDate.getDate());
    const daysInMonth = new Date(year, month, 0).getDate();
    const windowDays = Math.max(1, Math.min(10, cfg.monthEndAlertDaysBefore || 3));
    const windowStartDay = daysInMonth - (windowDays - 1);

    if (!options.force && dayOfMonth < windowStartDay) {
      return {
        triggered: false,
        pendingCount: 0,
        totalPendingMinor: 0,
        reason: `Month-end window starts on day ${windowStartDay} of month (${month}/${year})`,
      };
    }

    if (!options.force) {
      const existingMonthlySummary = await NotificationModel.findOne({
        type: 'MONTH_END_PENDING',
        'metadata.year': year,
        'metadata.month': month,
      }).lean();

      if (existingMonthlySummary) {
        return {
          triggered: false,
          pendingCount: 0,
          totalPendingMinor: 0,
          reason: 'Month-end pending alert already sent for this month',
        };
      }
    }

    const unpaidDues = await MonthlyDueModel.find({
      year,
      month,
      status: { $in: [MonthlyDueStatus.UNPAID, MonthlyDueStatus.PARTIAL] },
    }).lean();

    if (unpaidDues.length === 0) {
      return {
        triggered: false,
        pendingCount: 0,
        totalPendingMinor: 0,
        reason: 'All clients have paid or cleared this month',
      };
    }

    const clientIds = unpaidDues.map((d) => d.clientId);
    const clients = await ClientModel.find({
      _id: { $in: clientIds },
      status: { $in: [ClientStatus.ACTIVE, ClientStatus.SUSPENDED_TEMPORARY] },
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    })
      .populate('assignedAgentId', 'name')
      .lean();

    const clientById = new Map(clients.map((c) => [c._id.toString(), c]));
    const pendingClients: Array<{
      clientId: string;
      clientCode: string;
      name: string;
      phone: string;
      pendingMinor: number;
      status: string;
      agentName?: string;
    }> = [];

    let totalPendingMinor = 0;

    for (const due of unpaidDues) {
      const c = clientById.get(due.clientId.toString());
      if (!c) continue;

      const pendingMinor = Math.max(
        0,
        due.billedAmountMinor - (due.paidAmountMinor + due.waivedAmountMinor)
      );
      if (pendingMinor <= 0) continue;

      totalPendingMinor += pendingMinor;
      const assigned = c.assignedAgentId as unknown as { name?: string } | undefined;

      pendingClients.push({
        clientId: c._id.toString(),
        clientCode: c.clientCode,
        name: c.name,
        phone: c.phone,
        pendingMinor,
        status: due.status,
        agentName: assigned?.name,
      });
    }

    if (pendingClients.length === 0) {
      return {
        triggered: false,
        pendingCount: 0,
        totalPendingMinor: 0,
        reason: 'No active clients pending payment this month',
      };
    }

    pendingClients.sort((a, b) => b.pendingMinor - a.pendingMinor);

    const monthLabel = new Date(year, month - 1, 1).toLocaleString('en-IN', {
      month: 'long',
      year: 'numeric',
    });

    const previewItems = pendingClients
      .slice(0, 6)
      .map((item) => `${item.name} (${item.clientCode} — ${format(item.pendingMinor)})`)
      .join(', ');
    const remainingText =
      pendingClients.length > 6 ? `, and ${pendingClients.length - 6} more` : '';

    const notification = await this.createNotification({
      recipientRole: UserRole.SUPER_ADMIN,
      title: `Month-End Pending Alert: ${pendingClients.length} Uncollected Client${
        pendingClients.length === 1 ? '' : 's'
      } (${monthLabel})`,
      message: `${pendingClients.length} client${
        pendingClients.length === 1 ? ' has' : 's have'
      } not paid for ${monthLabel} (Total Pending: ${format(
        totalPendingMinor
      )}): ${previewItems}${remainingText}.`,
      type: 'MONTH_END_PENDING',
      severity: dayOfMonth >= daysInMonth ? 'CRITICAL' : 'WARNING',
      bypassPreferenceCheck: options.force ? true : false,
      metadata: {
        year,
        month,
        monthLabel,
        pendingCount: pendingClients.length,
        totalPendingMinor,
        pendingClients,
      },
    });

    return {
      triggered: Boolean(notification),
      pendingCount: pendingClients.length,
      totalPendingMinor,
      notification,
    };
  }

  /**
   * Sends a live diagnostic test notification to verify SSE delivery, toast, desktop push, and chime tone.
   */
  async sendTestNotification(userId: Types.ObjectId): Promise<NotificationDocument | null> {
    const cfg = await this.getEffectiveConfig();
    return this.createNotification({
      recipientId: userId,
      title: 'Live Notification & Chime Test',
      message: `Real-time alert stream connected cleanly (Default tone: "${cfg.defaultTone}", Sound: ${
        cfg.soundEnabled ? 'Enabled' : 'Muted'
      }).`,
      type: 'SYSTEM',
      severity: 'SUCCESS',
      bypassPreferenceCheck: true,
      metadata: {
        isTest: true,
        tone: cfg.defaultTone,
        soundEnabled: cfg.soundEnabled,
      },
    });
  }

  /**
   * Sends Web Push notifications to all active users assigned a target role.
   */
  async sendPushToRole(
    role: UserRole,
    payload: { title: string; body: string; url?: string }
  ): Promise<void> {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
      return;
    }

    try {
      const users = await UserModel.find({
        role,
        status: UserStatus.ACTIVE,
        $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
      })
        .select('_id')
        .lean();

      for (const u of users) {
        await this.sendPushToUser(u._id as Types.ObjectId, payload);
      }
    } catch (err) {
      logger.error({ err, role, msg: 'Error dispatching web push to role' });
    }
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
