import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../../app.js';
import { setupTestDb, teardownTestDb, clearTestDb } from '../../test/setup.js';
import { UserModel } from '../users/user.model.js';
import { hashPassword } from '../../core/security/password.js';
import { UserRole, UserStatus } from '@cabledesk/shared';

describe('Auth & RBAC Integration Tests', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  it('should authenticate user and return tokens in cookies and response', async () => {
    const passwordHash = await hashPassword('ValidPassword123!');
    await UserModel.create({
      name: 'Test SuperAdmin',
      email: 'admin@cabledesk.com',
      phone: '+919876543210',
      passwordHash,
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
      failedLoginCount: 0,
    });

    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@cabledesk.com', password: 'ValidPassword123!' });

    expect(res.status).toBe(200);
    const body = res.body as { success: boolean; data: { accessToken: string; user: { email: string; role: string } } };
    expect(body.success).toBe(true);
    expect(body.data.user.email).toBe('admin@cabledesk.com');
    expect(body.data.user.role).toBe(UserRole.SUPER_ADMIN);
    expect(body.data.accessToken).toBeDefined();

    // Check cookies
    const cookies = res.headers['set-cookie'] as string[] | undefined;
    expect(cookies).toBeDefined();
    expect(cookies?.some((c) => c.includes('access_token='))).toBe(true);
    expect(cookies?.some((c) => c.includes('refresh_token='))).toBe(true);
  });

  it('should lock account after 5 failed login attempts', async () => {
    const passwordHash = await hashPassword('ValidPassword123!');
    await UserModel.create({
      name: 'Agent User',
      email: 'agent@cabledesk.com',
      phone: '+919876543211',
      passwordHash,
      role: UserRole.COLLECTION_AGENT,
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
      failedLoginCount: 0,
    });

    // 5 failed attempts
    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'agent@cabledesk.com', password: 'WrongPassword' });
      expect(res.status).toBe(401);
    }

    // 6th attempt should return 423 ACCOUNT_LOCKED
    const lockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'agent@cabledesk.com', password: 'ValidPassword123!' });

    expect(lockedRes.status).toBe(423);
    const body = lockedRes.body as { success: boolean; error: { code: string } };
    expect(body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('should rotate refresh token and revoke family on token reuse', async () => {
    const passwordHash = await hashPassword('ValidPassword123!');
    await UserModel.create({
      name: 'Test Admin',
      email: 'admin2@cabledesk.com',
      phone: '+919876543212',
      passwordHash,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
      failedLoginCount: 0,
    });

    // 1. Initial Login
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin2@cabledesk.com', password: 'ValidPassword123!' });

    const cookies = (loginRes.headers['set-cookie'] as unknown) as string[];
    const refreshCookie = cookies.find((c) => c.startsWith('refresh_token='))!;
    const rawRefreshToken = refreshCookie.split(';')[0]?.replace('refresh_token=', '');

    // 2. Successful refresh
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${rawRefreshToken}`]);

    expect(refreshRes.status).toBe(200);
    const newCookies = (refreshRes.headers['set-cookie'] as unknown) as string[];
    const newRefreshCookie = newCookies.find((c) => c.startsWith('refresh_token='))!;
    const newRefreshToken = newRefreshCookie.split(';')[0]?.replace('refresh_token=', '');

    // 3. Reusing the old refresh token (simulating an attacker who stole the old token)
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${rawRefreshToken}`]);

    expect(reuseRes.status).toBe(401);
    const reuseBody = reuseRes.body as { success: boolean; error: { code: string } };
    expect(reuseBody.error.code).toBe('TOKEN_REUSE_DETECTED');

    // 4. The legitimate new token must also now be revoked!
    const subsequentRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${newRefreshToken}`]);

    expect(subsequentRes.status).toBe(401);
    const subsequentBody = subsequentRes.body as { success: boolean; error: { code: string } };
    expect(subsequentBody.error.code).toBe('SESSION_EXPIRED');
  });

  it('should enforce role-based access control on /api/v1/users', async () => {
    const superAdminHash = await hashPassword('SuperAdminPass123!');
    const agentHash = await hashPassword('AgentPass123!');

    await UserModel.create([
      {
        name: 'Super Admin',
        email: 'super@cabledesk.com',
        phone: '+919999999999',
        passwordHash: superAdminHash,
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
        tokenVersion: 0,
      },
      {
        name: 'Field Agent',
        email: 'field@cabledesk.com',
        phone: '+918888888888',
        passwordHash: agentHash,
        role: UserRole.COLLECTION_AGENT,
        status: UserStatus.ACTIVE,
        tokenVersion: 0,
      },
    ]);

    // Login as Field Agent
    const agentLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'field@cabledesk.com', password: 'AgentPass123!' });

    expect(agentLogin.status).toBe(200);
    const agentAccessToken = (agentLogin.body as { data: { accessToken: string } }).data.accessToken;

    // Agent attempts to list users -> 403 Forbidden
    const agentAccess = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${agentAccessToken}`);

    expect(agentAccess.status).toBe(403);
    const agentBody = agentAccess.body as { error: { code: string } };
    expect(agentBody.error.code).toBe('FORBIDDEN');

    // Login as Super Admin
    const superLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'super@cabledesk.com', password: 'SuperAdminPass123!' });

    const superAccessToken = (superLogin.body as { data: { accessToken: string } }).data.accessToken;

    // Super Admin accesses list users -> 200 OK
    const superAccess = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${superAccessToken}`);

    expect(superAccess.status).toBe(200);
    const superBody = superAccess.body as { success: boolean; data: unknown[] };
    expect(superBody.success).toBe(true);
    expect(Array.isArray(superBody.data)).toBe(true);
  });

  it('should allow concurrent refresh within rotation grace period without false reuse detection', async () => {
    process.env.TEST_GRACE_PERIOD_SECONDS = '30';
    try {
      const passwordHash = await hashPassword('ValidPassword123!');
      await UserModel.create({
        name: 'Concurrent Admin',
        email: 'concurrent@cabledesk.com',
        phone: '+919876543299',
        passwordHash,
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
        tokenVersion: 0,
        failedLoginCount: 0,
      });

      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'concurrent@cabledesk.com', password: 'ValidPassword123!' });

      const cookies = (loginRes.headers['set-cookie'] as unknown) as string[];
      const refreshCookie = cookies.find((c) => c.startsWith('refresh_token='))!;
      const rawRefreshToken = refreshCookie.split(';')[0]?.replace('refresh_token=', '');

      // Tab 1 / Request 1 rotates the refresh token
      const tab1Res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', [`refresh_token=${rawRefreshToken}`]);

      expect(tab1Res.status).toBe(200);

      // Tab 2 / Concurrent Request 2 in flight presents the same token within grace period
      const tab2Res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', [`refresh_token=${rawRefreshToken}`]);

      // Must succeed and NOT throw TOKEN_REUSE_DETECTED
      expect(tab2Res.status).toBe(200);
      const tab2Body = tab2Res.body as { success: boolean; data: { accessToken: string } };
      expect(tab2Body.success).toBe(true);
      expect(tab2Body.data.accessToken).toBeDefined();
    } finally {
      delete process.env.TEST_GRACE_PERIOD_SECONDS;
    }
  });

  it('should allow SUPER_ADMIN to edit login credentials and change password while blocking non-superadmin roles', async () => {
    const superHash = await hashPassword('SuperAdminPass123!');
    const operatorHash = await hashPassword('OperatorPass123!');

    await UserModel.create([
      {
        name: 'Original Super Admin',
        email: 'superprofile@cabledesk.com',
        phone: '+919876500001',
        passwordHash: superHash,
        role: UserRole.SUPER_ADMIN,
        status: UserStatus.ACTIVE,
        tokenVersion: 0,
      },
      {
        name: 'Regular Operator',
        email: 'operatorprofile@cabledesk.com',
        phone: '+919876500002',
        passwordHash: operatorHash,
        role: UserRole.ADMIN,
        status: UserStatus.ACTIVE,
        tokenVersion: 0,
      },
    ]);

    const operatorLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'operatorprofile@cabledesk.com', password: 'OperatorPass123!' });
    const operatorToken = (operatorLogin.body as { data: { accessToken: string } }).data.accessToken;

    // Operator cannot update profile credentials or self-change password
    const opProfileRes = await request(app)
      .patch('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ name: 'Hacked Operator' });
    expect(opProfileRes.status).toBe(403);

    const opPassRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ currentPassword: 'OperatorPass123!', newPassword: 'NewOperatorPass123!' });
    expect(opPassRes.status).toBe(403);

    // Super Admin logs in and fetches profile
    const superLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'superprofile@cabledesk.com', password: 'SuperAdminPass123!' });
    const superToken = (superLogin.body as { data: { accessToken: string } }).data.accessToken;

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${superToken}`);
    expect(meRes.status).toBe(200);
    const meBody = meRes.body as { data: { user: { phone: string; twoFactorEnabled: boolean } } };
    expect(meBody.data.user.phone).toBe('+919876500001');
    expect(meBody.data.user.twoFactorEnabled).toBe(false);

    // Changing email without currentPassword fails
    const noPassEmailRes = await request(app)
      .patch('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ email: 'newsuper@cabledesk.com' });
    expect(noPassEmailRes.status).toBe(400);

    // Updating name, phone, and login email with currentPassword succeeds
    const updateRes = await request(app)
      .patch('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        name: 'Updated Super Admin',
        phone: '+919876599999',
        email: 'newsuper@cabledesk.com',
        currentPassword: 'SuperAdminPass123!',
      });
    expect(updateRes.status).toBe(200);
    const updateBody = updateRes.body as {
      data: { user: { name: string; email: string; phone: string } };
    };
    expect(updateBody.data.user.name).toBe('Updated Super Admin');
    expect(updateBody.data.user.email).toBe('newsuper@cabledesk.com');
    expect(updateBody.data.user.phone).toBe('+919876599999');

    // Change Super Admin password
    const changePassRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        currentPassword: 'SuperAdminPass123!',
        newPassword: 'BrandNewSuperPass#99',
      });
    expect(changePassRes.status).toBe(200);

    // Old token is revoked immediately
    const revokedRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${superToken}`);
    expect(revokedRes.status).toBe(401);

    // Old password fails, new email + new password succeeds
    const oldLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'newsuper@cabledesk.com', password: 'SuperAdminPass123!' });
    expect(oldLoginRes.status).toBe(401);

    const newLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'newsuper@cabledesk.com', password: 'BrandNewSuperPass#99' });
    expect(newLoginRes.status).toBe(200);
  });
});
