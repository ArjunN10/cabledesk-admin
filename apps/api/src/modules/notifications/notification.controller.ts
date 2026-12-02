import type { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { notificationService, notificationBus } from './notification.service.js';
import type { NotificationDocument } from './notification.model.js';
import type { NotificationSettingsConfig } from '@cabledesk/shared';
import { env } from '../../config/env.js';

const SubscribePushSchema = z.object({
  endpoint: z.string().url('A valid URL endpoint is required'),
  keys: z.object({
    p256dh: z.string().min(1, 'p256dh key is required'),
    auth: z.string().min(1, 'auth key is required'),
  }),
});

const UnsubscribePushSchema = z.object({
  endpoint: z.string().url('A valid URL endpoint is required'),
});

export class NotificationController {
  async getNotifications(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = new Types.ObjectId(req.user!.id);
      const role = req.user!.role;
      const unreadOnly = req.query.unreadOnly === 'true';
      const type = typeof req.query.type === 'string' ? req.query.type : undefined;
      const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;

      const result = await notificationService.getNotifications(userId, role, {
        unreadOnly,
        type,
        severity,
        search,
        page,
        limit,
      });

      res.json({
        success: true,
        data: result.notifications,
        unreadCount: result.unreadCount,
        meta: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async getUnreadCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = new Types.ObjectId(req.user!.id);
      const role = req.user!.role;
      const unreadCount = await notificationService.getUnreadCount(userId, role);
      res.json({ success: true, data: { unreadCount } });
    } catch (err) {
      next(err);
    }
  }

  async markAsRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const userId = new Types.ObjectId(req.user!.id);
      const role = req.user!.role;

      const notification = await notificationService.markAsRead(id, userId, role);
      res.json({ success: true, data: notification });
    } catch (err) {
      next(err);
    }
  }

  async markAllAsRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = new Types.ObjectId(req.user!.id);
      const role = req.user!.role;

      const modifiedCount = await notificationService.markAllAsRead(userId, role);
      res.json({ success: true, data: { modifiedCount } });
    } catch (err) {
      next(err);
    }
  }

  async deleteNotification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const userId = new Types.ObjectId(req.user!.id);
      const role = req.user!.role;

      const deleted = await notificationService.deleteNotification(id, userId, role);
      res.json({ success: true, data: { deleted } });
    } catch (err) {
      next(err);
    }
  }

  async clearAllNotifications(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = new Types.ObjectId(req.user!.id);
      const role = req.user!.role;
      const onlyRead = req.query.onlyRead === 'true';

      const deletedCount = await notificationService.clearAllNotifications(userId, role, onlyRead);
      res.json({ success: true, data: { deletedCount } });
    } catch (err) {
      next(err);
    }
  }

  async scanAlerts(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const scanResults = await notificationService.scanAndGenerateDueAlerts();
      res.json({
        success: true,
        data: scanResults,
        message: `Scanned ${scanResults.checkedClients} clients: ${scanResults.currentMonthDueAlerts} current dues, ${scanResults.multiMonthOverdueAlerts} multi-month delinquencies, ${scanResults.graceOverdueAlerts} grace period overdue alerts generated.`,
      });
    } catch (err) {
      next(err);
    }
  }

  async subscribePush(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = new Types.ObjectId(req.user!.id);
      const parsed = SubscribePushSchema.parse(req.body);

      await notificationService.subscribePush(userId, parsed);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  }

  async unsubscribePush(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = new Types.ObjectId(req.user!.id);
      const parsed = UnsubscribePushSchema.parse(req.body);

      await notificationService.unsubscribePush(userId, parsed.endpoint);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  }

  getVapidPublicKey(_req: Request, res: Response): void {
    res.json({
      success: true,
      data: {
        publicKey: env.VAPID_PUBLIC_KEY || null,
      },
    });
  }

  async sendTestNotification(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = new Types.ObjectId(req.user!.id);
      const notification = await notificationService.sendTestNotification(userId);
      res.json({
        success: true,
        data: notification,
        message: 'Live test notification dispatched!',
      });
    } catch (err) {
      next(err);
    }
  }

  async scanMonthEndPending(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await notificationService.checkMonthEndPendingCollections({ force: true });
      res.json({
        success: true,
        data: result,
        message:
          result.pendingCount > 0
            ? `Month-end pending alert created for ${result.pendingCount} uncollected client(s).`
            : result.reason || 'All clients have cleared payments for the current month.',
      });
    } catch (err) {
      next(err);
    }
  }

  async streamNotifications(req: Request, res: Response): Promise<void> {
    const userId = req.user!.id;
    const role = req.user!.role;

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const [unreadCount, notificationsConfig] = await Promise.all([
        notificationService.getUnreadCount(new Types.ObjectId(userId), role),
        notificationService.getEffectiveConfig(),
      ]);
      writeEvent('connected', { unreadCount, notificationsConfig });
    } catch {
      writeEvent('connected', { unreadCount: 0 });
    }

    const onNotification = (notification: NotificationDocument) => {
      if (notificationService.isAccessibleToUser(notification, userId, role)) {
        writeEvent('notification', notification);
      }
    };

    const onSettingsUpdated = (notificationsConfig: NotificationSettingsConfig) => {
      writeEvent('settings_updated', { notificationsConfig });
    };

    notificationBus.on('notification', onNotification);
    notificationBus.on('settings_updated', onSettingsUpdated);

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': ping\n\n');
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      notificationBus.off('notification', onNotification);
      notificationBus.off('settings_updated', onSettingsUpdated);
      if (!res.writableEnded) {
        res.end();
      }
    });
  }
}

export const notificationController = new NotificationController();
