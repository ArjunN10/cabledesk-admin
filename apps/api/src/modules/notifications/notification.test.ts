import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { app } from '../../app.js';
import { setupTestDb, teardownTestDb, clearTestDb } from '../../test/setup.js';
import { UserModel } from '../users/user.model.js';
import { ServiceModel } from '../services/service.model.js';
import { ProviderModel } from '../providers/provider.model.js';
import { PlanModel } from '../plans/plan.model.js';
import { ClientModel } from '../clients/client.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { NotificationModel } from './notification.model.js';
import { PushSubscriptionModel } from './push-subscription.model.js';
import { hashPassword } from '../../core/security/password.js';
import { runOverdueCheck } from '../../jobs/overdue.job.js';
import { runAutoReinstatement } from '../../jobs/reinstate.job.js';
import { notificationService } from './notification.service.js';
import {
  UserRole,
  UserStatus,
  ClientStatus,
  SuspensionType,
  ServiceType,
  MonthlyDueStatus,
  PaymentMethod,
} from '@cabledesk/shared';

interface ApiResponse<T = unknown> {
  success: boolean;
  data: T;
  unreadCount?: number;
  meta?: { total?: number; page?: number; limit?: number; totalPages?: number };
  error?: { code: string; message: string };
}

function asResponse<T>(res: request.Response): ApiResponse<T> {
  return res.body as ApiResponse<T>;
}

