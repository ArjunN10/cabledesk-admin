import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'crypto';
import { Types } from 'mongoose';
import { app } from '../../app.js';
import { setupTestDb, teardownTestDb, clearTestDb } from '../../test/setup.js';
import { UserModel } from '../users/user.model.js';
import { ServiceModel } from '../services/service.model.js';
import { ProviderModel } from '../providers/provider.model.js';
import { PlanModel } from '../plans/plan.model.js';
import { ClientModel } from '../clients/client.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { LedgerEntryModel } from '../ledger/ledger.model.js';
import { WalletTransactionModel } from '../wallet/wallet.model.js';
import { hashPassword } from '../../core/security/password.js';
import {
  UserRole,
  UserStatus,
  ClientStatus,
  ServiceType,
  PaymentMethod,
  MonthlyDueStatus,
  LedgerEntryType,
  WalletTransactionType,
} from '@cabledesk/shared';
import type {
  CashBookSummary,
  CollectionVsBilledSummary,
} from './accounts.types.js';
import type {
  RevenueSummary,
  ServiceRevenueBreakdown,
  MonthTrendItem,
} from '../revenue/revenue.types.js';
import type { AgeingReport, OverdueClientItem } from '../dues/dues.types.js';

interface ApiResponse<T = unknown> {
  success: boolean;
  data: T;
  meta?: { total?: number; page?: number; limit?: number; totalPages?: number };
  summary?: {
    totalDebitMinor?: number;
    totalCreditMinor?: number;
    totalInMinor?: number;
    totalOutMinor?: number;
  };
  error?: { code: string; message: string };
}

function asResponse<T>(res: request.Response): ApiResponse<T> {
  return res.body as ApiResponse<T>;
}

