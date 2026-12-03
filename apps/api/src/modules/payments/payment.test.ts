import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'crypto';
import { app } from '../../app.js';
import { setupTestDb, teardownTestDb, clearTestDb } from '../../test/setup.js';
import { UserModel } from '../users/user.model.js';
import { ClientModel, type ClientDocument } from '../clients/client.model.js';
import { ServiceModel } from '../services/service.model.js';
import { ProviderModel } from '../providers/provider.model.js';
import { PlanModel } from '../plans/plan.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { reconcileService } from '../ledger/reconcile.service.js';
import { hashPassword } from '../../core/security/password.js';
import {
  UserRole,
  UserStatus,
  ClientStatus,
  ServiceType,
  PaymentMethod,
  PaymentStatus,
  MonthlyDueStatus,
} from '@cabledesk/shared';

describe('Payment & Billing Engine Integration Tests', () => {
  let adminToken: string;
  let testClient: ClientDocument;

  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();

    // 1. Create Super Admin
    const passwordHash = await hashPassword('SuperAdminPass123!');
    const admin = await UserModel.create({
      name: 'Super Admin',
      email: 'admin@cabledesk.com',
      phone: '+919999999999',
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@cabledesk.com', password: 'SuperAdminPass123!' });

    adminToken = (loginRes.body as { data: { accessToken: string } }).data.accessToken;

    // 2. Setup Service, Provider, Plan
    await ServiceModel.create({
      name: 'Internet Connection',
      type: ServiceType.INTERNET,
      isActive: true,
    });
    const provider = await ProviderModel.create({
      serviceType: ServiceType.INTERNET,
      name: 'Fiber Net',
      isActive: true,
    });
    const plan = await PlanModel.create({
      serviceType: ServiceType.INTERNET,
      providerId: provider._id,
      name: 'Basic 50 Mbps',
      amountMinor: 50000, // ₹500.00
      isActive: true,
    });

    // 3. Create Client starting in Jan 2026
    testClient = await ClientModel.create({
      clientCode: 'CL-000001',
      name: 'Ramesh Kumar',
      address: 'Flat 101, Central Tower',
      phone: '+919876543210',
      assignedAgentId: admin._id,
      monthlyAmountMinor: 50000, // ₹500.00
      activationDate: new Date(2026, 0, 1),
      billingStartMonth: { year: 2026, month: 1 },
      status: ClientStatus.ACTIVE,
      walletBalanceMinor: 0,
      outstandingBalanceMinor: 0,
      subscriptions: [
        {
          serviceType: ServiceType.INTERNET,
          providerId: provider._id,
          planId: plan._id,
          planAmountSnapshotMinor: 50000,
          startedAt: new Date(2026, 0, 1),
          isActive: true,
        },
      ],
    });
  });

  it('should generate dues and preview allocation accurately for Feb collection', async () => {
    // Jan is unpaid (500), Feb is unpaid (500). Total payable = 1000.
    const res = await request(app)
      .get(`/api/v1/payments/preview?clientId=${testClient._id.toString()}&amountMinor=100000&year=2026&month=2`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const body = res.body as {
      success: boolean;
      data: {
        previousPendingMinor: number;
        currentMonthDueMinor: number;
        totalPayableMinor: number;
        allocatedToDuesMinor: number;
        creditedToWalletMinor: number;
      };
    };

    expect(body.success).toBe(true);
    expect(body.data.previousPendingMinor).toBe(50000); // Jan due
    expect(body.data.currentMonthDueMinor).toBe(50000); // Feb due
    expect(body.data.totalPayableMinor).toBe(100000); // Total 1000
    expect(body.data.allocatedToDuesMinor).toBe(100000);
    expect(body.data.creditedToWalletMinor).toBe(0);
  });

  it('should post payment, credit excess to wallet, and be idempotent', async () => {
    const idempotencyKey = randomUUID();

    // Collect 1,200 for Feb (clears Jan 500, Feb 500, and 200 goes to wallet)
    const payRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientId: testClient._id.toString(),
        amountMinor: 120000, // ₹1,200.00
        method: PaymentMethod.UPI,
        targetMonth: { year: 2026, month: 2 },
        remarks: 'Paid via GPay',
        idempotencyKey,
      });

    expect(payRes.status).toBe(201);
    const payData = (payRes.body as {
      data: {
        payment: { receiptNo: string; walletCreditedMinor: number; status: string };
        preview: { creditedToWalletMinor: number };
      };
    }).data;

    expect(payData.payment.status).toBe(PaymentStatus.POSTED);
    expect(payData.payment.walletCreditedMinor).toBe(20000); // ₹200 to wallet
    expect(payData.preview.creditedToWalletMinor).toBe(20000);

    // Verify client denormalized balances
    const updatedClient = await ClientModel.findById(testClient._id);
    expect(updatedClient?.outstandingBalanceMinor).toBe(0);
    expect(updatedClient?.walletBalanceMinor).toBe(20000);

    // Verify MonthlyDues status
    const janDue = await MonthlyDueModel.findOne({ clientId: testClient._id, year: 2026, month: 1 });
    const febDue = await MonthlyDueModel.findOne({ clientId: testClient._id, year: 2026, month: 2 });
    expect(janDue?.status).toBe(MonthlyDueStatus.PAID);
    expect(febDue?.status).toBe(MonthlyDueStatus.PAID);

    // Test Idempotency: Repeating same request returns exact same payment
    const duplicateRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientId: testClient._id.toString(),
        amountMinor: 120000,
        method: PaymentMethod.UPI,
        targetMonth: { year: 2026, month: 2 },
        idempotencyKey,
      });

    expect(duplicateRes.status).toBe(201);
    const duplicateData = (duplicateRes.body as { data: { payment: { receiptNo: string } } }).data;
    expect(duplicateData.payment.receiptNo).toBe(payData.payment.receiptNo);

    // Wallet balance should still be 20000 (not doubled!)
    const clientAfterDupe = await ClientModel.findById(testClient._id);
    expect(clientAfterDupe?.walletBalanceMinor).toBe(20000);
  });

  it('should void payment, restore dues, reverse wallet, and maintain ledger consistency', async () => {
    // 1. Post a payment of 700 for Jan & Feb
    const payRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientId: testClient._id.toString(),
        amountMinor: 70000, // ₹700.00
        method: PaymentMethod.CASH,
        targetMonth: { year: 2026, month: 2 },
        idempotencyKey: randomUUID(),
      });

    expect(payRes.status).toBe(201);
    const paymentId = (payRes.body as { data: { payment: { _id: string } } }).data.payment._id;

    // 2. Void payment
    const voidRes = await request(app)
      .post(`/api/v1/payments/${paymentId}/void`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ voidReason: 'Customer cheque bounced' });

    expect(voidRes.status).toBe(200);
    const voidData = (voidRes.body as { data: { status: string; voidReason: string } }).data;
    expect(voidData.status).toBe(PaymentStatus.VOIDED);
    expect(voidData.voidReason).toBe('Customer cheque bounced');

    // 3. Verify Dues are restored
    const janDue = await MonthlyDueModel.findOne({ clientId: testClient._id, year: 2026, month: 1 });
    const febDue = await MonthlyDueModel.findOne({ clientId: testClient._id, year: 2026, month: 2 });
    expect(janDue?.status).toBe(MonthlyDueStatus.UNPAID);
    expect(janDue?.paidAmountMinor).toBe(0);
    expect(febDue?.status).toBe(MonthlyDueStatus.UNPAID);
    expect(febDue?.paidAmountMinor).toBe(0);

    // 4. Verify Client Balances restored to initial state
    const clientAfterVoid = await ClientModel.findById(testClient._id);
    expect(clientAfterVoid?.outstandingBalanceMinor).toBe(100000); // 1,000 pending (Jan + Feb)
    expect(clientAfterVoid?.walletBalanceMinor).toBe(0);

    // 5. Run Reconciliation Job: Assert 0 mismatches!
    const reconReport = await reconcileService.reconcileAllClients();
    expect(reconReport.mismatchesFound).toBe(0);
  });

  it('should stream downloadable PDF receipt for collected payment', async () => {
    // 1. Post a payment
    const payRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientId: testClient._id.toString(),
        amountMinor: 50000,
        method: PaymentMethod.UPI,
        referenceNo: 'UPI-TXN-998822',
        targetMonth: { year: 2026, month: 1 },
        idempotencyKey: randomUUID(),
      });

    expect(payRes.status).toBe(201);
    const paymentId = (payRes.body as { data: { payment: { _id: string } } }).data.payment._id;

    // 2. Fetch PDF receipt
    const pdfRes = await request(app)
      .get(`/api/v1/payments/${paymentId}/receipt-pdf`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toBe('application/pdf');
    expect(pdfRes.body).toBeInstanceOf(Buffer);
    expect((pdfRes.body as Buffer).slice(0, 4).toString()).toBe('%PDF');
  });

  it('should generate invoice summary & PDF with package amount, overdue due, next month projection, Digital Cable Vision branding, and no wallet line', async () => {
    // Pay partial ₹300 against ₹500 Jan due, leaving ₹200 overdue + next month Feb package ₹500 -> ₹700 next month payable
    const partialRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientId: testClient._id.toString(),
        amountMinor: 30000,
        method: PaymentMethod.UPI,
        referenceNo: 'UPI-PARTIAL-01',
        targetMonth: { year: 2026, month: 1 },
        idempotencyKey: randomUUID(),
      });

    expect(partialRes.status).toBe(201);
    const data = (partialRes.body as {
      data: {
        payment: { _id: string; receiptNo: string };
        remainingOutstandingMinor: number;
        clientMonthlyAmountMinor: number;
        receiptShareText: string;
      };
    }).data;

    expect(data.remainingOutstandingMinor).toBe(20000);
    expect(data.clientMonthlyAmountMinor).toBe(50000);
    expect(data.receiptShareText).toContain('Digital Cable Vision');
    expect(data.receiptShareText).toContain('Package Amount: ₹500.00/mo');
    expect(data.receiptShareText).toContain('Collected By: Admin');
    expect(data.receiptShareText).toContain('Pending / Overdue Due: ₹200.00');
    expect(data.receiptShareText).toContain('Next Month (Feb 2026) Payable: ₹700.00');
    expect(data.receiptShareText).not.toContain('Wallet');

    // Verify PDF streams cleanly
    const pdfRes = await request(app)
      .get(`/api/v1/payments/${data.payment._id}/receipt-pdf`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toBe('application/pdf');
    expect((pdfRes.body as Buffer).slice(0, 4).toString()).toBe('%PDF');

    // Now pay remaining ₹200 -> settled ₹0 overdue -> Next month payable equals package ₹500
    const settleRes = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        clientId: testClient._id.toString(),
        amountMinor: 20000,
        method: PaymentMethod.CASH,
        targetMonth: { year: 2026, month: 1 },
        idempotencyKey: randomUUID(),
      });

    expect(settleRes.status).toBe(201);
    const settledData = (settleRes.body as {
      data: {
        remainingOutstandingMinor: number;
        receiptShareText: string;
      };
    }).data;
    expect(settledData.remainingOutstandingMinor).toBe(0);
    expect(settledData.receiptShareText).toContain('Pending / Overdue Due: ₹0.00 (Settled)');
    expect(settledData.receiptShareText).toContain('Next Month (Feb 2026) Payable: ₹500.00');
  });
});