describe('Phase 8: Notifications & Automations Integration Tests', () => {
  let adminToken: string;
  let adminId: string;
  let clientId: string;

  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();

    // 1. Create Super Admin
    const adminHash = await hashPassword('SuperAdminPass123!');
    const admin = await UserModel.create({
      name: 'Super Admin',
      email: 'admin@cabledesk.com',
      phone: '+919999999999',
      passwordHash: adminHash,
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
    });
    adminId = admin._id.toString();

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@cabledesk.com', password: 'SuperAdminPass123!' });
    adminToken = (adminLoginRes.body as { data: { accessToken: string } }).data.accessToken;

    // 3. Create Collection Agent
    const agentHash = await hashPassword('AgentPass123!');
    const agent = await UserModel.create({
      name: 'Field Agent',
      email: 'agent@cabledesk.com',
      phone: '+918888888888',
      passwordHash: agentHash,
      role: UserRole.COLLECTION_AGENT,
      status: UserStatus.ACTIVE,
    });

    // 4. Create Service, Provider, Plan
    await ServiceModel.create({
      name: 'Broadband Fiber',
      type: ServiceType.INTERNET,
      isActive: true,
    });
    const provider = await ProviderModel.create({
      serviceType: ServiceType.INTERNET,
      name: 'FiberFast',
      isActive: true,
    });
    const plan = await PlanModel.create({
      serviceType: ServiceType.INTERNET,
      providerId: provider._id,
      name: '50 Mbps Unlimited',
      amountMinor: 50000, // ₹500.00
      isActive: true,
    });

    // 5. Create Client
    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth() + 1;
    const client = await ClientModel.create({
      clientCode: 'CL-000501',
      name: 'Vikram Patel',
      phone: '+919123456780',
      address: 'Plot 42, Green Avenue',
      status: ClientStatus.ACTIVE,
      assignedAgentId: agent._id,
      activationDate: new Date(),
      billingStartMonth: {
        year: currentYear,
        month: currentMonth,
      },
      subscriptions: [
        {
          serviceType: ServiceType.INTERNET,
          providerId: provider._id,
          planId: plan._id,
          planAmountSnapshotMinor: 50000,
          isActive: true,
          startedAt: new Date(),
        },
      ],
      monthlyAmountMinor: 50000,
      outstandingBalanceMinor: 50000,
      walletBalanceMinor: 0,
    });
    clientId = client._id.toString();
  });

  describe('In-App Notification Center', () => {
    it('returns notifications for user and role with unread count', async () => {
      // Create test notifications
      await NotificationModel.create([
        {
          recipientId: new Types.ObjectId(adminId),
          title: 'Direct Message',
          message: 'Welcome to CableDesk',
          type: 'SYSTEM',
          read: false,
        },
        {
          recipientRole: UserRole.SUPER_ADMIN,
          title: 'Role Alert',
          message: 'Admin broadcast notice',
          type: 'SYSTEM',
          read: false,
        },
      ]);

      const res = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<{ title: string; message: string; read: boolean }[]>(res);
      expect(body.success).toBe(true);
      expect(body.data.length).toBe(2);
      expect(body.unreadCount).toBe(2);
    });

    it('marks a single notification as read', async () => {
      const notif = await NotificationModel.create({
        recipientId: new Types.ObjectId(adminId),
        title: 'Task update',
        message: 'Your report is ready',
        type: 'SYSTEM',
        read: false,
      });

      const res = await request(app)
        .patch(`/api/v1/notifications/${notif._id.toString()}/read`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<{ read: boolean; readAt?: string }>(res);
      expect(body.success).toBe(true);
      expect(body.data.read).toBe(true);
      expect(body.data.readAt).toBeDefined();

      const updated = await NotificationModel.findById(notif._id);
      expect(updated?.read).toBe(true);
    });

    it('marks all accessible notifications as read in bulk', async () => {
      await NotificationModel.create([
        {
          recipientId: new Types.ObjectId(adminId),
          title: 'Alert 1',
          message: 'Notice 1',
          type: 'SYSTEM',
          read: false,
        },
        {
          recipientId: new Types.ObjectId(adminId),
          title: 'Alert 2',
          message: 'Notice 2',
          type: 'SYSTEM',
          read: false,
        },
      ]);

      const res = await request(app)
        .post('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<{ modifiedCount: number }>(res);
      expect(body.success).toBe(true);
      expect(body.data.modifiedCount).toBe(2);

      const unread = await NotificationModel.countDocuments({
        recipientId: new Types.ObjectId(adminId),
        read: false,
      });
      expect(unread).toBe(0);
    });
  });

  describe('Web Push Subscription API', () => {
    it('subscribes and unsubscribes a browser endpoint cleanly', async () => {
      const endpoint = 'https://fcm.googleapis.com/fcm/send/test-token-12345';
      const keys = {
        p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QT9t0A3q8-2_1wT8n_Sbw',
        auth: 'tBHItJI5svbpez7KI4CCXg',
      };

      // Subscribe
      const subRes = await request(app)
        .post('/api/v1/notifications/push/subscribe')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ endpoint, keys });

      expect(subRes.status).toBe(200);
      expect(asResponse(subRes).success).toBe(true);

      const inDb = await PushSubscriptionModel.findOne({ endpoint });
      expect(inDb).toBeDefined();
      expect(inDb?.userId.toString()).toBe(adminId);

      // Unsubscribe
      const unsubRes = await request(app)
        .post('/api/v1/notifications/push/unsubscribe')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ endpoint });

      expect(unsubRes.status).toBe(200);
      expect(asResponse(unsubRes).success).toBe(true);
      const afterUnsub = await PushSubscriptionModel.findOne({ endpoint });
      expect(afterUnsub).toBeNull();
    });

    it('returns the configured VAPID public key', async () => {
      const res = await request(app)
        .get('/api/v1/notifications/push/vapid-key')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<{ publicKey: string | null }>(res);
      expect(body.success).toBe(true);
      expect(body.data).toBeDefined();
    });
  });

  describe('Automated Overdue Cron Evaluation', () => {
    it('generates alerts for dues past the grace period and avoids duplicate alerts', async () => {
      const currentYear = new Date().getFullYear();
      const currentMonth = new Date().getMonth() + 1;

      // Create an overdue due (15 days past due date, grace is default 5 days)
      const due = await MonthlyDueModel.create({
        clientId: new Types.ObjectId(clientId),
        year: currentYear,
        month: currentMonth,
        billedAmountMinor: 50000,
        paidAmountMinor: 0,
        waivedAmountMinor: 0,
        status: MonthlyDueStatus.UNPAID,
        dueDate: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000), // 15 days ago
        planSnapshot: [
          {
            serviceType: ServiceType.INTERNET,
            providerId: new Types.ObjectId(),
            planId: new Types.ObjectId(),
            planName: '50 Mbps Unlimited',
            amountMinor: 50000,
          },
        ],
      });

      // Run overdue check job
      const run1 = await runOverdueCheck();
      expect(run1.alertsCreated).toBe(1);

      // Check alert in DB
      const alert = await NotificationModel.findOne({
        type: 'OVERDUE',
        'metadata.dueId': due._id,
      });
      expect(alert).toBeDefined();
      expect(alert?.title).toContain('Vikram Patel');

      // Run again — must NOT duplicate alert
      const run2 = await runOverdueCheck();
      expect(run2.alertsCreated).toBe(0);
    });
  });

  describe('Automated Temporary Suspension Auto-Reinstatement', () => {
    it('automatically reinstates clients whose temporary suspension period has passed', async () => {
      // Suspend client temporarily with `until` in the past (yesterday)
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);

      await ClientModel.findByIdAndUpdate(clientId, {
        status: ClientStatus.SUSPENDED_TEMPORARY,
        suspension: {
          type: SuspensionType.TEMPORARY,
          reason: 'Customer traveling for a week',
          from: twoDaysAgo,
          until: yesterday,
          by: new Types.ObjectId(adminId),
        },
      });

      // Run auto-reinstatement cron job
      const result = await runAutoReinstatement();
      expect(result.reinstatedCount).toBe(1);

      // Verify client is now ACTIVE and suspension is cleared
      const updated = await ClientModel.findById(clientId);
      expect(updated?.status).toBe(ClientStatus.ACTIVE);
      expect(updated?.suspension).toBeUndefined();

      // Verify remark was added
      const lastRemark = updated?.remarks[updated.remarks.length - 1];
      expect(lastRemark?.text).toContain('Automatically reinstated');

      // Verify notification was generated
      const notif = await NotificationModel.findOne({
        type: 'REINSTATEMENT',
        'metadata.clientId': new Types.ObjectId(clientId),
      });
      expect(notif).toBeDefined();
      expect(notif?.title).toContain('Client Reinstated');
    });
  });

  describe('Live Super Admin Event Alerts, Month-End Pending & Settings Toggles', () => {
    it('notifies Super Admin on Collection Agent login and logout', async () => {
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'agent@cabledesk.com', password: 'AgentPass123!' });
      expect(loginRes.status).toBe(200);
      const agentAccessToken = (loginRes.body as { data: { accessToken: string } }).data.accessToken;

      const loginNotif = await NotificationModel.findOne({ type: 'AGENT_LOGIN' });
      expect(loginNotif).toBeDefined();
      expect(loginNotif?.recipientRole).toBe(UserRole.SUPER_ADMIN);
      expect(loginNotif?.title).toContain('Field Agent');

      // Agent logs out using access token
      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${agentAccessToken}`);
      expect(logoutRes.status).toBe(200);

      const logoutNotif = await NotificationModel.findOne({ type: 'AGENT_LOGOUT' });
      expect(logoutNotif).toBeDefined();
      expect(logoutNotif?.recipientRole).toBe(UserRole.SUPER_ADMIN);
      expect(logoutNotif?.message).toContain('Field Agent');

      // Collection Agent must NOT see Super Admin's agent activity alerts
      const agentNotifsRes = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${agentAccessToken}`);
      const agentList = asResponse<{ type: string }[]>(agentNotifsRes).data;
      expect(agentList.some((n) => n.type === 'AGENT_LOGIN' || n.type === 'AGENT_LOGOUT')).toBe(false);
    });

    it('notifies Super Admin on wallet excess credit and collection edit request when agent collects', async () => {
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;

      await MonthlyDueModel.create({
        clientId: new Types.ObjectId(clientId),
        year: currentYear,
        month: currentMonth,
        billedAmountMinor: 50000,
        paidAmountMinor: 0,
        waivedAmountMinor: 0,
        status: MonthlyDueStatus.UNPAID,
        dueDate: new Date(currentYear, currentMonth - 1, 10),
        planSnapshot: [],
      });

      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'agent@cabledesk.com', password: 'AgentPass123!' });
      const agentToken = (loginRes.body as { data: { accessToken: string } }).data.accessToken;

      // Agent collects ₹700 (₹200 excess goes to client wallet)
      const payRes = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${agentToken}`)
        .send({
          clientId,
          amountMinor: 70000,
          method: PaymentMethod.CASH,
          targetMonth: { year: currentYear, month: currentMonth },
          idempotencyKey: '550e8400-e29b-41d4-a716-446655440000',
        });
      expect(payRes.status).toBe(201);

      const walletNotif = await NotificationModel.findOne({ type: 'WALLET_CREDIT' });
      expect(walletNotif).toBeDefined();
      expect(walletNotif?.recipientRole).toBe(UserRole.SUPER_ADMIN);
      expect(walletNotif?.metadata?.creditedToWalletMinor).toBe(20000);

      // Agent requests collection edit
      const editRes = await request(app)
        .post(`/api/v1/clients/${clientId}/request-collection-edit`)
        .set('Authorization', `Bearer ${agentToken}`)
        .send({ reason: 'Entered ₹700 instead of ₹500 by mistake' });
      expect(editRes.status).toBe(200);

      const editNotif = await NotificationModel.findOne({ type: 'COLLECTION_EDIT_REQUEST' });
      expect(editNotif).toBeDefined();
      expect(editNotif?.recipientRole).toBe(UserRole.SUPER_ADMIN);
      expect(editNotif?.message).toContain('Entered');
    });

    it('generates month-end pending collection summary alert listing unpaid clients', async () => {
      const currentYear = new Date().getFullYear();
      const currentMonth = new Date().getMonth() + 1;

      await MonthlyDueModel.create({
        clientId: new Types.ObjectId(clientId),
        year: currentYear,
        month: currentMonth,
        billedAmountMinor: 50000,
        paidAmountMinor: 0,
        waivedAmountMinor: 0,
        status: MonthlyDueStatus.UNPAID,
        dueDate: new Date(currentYear, currentMonth - 1, 10),
        planSnapshot: [],
      });

      // Trigger during end-of-month window (last day of current month)
      const lastDay = new Date(currentYear, currentMonth, 0);
      const res = await notificationService.checkMonthEndPendingCollections({
        targetDate: lastDay,
        force: false,
      });

      expect(res.triggered).toBe(true);
      expect(res.pendingCount).toBe(1);
      expect(res.totalPendingMinor).toBe(50000);

      const alert = await NotificationModel.findOne({ type: 'MONTH_END_PENDING' });
      expect(alert).toBeDefined();
      expect(alert?.message).toContain('Vikram Patel');
      expect(alert?.message).toContain('CL-000501');
      expect(Array.isArray(alert?.metadata?.pendingClients)).toBe(true);

      // Deduplicated when checked again in the same month
      const secondRun = await notificationService.checkMonthEndPendingCollections({
        targetDate: lastDay,
        force: false,
      });
      expect(secondRun.triggered).toBe(false);

      // On-demand Super Admin endpoint still works cleanly
      const scanRes = await request(app)
        .post('/api/v1/notifications/month-end-scan')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(scanRes.status).toBe(200);
      expect(asResponse<{ pendingCount: number }>(scanRes).data.pendingCount).toBe(1);
    });

    it('persists notification & sound settings and respects false switches across triggers', async () => {
      // Save notification preferences with agent auth notifications & dashboard notifications toggled off
      const patchRes = await request(app)
        .patch('/api/v1/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          notificationsConfig: {
            dashboardNotificationsEnabled: false,
            systemNotificationsEnabled: false,
            soundEnabled: false,
            defaultTone: 'aurora',
            notifyAgentAuthActivity: false,
          },
        });
      expect(patchRes.status).toBe(200);

      const saved = (patchRes.body as {
        data: { notificationsConfig: { soundEnabled: boolean; defaultTone: string; dashboardNotificationsEnabled: boolean } };
      }).data.notificationsConfig;
      expect(saved.soundEnabled).toBe(false);
      expect(saved.defaultTone).toBe('aurora');
      expect(saved.dashboardNotificationsEnabled).toBe(false);

      // Agent logs in while disabled -> NO notification should be stored
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'agent@cabledesk.com', password: 'AgentPass123!' });

      const countDisabled = await NotificationModel.countDocuments({ type: 'AGENT_LOGIN' });
      expect(countDisabled).toBe(0);

      // Re-enable channels & trigger explicit live test notification endpoint
      await request(app)
        .patch('/api/v1/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          notificationsConfig: {
            dashboardNotificationsEnabled: true,
            systemNotificationsEnabled: true,
            soundEnabled: true,
            defaultTone: 'bell',
          },
        });

      const testRes = await request(app)
        .post('/api/v1/notifications/test')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(testRes.status).toBe(200);
      expect(asResponse<{ title: string }>(testRes).data.title).toContain('Live Notification');
    });
  });
});

