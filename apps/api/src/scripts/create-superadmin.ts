import { connectDb, disconnectDb } from '../config/db.js';
import { env } from '../config/env.js';
import { UserModel } from '../modules/users/user.model.js';
import { hashPassword } from '../core/security/password.js';
import { UserRole, UserStatus } from '@cabledesk/shared';
import { logger } from '../config/logger.js';

export async function createSuperAdmin(): Promise<void> {
  const email = process.env['SUPERADMIN_EMAIL'] || 'admin@cabledesk.com';
  const name = process.env['SUPERADMIN_NAME'] || 'Super Admin';
  const password = process.env['SUPERADMIN_PASSWORD'] || 'Admin@CableDesk123!';
  const phone = process.env['SUPERADMIN_PHONE'] || '+919876543210';

  const existing = await UserModel.findOne({ email: email.toLowerCase().trim() });
  if (existing) {
    logger.info({ msg: `Super Admin with email ${email} already exists.` });
    return;
  }

  const passwordHash = await hashPassword(password);
  const superAdmin = await UserModel.create({
    name,
    email: email.toLowerCase().trim(),
    phone,
    passwordHash,
    role: UserRole.SUPER_ADMIN,
    status: UserStatus.ACTIVE,
    permissionOverrides: { grant: [], revoke: [] },
    emailVerified: true,
    twoFactor: { enabled: false, recoveryHashes: [] },
    tokenVersion: 0,
    failedLoginCount: 0,
  });

  logger.info({
    msg: 'Super Admin created successfully',
    id: superAdmin._id.toString(),
    email: superAdmin.email,
  });
}

async function run(): Promise<void> {
  try {
    await connectDb(env.MONGODB_URI);
    await createSuperAdmin();
  } catch (err) {
    logger.error({ err, msg: 'Error seeding Super Admin' });
    process.exit(1);
  } finally {
    await disconnectDb();
  }
}

void run();

