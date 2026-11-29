import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../../app.js';
import { setupTestDb, teardownTestDb, clearTestDb } from '../../test/setup.js';
import { UserModel } from '../users/user.model.js';
import { hashPassword } from '../../core/security/password.js';
import { getNextSequence, formatClientCode, formatReceiptNo } from '../counters/counter.model.js';
import { UserRole, UserStatus, ServiceType, ProrationMode } from '@cabledesk/shared';

describe('Catalogue & Settings Integration Tests', () => {
  let adminToken: string;

  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();

    // Create and login Super Admin
    const passwordHash = await hashPassword('SuperAdminPass123!');
    await UserModel.create({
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
  });

  it('should list default services (Internet, Cable)', async () => {
    const res = await request(app)
      .get('/api/v1/services')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    const body = res.body as { success: boolean; data: Array<{ type: string }> };
    expect(body.success).toBe(true);
    expect(body.data.length).toBe(2);
    const types = body.data.map((s) => s.type);
    expect(types).toContain(ServiceType.INTERNET);
    expect(types).toContain(ServiceType.CABLE_TV);
  });

  it('should create a provider, then create a plan in minor units', async () => {
    // 1. Create Provider
    const providerRes = await request(app)
      .post('/api/v1/providers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        serviceType: ServiceType.INTERNET,
        name: 'Airtel Fiber',
        contact: '+919800000000',
      });

    expect(providerRes.status).toBe(201);
    const providerId = (providerRes.body as { data: { _id: string } }).data._id;

    // 2. Create Plan with minor units
    const planRes = await request(app)
      .post('/api/v1/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        serviceType: ServiceType.INTERNET,
        providerId,
        name: '100 Mbps Unlimited',
        amountMinor: 59900, // ₹599.00
      });

    expect(planRes.status).toBe(201);
    const planData = (planRes.body as { data: { amountMinor: number; name: string } }).data;
    expect(planData.amountMinor).toBe(59900);
    expect(planData.name).toBe('100 Mbps Unlimited');

    // 3. List Plans
    const listRes = await request(app)
      .get(`/api/v1/plans?providerId=${providerId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    const plansList = (listRes.body as { data: Array<{ amountMinor: number }> }).data;
    expect(plansList.length).toBe(1);
    expect(plansList[0]!.amountMinor).toBe(59900);
  });

  it('should create areas and enforce unique area code', async () => {
    const areaRes1 = await request(app)
      .post('/api/v1/areas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'North Sector 1', code: 'NS-01' });

    expect(areaRes1.status).toBe(201);

    // Duplicate code should fail
    const areaRes2 = await request(app)
      .post('/api/v1/areas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'North Sector Duplicate', code: 'ns-01' });

    expect(areaRes2.status).toBe(409);
    const errorBody = areaRes2.body as { error: { code: string } };
    expect(errorBody.error.code).toBe('AREA_EXISTS');
  });

  it('should fetch and update system settings', async () => {
    // 1. Get initial settings
    const getRes = await request(app)
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(getRes.status).toBe(200);
    const settings = (getRes.body as { data: { currency: string; dueDay: number } }).data;
    expect(settings.currency).toBe('INR');
    expect(settings.dueDay).toBe(10);

    // 2. Update settings
    const patchRes = await request(app)
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        dueDay: 15,
        prorationMode: ProrationMode.DAILY_PRORATA,
        businessName: 'Apex Cable & Fiber',
      });

    expect(patchRes.status).toBe(200);
    const updated = (patchRes.body as { data: { dueDay: number; prorationMode: string; businessName: string } }).data;
    expect(updated.dueDay).toBe(15);
    expect(updated.prorationMode).toBe(ProrationMode.DAILY_PRORATA);
    expect(updated.businessName).toBe('Apex Cable & Fiber');
  });

  it('should generate sequential client codes and receipt numbers', async () => {
    const seq1 = await getNextSequence('clientCode');
    const seq2 = await getNextSequence('clientCode');
    expect(seq1).toBe(1);
    expect(seq2).toBe(2);

    expect(formatClientCode(seq1)).toBe('CL-000001');
    expect(formatClientCode(seq2)).toBe('CL-000002');
    expect(formatReceiptNo(45, 2026)).toBe('RC-2026-000045');
  });

  it('should allow Super Admin to delete a subcategory and cascade archive linked plans', async () => {
    // 1. Create subcategory
    const provRes = await request(app)
      .post('/api/v1/providers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        serviceType: ServiceType.CABLE_TV,
        name: 'Obsolete Cable Network',
        contact: '+919999988888',
      });
    expect(provRes.status).toBe(201);
    const provId = (provRes.body as { data: { _id: string } }).data._id;

    // 2. Create linked plan
    const planRes = await request(app)
      .post('/api/v1/plans')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        serviceType: ServiceType.CABLE_TV,
        providerId: provId,
        name: 'Legacy Basic Cable Plan',
        amountMinor: 25000,
        validityDays: 30,
      });
    expect(planRes.status).toBe(201);

    // 3. Delete provider as Super Admin
    const delRes = await request(app)
      .delete(`/api/v1/providers/${provId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
    expect((delRes.body as { success: boolean }).success).toBe(true);

    // 4. Verify provider no longer returned in active list
    const listRes = await request(app)
      .get('/api/v1/providers')
      .set('Authorization', `Bearer ${adminToken}`);
    const activeProvs = (listRes.body as { data: Array<{ _id: string }> }).data;
    expect(activeProvs.some((p) => p._id === provId)).toBe(false);

    // 5. Verify linked plans are archived
    const plansRes = await request(app)
      .get(`/api/v1/plans?providerId=${provId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const activePlans = (plansRes.body as { data: Array<{ _id: string }> }).data;
    expect(activePlans.length).toBe(0);
  });
});