describe('Phase 7: Accounts, Revenue, Dues & Reporting Integration Tests', () => {
  let adminToken: string;
  let adminId: string;
  let agentToken: string;
  let clientId: string;
  let dueId: string;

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
      name: 'Field Collector',
      email: 'collector@cabledesk.com',
      phone: '+918888888888',
      passwordHash: agentHash,
      role: UserRole.COLLECTION_AGENT,
      status: UserStatus.ACTIVE,
    });

    const agentLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'collector@cabledesk.com', password: 'AgentPass123!' });
    agentToken = (agentLoginRes.body as { data: { accessToken: string } }).data.accessToken;

    // 4. Create Service, Provider, Plan
    await ServiceModel.create({
      name: 'Digital Cable TV',
      type: ServiceType.CABLE_TV,
      isActive: true,
    });
    const provider = await ProviderModel.create({
      serviceType: ServiceType.CABLE_TV,
      name: 'Star Network',
      isActive: true,
    });
    const plan = await PlanModel.create({
      serviceType: ServiceType.CABLE_TV,
      providerId: provider._id,
      name: 'Premium HD Pack',
      amountMinor: 45000, // ₹450.00
      isActive: true,
    });

    // 5. Create Client with Due
    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth() + 1;

    const client = await ClientModel.create({
      clientCode: 'CL-000101',
      name: 'Rohan Sharma',
      phone: '+919876543210',
      whatsapp: '+919876543210',
      address: 'Flat 101, Sunshine Heights',
      status: ClientStatus.ACTIVE,
      assignedAgentId: agent._id,
      activationDate: new Date(),
      billingStartMonth: {
        year: currentYear,
        month: currentMonth,
      },
      subscriptions: [
        {
          serviceType: ServiceType.CABLE_TV,
          providerId: provider._id,
          planId: plan._id,
          planAmountSnapshotMinor: 45000,
          isActive: true,
          startedAt: new Date(),
        },
      ],
      monthlyAmountMinor: 45000,
      outstandingBalanceMinor: 45000,
      walletBalanceMinor: 10000, // ₹100.00
    });
    clientId = client._id.toString();

    // 6. Create Monthly Due for client
    const due = await MonthlyDueModel.create({
      clientId: client._id,
      year: currentYear,
      month: currentMonth,
      billedAmountMinor: 45000,
      paidAmountMinor: 0,
      waivedAmountMinor: 0,
      status: MonthlyDueStatus.UNPAID,
      dueDate: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000), // 10 days ago (overdue)
      planSnapshot: [
        {
          serviceType: ServiceType.CABLE_TV,
          providerId: provider._id,
          planId: plan._id,
          planName: 'Premium HD Pack',
          amountMinor: 45000,
        },
      ],
    });
    dueId = due._id.toString();

    // 7. Create Ledger entries & Wallet transactions
    await LedgerEntryModel.create({
      clientId: client._id,
      entryType: LedgerEntryType.CHARGE,
      debitMinor: 45000,
      creditMinor: 0,
      refMonthlyDueId: due._id,
      description: `Monthly due for ${currentYear}-${currentMonth}`,
      occurredAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      createdBy: new Types.ObjectId(adminId),
    });

    await WalletTransactionModel.create({
      clientId: client._id,
      type: WalletTransactionType.CREDIT_TOPUP,
      direction: 'IN',
      amountMinor: 10000,
      balanceAfterMinor: 10000,
      note: 'Initial wallet advance',
      occurredAt: new Date(),
      createdBy: new Types.ObjectId(adminId),
    });

    // 8. Record a payment via payment endpoint
    const payRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientId,
        amountMinor: 20000, // ₹200.00 partial payment
        method: PaymentMethod.CASH,
        targetMonth: {
          year: currentYear,
          month: currentMonth,
        },
        remarks: 'Partial cash collection',
        idempotencyKey: randomUUID(),
      });
    expect(payRes.status).toBe(201);
  });

  describe('Accounts Reports', () => {
    it('returns ledger statement with entries and debit/credit totals', async () => {
      const res = await request(app)
        .get(`/api/v1/accounts/ledger?clientId=${clientId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<unknown[]>(res);
      expect(body.success).toBe(true);
      expect(body.data.length).toBeGreaterThan(0);
      expect(body.summary).toBeDefined();
      expect(body.summary?.totalDebitMinor).toBe(45000);
      expect(body.summary?.totalCreditMinor).toBe(20000);
    });

    it('returns wallet statement with transactions and flow summaries', async () => {
      const res = await request(app)
        .get(`/api/v1/accounts/wallet?clientId=${clientId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<unknown[]>(res);
      expect(body.success).toBe(true);
      expect(body.data.length).toBeGreaterThanOrEqual(1);
      expect(body.summary?.totalInMinor).toBe(10000);
    });

    it('returns cash book report grouped by payment methods', async () => {
      const res = await request(app)
        .get('/api/v1/accounts/cash-book')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<CashBookSummary>(res);
      expect(body.success).toBe(true);
      expect(body.data.totalCollectedMinor).toBe(20000);
      expect(body.data.methodTotals[PaymentMethod.CASH]).toBe(20000);
    });

    it('returns collection vs billed report', async () => {
      const currentYear = new Date().getFullYear();
      const currentMonth = new Date().getMonth() + 1;

      const res = await request(app)
        .get(`/api/v1/accounts/collection-vs-billed?year=${currentYear}&month=${currentMonth}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<CollectionVsBilledSummary>(res);
      expect(body.success).toBe(true);
      expect(body.data.totalBilledMinor).toBe(45000);
      expect(body.data.totalCollectedMinor).toBe(20000);
      expect(body.data.outstandingBalanceMinor).toBe(25000);
      expect(body.data.collectionRatePercentage).toBeGreaterThan(0);
    });
  });

  describe('Revenue Analytics', () => {
    it('returns high-level revenue summary', async () => {
      const currentYear = new Date().getFullYear();
      const res = await request(app)
        .get(`/api/v1/revenue/summary?year=${currentYear}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<RevenueSummary>(res);
      expect(body.success).toBe(true);
      expect(body.data.totalBilledMinor).toBe(45000);
      expect(body.data.totalCollectedMinor).toBe(20000);
      expect(body.data.collectionRatePercentage).toBeCloseTo(44.44, 1);
    });

    it('returns revenue breakdown by service', async () => {
      const currentYear = new Date().getFullYear();
      const res = await request(app)
        .get(`/api/v1/revenue/by-service?year=${currentYear}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<ServiceRevenueBreakdown[]>(res);
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data)).toBe(true);
      const cableService = body.data.find((s) => s.serviceType === ServiceType.CABLE_TV);
      expect(cableService).toBeDefined();
      expect(cableService?.billedMinor).toBe(45000);
    });

    it('returns revenue breakdown by area', async () => {
      const currentYear = new Date().getFullYear();
      const res = await request(app)
        .get(`/api/v1/revenue/by-area?year=${currentYear}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<unknown[]>(res);
      expect(body.success).toBe(true);
      expect(body.data).toEqual([]);
    });

    it('returns 12-month revenue trend', async () => {
      const currentYear = new Date().getFullYear();
      const res = await request(app)
        .get(`/api/v1/revenue/trend?year=${currentYear}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<MonthTrendItem[]>(res);
      expect(body.success).toBe(true);
      expect(body.data.length).toBe(12);
    });
  });

  describe('Dues Management & Waivers', () => {
    it('returns ageing report categorized into time buckets', async () => {
      const res = await request(app)
        .get('/api/v1/dues/ageing')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<AgeingReport>(res);
      expect(body.success).toBe(true);
      expect(body.data.totalOverdueMinor).toBe(25000); // 45000 - 20000
      expect(body.data.current_0_30.amountMinor).toBe(25000);
    });

    it('returns overdue clients with personalized WhatsApp links', async () => {
      const res = await request(app)
        .get('/api/v1/dues/overdue')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const body = asResponse<OverdueClientItem[]>(res);
      expect(body.success).toBe(true);
      expect(body.data.length).toBe(1);
      expect(body.data[0]?.clientCode).toBe('CL-000101');
      expect(body.data[0]?.whatsAppReminderUrl).toContain('https://wa.me/919876543210?text=');
    });

    it('waives an unpaid due with ledger entry and balance reduction', async () => {
      const res = await request(app)
        .post(`/api/v1/dues/${dueId}/waive`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          reason: 'Manager approved courtesy waiver for network disruption',
        });

      expect(res.status).toBe(200);
      const body = asResponse<{ status: MonthlyDueStatus; waivedAmountMinor: number }>(res);
      expect(body.success).toBe(true);
      expect(body.data.status).toBe(MonthlyDueStatus.WAIVED);
      expect(body.data.waivedAmountMinor).toBe(25000);

      // Verify client outstanding balance is now 0
      const client = await ClientModel.findById(clientId);
      expect(client?.outstandingBalanceMinor).toBe(0);

      // Verify waiver ledger entry exists
      const waiverEntry = await LedgerEntryModel.findOne({
        clientId,
        entryType: LedgerEntryType.WAIVER,
      });
      expect(waiverEntry).toBeDefined();
      expect(waiverEntry?.creditMinor).toBe(25000);
    });

    it('rejects waiver when due is already fully paid or waived', async () => {
      // Waive the due first
      await request(app)
        .post(`/api/v1/dues/${dueId}/waive`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          reason: 'Initial waiver',
        });

      // Try waiving again
      const res = await request(app)
        .post(`/api/v1/dues/${dueId}/waive`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          reason: 'Duplicate waiver attempt',
        });

      expect(res.status).toBe(400);
      const body = asResponse(res);
      expect(body.error?.code).toBe('INVALID_STATUS');
    });
  });

  describe('Report Exports (CSV, XLSX, PDF)', () => {
    it('exports clients report as CSV', async () => {
      const res = await request(app)
        .get('/api/v1/reports/export/clients?format=csv')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text).toContain('"Client Code","Customer Name"');
      expect(res.text).toContain('CL-000101');
    });

    it('exports clients report as XLSX', async () => {
      const res = await request(app)
        .get('/api/v1/reports/export/clients?format=xlsx')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      expect(res.body).toBeDefined();
    });

    it('exports clients report as PDF', async () => {
      const res = await request(app)
        .get('/api/v1/reports/export/clients?format=pdf')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.body).toBeDefined();
    });

    it('exports collections report as CSV', async () => {
      const res = await request(app)
        .get('/api/v1/reports/export/collections?format=csv')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text).toContain('"Receipt No","Payment Date"');
      expect(res.text).toContain('Rohan Sharma');
    });

    it('exports overdue dues report as CSV', async () => {
      const res = await request(app)
        .get('/api/v1/reports/export/dues?format=csv')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text).toContain('"Client Code","Customer Name","Phone"');
    });

    it('enforces RBAC on export endpoints for unauthorized agents', async () => {
      const res = await request(app)
        .get('/api/v1/reports/export/clients?format=csv')
        .set('Authorization', `Bearer ${agentToken}`);

      expect(res.status).toBe(403);
    });
  });
});
