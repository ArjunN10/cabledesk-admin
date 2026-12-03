import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'crypto';
import { app } from '../../app.js';
import { setupTestDb, teardownTestDb, clearTestDb } from '../../test/setup.js';
import { UserModel } from '../users/user.model.js';
import { ServiceModel } from '../services/service.model.js';
import { ProviderModel } from '../providers/provider.model.js';
import { PlanModel } from '../plans/plan.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { LedgerEntryModel } from '../ledger/ledger.model.js';
import { NotificationModel } from '../notifications/notification.model.js';
import { ClientModel } from './client.model.js';
import { billingService } from '../billing/billing.service.js';
import { runAutoReinstatement } from '../../jobs/reinstate.job.js';
import { hashPassword } from '../../core/security/password.js';
import {
  UserRole,
  UserStatus,
  ClientStatus,
  SuspensionType,
  ServiceType,
  PaymentMethod,
  PaymentStatus,
  CollectionType,
} from '@cabledesk/shared';

describe('Client Management & 360 View Integration Tests', () => {
  let adminToken: string;
  let agentToken: string;
  let agentId: string;
  let providerId: string;
  let planId: string;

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
    await UserModel.create({
      name: 'Super Admin',
      email: 'admin@cabledesk.com',
      phone: '+919999999999',
      passwordHash: adminHash,
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
    });

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@cabledesk.com', password: 'SuperAdminPass123!' });
    adminToken = (adminLoginRes.body as { data: { accessToken: string } }).data.accessToken;

    // 2. Create Collection Agent
    const agentHash = await hashPassword('AgentPass123!');
    const agent = await UserModel.create({
      name: 'Field Agent',
      email: 'agent@cabledesk.com',
      phone: '+918888888888',
      passwordHash: agentHash,
      role: UserRole.COLLECTION_AGENT,
      status: UserStatus.ACTIVE,
    });
    agentId = agent._id.toString();

    const agentLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'agent@cabledesk.com', password: 'AgentPass123!' });
    agentToken = (agentLoginRes.body as { data: { accessToken: string } }).data.accessToken;

    // 4. Setup Services, Providers, Plans
    await ServiceModel.create({
      name: 'Internet Connection',
      type: ServiceType.INTERNET,
      isActive: true,
    });
    const provider = await ProviderModel.create({
      serviceType: ServiceType.INTERNET,
      name: 'SpeedNet Fiber',
      isActive: true,
    });
    providerId = provider._id.toString();

    const plan = await PlanModel.create({
      serviceType: ServiceType.INTERNET,
      providerId: provider._id,
      name: 'Fiber 100 Mbps',
      amountMinor: 60000, // ₹600.00
      isActive: true,
    });
    planId = plan._id.toString();
  });

  it('should onboard a new client with sequential code, initial dues, payment and wallet top-up', async () => {
    const res = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Rajesh Kumar',
        address: 'Flat 402, Sunshine Heights, Block 12',
        phone: '9876543210',
        whatsapp: '9876543210',
        email: 'rajesh@example.com',
        assignedAgentId: agentId,
        subscriptions: [
          {
            serviceType: ServiceType.INTERNET,
            providerId,
            planId,
            boxNumber: 'ONT-SN-88219',
          },
        ],
        notes: 'VIP customer, preferred collection time evening',
        initialPaymentMinor: 60000, // Pays current month bill ₹600.00
        initialPaymentMethod: PaymentMethod.UPI,
        initialPaymentNote: 'Onboarding UPI payment',
        initialWalletTopupMinor: 10000, // ₹100.00 wallet advance
      });

    expect(res.status).toBe(201);
    const client = (res.body as { data: { clientCode: string; monthlyAmountMinor: number; walletBalanceMinor: number; outstandingBalanceMinor: number; status: string } }).data;
    expect(client.clientCode).toBe('CL-000001');
    expect(client.monthlyAmountMinor).toBe(60000);
    expect(client.walletBalanceMinor).toBe(10000);
    expect(client.outstandingBalanceMinor).toBe(0); // ₹600 billed, ₹600 paid
    expect(client.status).toBe(ClientStatus.ACTIVE);
  });

  it('should onboard a new client with assignedAgentId as null or unassigned', async () => {
    const res = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Direct Counter Client',
        address: 'Shop 12, Market Complex',
        phone: '9876543299',
        collectionType: CollectionType.ONLINE,
        assignedAgentId: null,
        subscriptions: [
          {
            serviceType: ServiceType.INTERNET,
            providerId,
            planId,
          },
        ],
      });

    expect(res.status).toBe(201);
    const client = (res.body as { data: { clientCode: string; status: string } }).data;
    expect(client.clientCode).toBeDefined();
    expect(client.status).toBe(ClientStatus.ACTIVE);
  });

  it('should return 360-degree client view with 12-month calendar grid and activity history', async () => {
    // 1. Create client
    const createRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Anjali Sharma',
        address: 'B-14 Green Park',
        phone: '9811223344',
        assignedAgentId: agentId,
        subscriptions: [
          {
            serviceType: ServiceType.INTERNET,
            providerId,
            planId,
          },
        ],
      });
    expect(createRes.status).toBe(201);
    const clientId = (createRes.body as { data: { _id: string } }).data._id;

    // 2. Fetch 360 view
    const viewRes = await request(app)
      .get(`/api/v1/clients/${clientId}/360`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(viewRes.status).toBe(200);
    const body = viewRes.body as {
      data: {
        client: { _id: string; name: string };
        calendarGrid: {
          year: number;
          months: Array<{ month: number; monthName: string; status: string; billedMinor: number }>;
          yearSummary: { totalBilledMinor: number };
        };
        recentPayments: unknown[];
        recentLedgerEntries: unknown[];
      };
    };

    expect(body.data.client.name).toBe('Anjali Sharma');
    expect(body.data.calendarGrid.months).toHaveLength(12);
    expect(body.data.calendarGrid.months[0]!.monthName).toBe('January');
    expect(body.data.calendarGrid.yearSummary.totalBilledMinor).toBeGreaterThanOrEqual(60000);
  });

  it('should handle temporary and permanent client suspension with strict confirmation', async () => {
    // 1. Create client
    const createRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Vikram Singh',
        address: 'Plot 77, Silver Oaks',
        phone: '9822334455',
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    const clientId = (createRes.body as { data: { _id: string } }).data._id;

    // 2. Temporary suspension
    const suspRes = await request(app)
      .post(`/api/v1/clients/${clientId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: SuspensionType.TEMPORARY,
        reason: 'Customer traveling for 1 month',
      });
    expect(suspRes.status).toBe(200);
    expect((suspRes.body as { data: { status: string } }).data.status).toBe(ClientStatus.SUSPENDED_TEMPORARY);

    // 3. Reinstate
    const reinRes = await request(app)
      .post(`/api/v1/clients/${clientId}/reinstate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(reinRes.status).toBe(200);
    expect((reinRes.body as { data: { status: string } }).data.status).toBe(ClientStatus.ACTIVE);

    // 4. Permanent suspension with mismatched confirmation name -> 400
    const failPermRes = await request(app)
      .post(`/api/v1/clients/${clientId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: SuspensionType.PERMANENT,
        reason: 'Relocated to another city',
        confirmationName: 'Wrong Name',
      });
    expect(failPermRes.status).toBe(400);

    // 5. Permanent suspension with matching confirmation name -> 200
    const succPermRes = await request(app)
      .post(`/api/v1/clients/${clientId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: SuspensionType.PERMANENT,
        reason: 'Relocated to another city',
        confirmationName: 'Vikram Singh',
      });
    expect(succPermRes.status).toBe(200);
    expect((succPermRes.body as { data: { status: string } }).data.status).toBe(ClientStatus.SUSPENDED_PERMANENT);
  });

  it('should add remarks to client thread and update client details', async () => {
    const createRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Suresh Patel',
        address: 'Shop 12, Market Complex',
        phone: '9833445566',
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    const clientId = (createRes.body as { data: { _id: string } }).data._id;

    // Add remark
    const remarkRes = await request(app)
      .post(`/api/v1/clients/${clientId}/remarks`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ text: 'Customer called asking for optical power check' });
    expect(remarkRes.status).toBe(200);
    const remarks = (remarkRes.body as { data: Array<{ text: string }> }).data;
    expect(remarks).toHaveLength(1);
    expect(remarks[0]!.text).toContain('optical power check');

    // Update details
    const updateRes = await request(app)
      .patch(`/api/v1/clients/${clientId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ address: 'Shop 14, Market Complex (Relocated next door)' });
    expect(updateRes.status).toBe(200);
    expect((updateRes.body as { data: { address: string } }).data.address).toContain('Shop 14');
  });

  it('should enforce soft delete protection: block deletion if outstanding dues exist', async () => {
    // Client created without payment has ₹600 outstanding
    const createRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Sunil Verma',
        address: 'House 88, Green Valley',
        phone: '9844556677',
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    const clientId = (createRes.body as { data: { _id: string } }).data._id;

    // Attempt delete -> must fail with 400 HAS_OUTSTANDING_BALANCE
    const delRes = await request(app)
      .delete(`/api/v1/clients/${clientId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(400);
    expect((delRes.body as { error: { code: string } }).error.code).toBe('HAS_OUTSTANDING_BALANCE');

    // Pay off the due
    const now = new Date();
    const payRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientId,
        amountMinor: 60000,
        method: PaymentMethod.CASH,
        targetMonth: { year: now.getFullYear(), month: now.getMonth() + 1 },
        idempotencyKey: randomUUID(),
      });
    expect(payRes.status).toBe(201);

    // Attempt delete again -> should succeed
    const delSuccRes = await request(app)
      .delete(`/api/v1/clients/${clientId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delSuccRes.status).toBe(200);
    expect((delSuccRes.body as { data: { deleted: boolean } }).data.deleted).toBe(true);

    // Client should now return 404
    const getRes = await request(app)
      .get(`/api/v1/clients/${clientId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(getRes.status).toBe(404);
  });

  it('should enforce collection agent scoping: agent only sees assigned clients', async () => {
    // Client 1: assigned to agent
    const client1Res = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Agent Client 1',
        address: 'Central Street',
        phone: '9855667788',
        assignedAgentId: agentId,
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    const client1Id = (client1Res.body as { data: { _id: string } }).data._id;

    // Client 2: unassigned
    const client2Res = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Unassigned Client 2',
        address: 'North Street',
        phone: '9866778899',
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    const client2Id = (client2Res.body as { data: { _id: string } }).data._id;

    // Agent lists clients: should only see Client 1
    const listRes = await request(app)
      .get('/api/v1/clients')
      .set('Authorization', `Bearer ${agentToken}`);
    expect(listRes.status).toBe(200);
    const clients = (listRes.body as { data: Array<{ _id: string }> }).data;
    const clientIds = clients.map((c) => c._id);
    expect(clientIds).toContain(client1Id);
    expect(clientIds).not.toContain(client2Id);

    // Agent tries to get Client 2 directly: should get 403 Forbidden
    const get2Res = await request(app)
      .get(`/api/v1/clients/${client2Id}`)
      .set('Authorization', `Bearer ${agentToken}`);
    expect(get2Res.status).toBe(403);
  });

  it('should sort clients in ascending and descending order by name and outstandingBalanceMinor', async () => {
    const cAlphaRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Alpha Cable',
        address: 'Lane 1',
        phone: '9800000001',
        monthlyAmountMinor: 30000,
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId, amountMinor: 30000 }],
      });
    expect(cAlphaRes.status).toBe(201);

    const cZetaRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'zeta Broadband',
        address: 'Lane 2',
        phone: '9800000002',
        monthlyAmountMinor: 80000,
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId, amountMinor: 80000 }],
      });
    expect(cZetaRes.status).toBe(201);

    // Name Ascending (case-insensitive)
    const ascRes = await request(app)
      .get('/api/v1/clients?sortBy=name&sortOrder=asc')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ascRes.status).toBe(200);
    const ascNames = (ascRes.body as { data: Array<{ name: string }> }).data.map((c) => c.name);
    expect(ascNames).toEqual(['Alpha Cable', 'zeta Broadband']);

    // Name Descending
    const descRes = await request(app)
      .get('/api/v1/clients?sortBy=name&sortOrder=desc')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(descRes.status).toBe(200);
    const descNames = (descRes.body as { data: Array<{ name: string }> }).data.map((c) => c.name);
    expect(descNames).toEqual(['zeta Broadband', 'Alpha Cable']);

    // Monthly Amount Descending
    const feeDescRes = await request(app)
      .get('/api/v1/clients?sortBy=monthlyAmountMinor&sortOrder=desc')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(feeDescRes.status).toBe(200);
    const feeDescNames = (feeDescRes.body as { data: Array<{ name: string }> }).data.map((c) => c.name);
    expect(feeDescNames).toEqual(['zeta Broadband', 'Alpha Cable']);
  });

  it('should filter clients by From-To collection date range and ignore voided/out-of-range payments', async () => {
    const c1Res = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'In-Range Payer A',
        address: 'Street A',
        phone: '9811000001',
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    const c1Id = (c1Res.body as { data: { _id: string } }).data._id;

    const c2Res = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'In-Range Payer B',
        address: 'Street B',
        phone: '9811000002',
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    const c2Id = (c2Res.body as { data: { _id: string } }).data._id;

    const c3Res = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Out-Of-Range & Void Payer C',
        address: 'Street C',
        phone: '9811000003',
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    const c3Id = (c3Res.body as { data: { _id: string } }).data._id;

    // Payments in Nov 10 - Nov 20 window vs outside
    await PaymentModel.create([
      {
        receiptNo: 'RCP-TEST-1',
        clientId: c1Id,
        agentId,
        amountReceivedMinor: 40000,
        method: PaymentMethod.CASH,
        collectedAt: new Date('2026-11-12T10:00:00.000+05:30'),
        targetMonth: { year: 2026, month: 11 },
        status: PaymentStatus.POSTED,
        idempotencyKey: randomUUID(),
      },
      {
        receiptNo: 'RCP-TEST-2',
        clientId: c1Id,
        agentId,
        amountReceivedMinor: 25000,
        method: PaymentMethod.UPI,
        collectedAt: new Date('2026-11-18T18:30:00.000+05:30'),
        targetMonth: { year: 2026, month: 11 },
        status: PaymentStatus.POSTED,
        idempotencyKey: randomUUID(),
      },
      {
        receiptNo: 'RCP-TEST-3',
        clientId: c2Id,
        agentId,
        amountReceivedMinor: 90000,
        method: PaymentMethod.CASH,
        collectedAt: new Date('2026-11-15T12:00:00.000+05:30'),
        targetMonth: { year: 2026, month: 11 },
        status: PaymentStatus.POSTED,
        idempotencyKey: randomUUID(),
      },
      // Out of range (Oct)
      {
        receiptNo: 'RCP-TEST-4',
        clientId: c3Id,
        agentId,
        amountReceivedMinor: 50000,
        method: PaymentMethod.CASH,
        collectedAt: new Date('2026-10-25T12:00:00.000+05:30'),
        targetMonth: { year: 2026, month: 10 },
        status: PaymentStatus.POSTED,
        idempotencyKey: randomUUID(),
      },
      // Voided inside Nov range
      {
        receiptNo: 'RCP-TEST-5',
        clientId: c3Id,
        agentId,
        amountReceivedMinor: 75000,
        method: PaymentMethod.CASH,
        collectedAt: new Date('2026-11-14T12:00:00.000+05:30'),
        targetMonth: { year: 2026, month: 11 },
        status: PaymentStatus.VOIDED,
        idempotencyKey: randomUUID(),
      },
    ]);

    const res = await request(app)
      .get(
        '/api/v1/clients?collectionFrom=2026-11-10&collectionTo=2026-11-20&sortBy=periodCollectedMinor&sortOrder=desc'
      )
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const body = res.body as {
      data: Array<{ _id: string; name: string; periodCollectedMinor: number; periodPaymentsCount: number }>;
      summary: { periodCollectedTotalMinor: number; periodPaymentsTotalCount: number; dateFilterActive: boolean };
    };

    expect(body.data.map((c) => c._id)).toEqual([c2Id, c1Id]);
    expect(body.data[0]?.periodCollectedMinor).toBe(90000);
    expect(body.data[1]?.periodCollectedMinor).toBe(65000);
    expect(body.data[1]?.periodPaymentsCount).toBe(2);
    expect(body.summary.dateFilterActive).toBe(true);
    expect(body.summary.periodCollectedTotalMinor).toBe(155000);
    expect(body.summary.periodPaymentsTotalCount).toBe(3);

    // Ascending order by collected amount
    const ascRes = await request(app)
      .get(
        '/api/v1/clients?collectionFrom=2026-11-10&collectionTo=2026-11-20&sortBy=periodCollectedMinor&sortOrder=asc'
      )
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ascRes.status).toBe(200);
    expect((ascRes.body as { data: Array<{ _id: string }> }).data.map((c) => c._id)).toEqual([
      c1Id,
      c2Id,
    ]);
  });

  it('should stop billing during suspension, mark passed suspended months as SUSPENDED, record history dates, and resume billing only from reactivation month', async () => {
    const createRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Suspended Cycle Client',
        address: 'House 21, Garden View',
        phone: '9899887766',
        activationDate: '2025-01-01T00:00:00.000Z',
        billingStartMonth: { year: 2025, month: 1 },
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    expect(createRes.status).toBe(201);
    const clientId = (createRes.body as { data: { _id: string } }).data._id;

    // createClient generates dues from Jan 2025 through current month; verify Jan & Feb exist
    const duesBeforeSusp = await MonthlyDueModel.find({ clientId }).sort({ year: 1, month: 1 });
    expect(duesBeforeSusp.some((d) => d.year === 2025 && d.month === 1)).toBe(true);
    expect(duesBeforeSusp.some((d) => d.year === 2025 && d.month === 2)).toBe(true);

    // Suspend effective Feb 5, 2025
    const suspRes = await request(app)
      .post(`/api/v1/clients/${clientId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: SuspensionType.TEMPORARY,
        reason: 'Customer traveling abroad',
        from: '2025-02-05T00:00:00.000Z',
      });
    expect(suspRes.status).toBe(200);

    // Feb 2025 untouched unpaid due should be stopped/reversed; only Jan 2025 due remains
    const duesWhileSusp = await MonthlyDueModel.find({ clientId }).sort({ year: 1, month: 1 });
    expect(duesWhileSusp.map((d) => `${d.year}-${d.month}`)).toEqual(['2025-1']);

    // Attempting to generate dues through Apr 2025 while suspended should create nothing
    const suspendedDoc = await ClientModel.findById(clientId);
    await billingService.ensureDuesUpTo(suspendedDoc!, 2025, 4);
    const duesAfterAttempt = await MonthlyDueModel.find({ clientId }).sort({ year: 1, month: 1 });
    expect(duesAfterAttempt.map((d) => `${d.year}-${d.month}`)).toEqual(['2025-1']);

    // Reinstate client effective May 10, 2025 -> should restart billing ONLY from May 2025
    const reinRes = await request(app)
      .post(`/api/v1/clients/${clientId}/reinstate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        resumedAt: '2025-05-10T00:00:00.000Z',
        note: 'Client returned and requested reconnection',
      });
    expect(reinRes.status).toBe(200);

    const reinBody = reinRes.body as {
      data: {
        status: string;
        suspension?: unknown;
        lastReactivatedAt?: string;
        suspensionHistory: Array<{
          type: string;
          reason: string;
          from: string;
          resumedAt?: string;
          resumptionType?: string;
          resumedNote?: string;
          billingPausedFromMonth?: { year: number; month: number };
          billingResumedFromMonth?: { year: number; month: number };
        }>;
      };
    };
    expect(reinBody.data.status).toBe(ClientStatus.ACTIVE);
    expect(reinBody.data.suspension).toBeUndefined();
    expect(reinBody.data.lastReactivatedAt).toBeTruthy();
    expect(reinBody.data.suspensionHistory).toHaveLength(1);
    expect(reinBody.data.suspensionHistory[0]?.resumptionType).toBe('MANUAL');
    expect(reinBody.data.suspensionHistory[0]?.resumedNote).toBe(
      'Client returned and requested reconnection'
    );
    expect(reinBody.data.suspensionHistory[0]?.billingPausedFromMonth).toEqual({
      year: 2025,
      month: 2,
    });
    expect(reinBody.data.suspensionHistory[0]?.billingResumedFromMonth).toEqual({
      year: 2025,
      month: 5,
    });

    // Verify Feb, Mar, Apr 2025 were NOT back-billed; billing restarted on May 2025
    const duesAfterReinstate = await MonthlyDueModel.find({ clientId }).sort({ year: 1, month: 1 });
    expect(duesAfterReinstate.map((d) => `${d.year}-${d.month}`)).toEqual(['2025-1', '2025-5']);

    // Subsequent billing run in June 2025 bills June only (never back-billing Feb-Apr)
    const activeDoc = await ClientModel.findById(clientId);
    await billingService.ensureDuesUpTo(activeDoc!, 2025, 6);
    const duesAfterJune = await MonthlyDueModel.find({ clientId }).sort({ year: 1, month: 1 });
    expect(duesAfterJune.map((d) => `${d.year}-${d.month}`)).toEqual([
      '2025-1',
      '2025-5',
      '2025-6',
    ]);

    // Verify 360 Calendar Grid renders Feb-Apr 2025 as SUSPENDED
    const viewRes = await request(app)
      .get(`/api/v1/clients/${clientId}/360?year=2025`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(viewRes.status).toBe(200);

    const viewBody = viewRes.body as {
      data: {
        calendarGrid: {
          months: Array<{
            month: number;
            status: string;
            statusLabel?: string;
            billedMinor: number;
            suspensionInfo?: { from: string; resumedAt?: string; reason: string };
          }>;
          yearSummary: { suspendedMonthsCount?: number };
        };
      };
    };

    const m1 = viewBody.data.calendarGrid.months.find((m) => m.month === 1);
    const m2 = viewBody.data.calendarGrid.months.find((m) => m.month === 2);
    const m3 = viewBody.data.calendarGrid.months.find((m) => m.month === 3);
    const m4 = viewBody.data.calendarGrid.months.find((m) => m.month === 4);
    const m5 = viewBody.data.calendarGrid.months.find((m) => m.month === 5);

    expect(m1?.status).toBe('UNPAID');
    expect(m2?.status).toBe('SUSPENDED');
    expect(m2?.statusLabel).toBe('Suspended');
    expect(m2?.billedMinor).toBe(0);
    expect(m2?.suspensionInfo?.reason).toBe('Customer traveling abroad');
    expect(m3?.status).toBe('SUSPENDED');
    expect(m4?.status).toBe('SUSPENDED');
    expect(m5?.status).toBe('UNPAID');
    expect(viewBody.data.calendarGrid.yearSummary.suspendedMonthsCount).toBe(3);
  });

  it('should auto-reinstate expired temporary suspensions via runAutoReinstatement and preserve history', async () => {
    const createRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Auto Resume Client',
        address: 'Plot 5, Lake Road',
        phone: '9877112233',
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    expect(createRes.status).toBe(201);
    const clientId = (createRes.body as { data: { _id: string } }).data._id;

    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const oneDayAgo = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);

    const suspRes = await request(app)
      .post(`/api/v1/clients/${clientId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: SuspensionType.TEMPORARY,
        reason: 'Short scheduled pause',
        from: twoDaysAgo.toISOString(),
        until: oneDayAgo.toISOString(),
      });
    expect(suspRes.status).toBe(200);

    const result = await runAutoReinstatement();
    expect(result.reinstatedCount).toBeGreaterThanOrEqual(1);

    const updated = await ClientModel.findById(clientId);
    expect(updated?.status).toBe(ClientStatus.ACTIVE);
    expect(updated?.suspension).toBeUndefined();
    expect(updated?.lastReactivatedAt).toBeTruthy();
    expect(updated?.suspensionHistory).toHaveLength(1);
    expect(updated?.suspensionHistory[0]?.resumptionType).toBe('AUTOMATIC');
    expect(updated?.suspensionHistory[0]?.resumedAt).toBeTruthy();

    // Current month's due should be resumed after automatic reactivation
    const now = new Date();
    const currentDue = await MonthlyDueModel.findOne({
      clientId,
      year: now.getFullYear(),
      month: now.getMonth() + 1,
    });
    expect(currentDue).toBeTruthy();
  });

  it('should automatically register today suspension & activation timestamps and maintain exact ledger and due financial reconciliation', async () => {
    // 1. Onboard client with 1 prior month + current month due
    const now = new Date();
    const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const createRes = await request(app)
      .post('/api/v1/clients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Financial Precision Client',
        address: 'Lane 9, Ocean View',
        phone: '9855443322',
        activationDate: prevMonthDate.toISOString(),
        billingStartMonth: {
          year: prevMonthDate.getFullYear(),
          month: prevMonthDate.getMonth() + 1,
        },
        subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
      });
    expect(createRes.status).toBe(201);
    const createdClient = (createRes.body as { data: { _id: string; monthlyAmountMinor: number; outstandingBalanceMinor: number } }).data;
    const clientId = createdClient._id;
    const monthlyFee = createdClient.monthlyAmountMinor;
    expect(createdClient.outstandingBalanceMinor).toBe(monthlyFee * 2);

    // 2. Suspend WITHOUT sending `from` -> server registers exact current date & stops current month's unpaid due, keeping prior month untouched
    const beforeSusp = Date.now();
    const suspRes = await request(app)
      .post(`/api/v1/clients/${clientId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: SuspensionType.TEMPORARY,
        reason: 'Immediate temporary pause requested today',
      });
    expect(suspRes.status).toBe(200);
    const afterSusp = Date.now();

    const suspClient = await ClientModel.findById(clientId);
    expect(suspClient?.suspension?.from).toBeTruthy();
    const recordedFromMs = new Date(suspClient!.suspension!.from).getTime();
    expect(recordedFromMs).toBeGreaterThanOrEqual(beforeSusp - 2000);
    expect(recordedFromMs).toBeLessThanOrEqual(afterSusp + 2000);

    // Prior month's UNPAID due remains (1 * monthlyFee); current month stopped cleanly
    const duesAfterSusp = await MonthlyDueModel.find({ clientId });
    expect(duesAfterSusp).toHaveLength(1);
    expect(duesAfterSusp[0]?.year).toBe(prevMonthDate.getFullYear());
    expect(duesAfterSusp[0]?.month).toBe(prevMonthDate.getMonth() + 1);
    expect(suspClient?.outstandingBalanceMinor).toBe(monthlyFee);

    // Ledger entries (2 CHARGE - 1 ADJUSTMENT = 1 * monthlyFee) reconcile with outstandingBalanceMinor
    const ledgerAfterSusp = await LedgerEntryModel.find({ clientId });
    const netLedgerAfterSusp = ledgerAfterSusp.reduce(
      (sum, entry) => sum + entry.debitMinor - entry.creditMinor,
      0
    );
    expect(netLedgerAfterSusp).toBe(monthlyFee);

    // 3. Un-suspend / Activate WITHOUT sending `resumedAt` -> server registers exact activation timestamp & resumes current month billing
    const beforeRein = Date.now();
    const reinRes = await request(app)
      .post(`/api/v1/clients/${clientId}/reinstate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        note: 'Client requested immediate reactivation',
      });
    expect(reinRes.status).toBe(200);
    const afterRein = Date.now();

    const activeClient = await ClientModel.findById(clientId);
    expect(activeClient?.status).toBe(ClientStatus.ACTIVE);
    expect(activeClient?.lastReactivatedAt).toBeTruthy();
    const reactivatedMs = new Date(activeClient!.lastReactivatedAt!).getTime();
    expect(reactivatedMs).toBeGreaterThanOrEqual(beforeRein - 2000);
    expect(reactivatedMs).toBeLessThanOrEqual(afterRein + 2000);
    expect(activeClient?.suspensionHistory).toHaveLength(1);
    expect(activeClient?.suspensionHistory[0]?.resumedAt).toBeTruthy();
    expect(activeClient?.suspensionHistory[0]?.resumptionType).toBe('MANUAL');

    // Billing resumed cleanly for current month: 2 unpaid dues (prior + current) and ledger matches exactly
    const duesAfterRein = await MonthlyDueModel.find({ clientId });
    expect(duesAfterRein).toHaveLength(2);
    expect(activeClient?.outstandingBalanceMinor).toBe(monthlyFee * 2);

    const ledgerAfterRein = await LedgerEntryModel.find({ clientId });
    const netLedgerAfterRein = ledgerAfterRein.reduce(
      (sum, entry) => sum + entry.debitMinor - entry.creditMinor,
      0
    );
    expect(netLedgerAfterRein).toBe(monthlyFee * 2);
  });

  it('should send 1-day pre-alert once and auto-activate multiple clients independently without conflict', async () => {
    const createClient = async (name: string, phone: string) => {
      const res = await request(app)
        .post('/api/v1/clients')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name,
          address: 'Sector 4',
          phone,
          subscriptions: [{ serviceType: ServiceType.INTERNET, providerId, planId }],
        });
      expect(res.status).toBe(201);
      return (res.body as { data: { _id: string } }).data._id;
    };

    const clientAId = await createClient('PreAlert Tomorrow Client', '9811000001');
    const clientBId = await createClient('Future Suspended Client', '9811000002');
    const clientCId = await createClient('Deadline Elapsed Client', '9811000003');

    const in12Hours = new Date(Date.now() + 12 * 60 * 60 * 1000);
    const in72Hours = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);

    // Suspend A (12h until activation -> within 24h pre-alert window)
    expect(
      (
        await request(app)
          .post(`/api/v1/clients/${clientAId}/suspend`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            type: SuspensionType.TEMPORARY,
            reason: 'Pre-alert schedule test',
            until: in12Hours.toISOString(),
          })
      ).status
    ).toBe(200);

    // Suspend B (72h until activation -> neither pre-alert nor activation yet)
    expect(
      (
        await request(app)
          .post(`/api/v1/clients/${clientBId}/suspend`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            type: SuspensionType.TEMPORARY,
            reason: 'Future schedule test',
            until: in72Hours.toISOString(),
          })
      ).status
    ).toBe(200);

    // Suspend C directly with expired deadline (`until` = 5 mins ago)
    await request(app)
      .post(`/api/v1/clients/${clientCId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: SuspensionType.TEMPORARY,
        reason: 'Expired deadline test',
        from: new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString(),
        until: fiveMinAgo.toISOString(),
      });

    // Run cron pass 1 -> A gets Pre-Alert, B untouched, C auto-activates
    const run1 = await runAutoReinstatement();
    expect(run1.preAlertCount).toBe(1);
    expect(run1.reinstatedCount).toBe(1);

    // Run cron pass 2 -> idempotent, 0 duplicate pre-alerts, 0 duplicate activations
    const run2 = await runAutoReinstatement();
    expect(run2.preAlertCount).toBe(0);
    expect(run2.reinstatedCount).toBe(0);

    const [clientA, clientB, clientC] = await Promise.all([
      ClientModel.findById(clientAId),
      ClientModel.findById(clientBId),
      ClientModel.findById(clientCId),
    ]);

    expect(clientA?.status).toBe(ClientStatus.SUSPENDED_TEMPORARY);
    expect(clientA?.suspension?.preActivationNotifiedAt).toBeTruthy();

    expect(clientB?.status).toBe(ClientStatus.SUSPENDED_TEMPORARY);
    expect(clientB?.suspension?.preActivationNotifiedAt).toBeUndefined();

    expect(clientC?.status).toBe(ClientStatus.ACTIVE);
    expect(clientC?.suspension).toBeUndefined();
    expect(clientC?.suspensionHistory[0]?.resumptionType).toBe('AUTOMATIC');

    // Verify Super Admin received BOTH distinct notifications:
    // 1) Pre-Alert for Client A
    const preAlertNotif = await NotificationModel.findOne({
      recipientRole: UserRole.SUPER_ADMIN,
      'metadata.event': 'AUTO_REINSTATE_PRE_ALERT',
      'metadata.clientId': clientA!._id,
    });
    expect(preAlertNotif).toBeDefined();
    expect(preAlertNotif?.title).toContain('Pre-Alert');

    // 2) Auto-Activation completion notification for Client C
    const activatedNotif = await NotificationModel.findOne({
      recipientRole: UserRole.SUPER_ADMIN,
      'metadata.event': 'AUTO_REINSTATE_COMPLETED',
      'metadata.clientId': clientC!._id,
    });
    expect(activatedNotif).toBeDefined();
    expect(activatedNotif?.title).toContain('Client Reinstated (Auto Schedule)');
  });
});
