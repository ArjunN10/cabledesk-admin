import { Types } from 'mongoose';
import { userRepository, type UserRepository } from './user.repository.js';
import { authRepository, type AuthRepository } from '../auth/auth.repository.js';
import { hashPassword, validatePasswordStrength } from '../../core/security/password.js';
import { createAuditLog } from '../audit/audit.service.js';
import { AppError } from '../../core/errors/app-error.js';
import { UserRole, UserStatus } from '@cabledesk/shared';
import type { CreateUserInput, UpdateUserInput, UpdatePermissionsInput } from './user.schema.js';
import type { UserDocument } from './user.model.js';

export class UserService {
  constructor(
    private userRepo: UserRepository = userRepository,
    private authRepo: AuthRepository = authRepository
  ) {}

  async createUser(input: CreateUserInput, actorId: string): Promise<UserDocument> {
    const existing = await this.userRepo.findByEmail(input.email);
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'User with this email already exists');
    }

    const strength = validatePasswordStrength(input.password);
    if (!strength.valid) {
      throw new AppError(400, 'WEAK_PASSWORD', strength.reason || 'Weak password');
    }

    const passwordHash = await hashPassword(input.password);
    const user = await this.userRepo.create({
      name: input.name,
      email: input.email,
      phone: input.phone,
      passwordHash,
      role: input.role,
      status: UserStatus.ACTIVE,
      emailVerified: true,
      twoFactor: { enabled: false, recoveryHashes: [] },
      tokenVersion: 0,
      failedLoginCount: 0,
    });

    await createAuditLog({
      actorId,
      action: 'users:create',
      entity: 'User',
      entityId: user._id.toString(),
      after: { email: user.email, role: user.role, name: user.name },
    });

    return user;
  }

  async updateUser(id: string, input: UpdateUserInput, actorId: string): Promise<UserDocument> {
    const user = await this.userRepo.findById(id);
    if (!user || user.deletedAt) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }

    if (user.role === UserRole.SUPER_ADMIN && input.status && input.status !== UserStatus.ACTIVE) {
      throw new AppError(403, 'FORBIDDEN', 'Super Admin status cannot be restricted or disabled');
    }

    const before = { name: user.name, phone: user.phone, status: user.status };
    if (input.name) user.name = input.name;
    if (input.phone) user.phone = input.phone;

    // If status changes to DISABLED or RESTRICTED, bump token version to force token refresh
    if (input.status && input.status !== user.status) {
      user.status = input.status;
      user.tokenVersion += 1;
      if (input.status === UserStatus.DISABLED) {
        await this.authRepo.revokeAllUserSessions(user._id);
      }
    }

    await user.save();

    await createAuditLog({
      actorId,
      action: 'users:update',
      entity: 'User',
      entityId: user._id.toString(),
      before,
      after: { name: user.name, phone: user.phone, status: user.status },
    });

    return user;
  }

  async updatePermissions(id: string, input: UpdatePermissionsInput, actorId: string): Promise<UserDocument> {
    const user = await this.userRepo.findById(id);
    if (!user || user.deletedAt) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }

    if (user.role === UserRole.SUPER_ADMIN) {
      throw new AppError(403, 'FORBIDDEN', 'Super Admin permissions cannot be modified');
    }

    const before = { ...user.permissionOverrides };
    user.permissionOverrides = {
      grant: input.grant,
      revoke: input.revoke,
    };
    user.tokenVersion += 1; // refresh token version so new permissions apply
    await user.save();

    await createAuditLog({
      actorId,
      action: 'users:update_permissions',
      entity: 'User',
      entityId: user._id.toString(),
      before,
      after: user.permissionOverrides,
    });

    return user;
  }

  async resetPassword(id: string, newPassword: string, actorId: string): Promise<void> {
    const user = await this.userRepo.findById(id);
    if (!user || user.deletedAt) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }

    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      throw new AppError(400, 'WEAK_PASSWORD', strength.reason || 'Weak password');
    }

    user.passwordHash = await hashPassword(newPassword);
    user.tokenVersion += 1;
    await user.save();

    await this.authRepo.revokeAllUserSessions(user._id);

    await createAuditLog({
      actorId,
      action: 'users:reset_password',
      entity: 'User',
      entityId: user._id.toString(),
    });
  }

  async softDeleteUser(id: string, actorId: string): Promise<void> {
    const user = await this.userRepo.findById(id);
    if (!user || user.deletedAt) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }

    if (user.role === UserRole.SUPER_ADMIN) {
      throw new AppError(403, 'FORBIDDEN', 'Super Admin cannot be deleted');
    }

    user.deletedAt = new Date();
    user.status = UserStatus.DISABLED;
    user.tokenVersion += 1;
    await user.save();

    await this.authRepo.revokeAllUserSessions(user._id);

    await createAuditLog({
      actorId,
      action: 'users:delete',
      entity: 'User',
      entityId: user._id.toString(),
    });
  }

  async listUsers(query: { page?: number; limit?: number; role?: UserRole; status?: UserStatus; q?: string }) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const filter: Record<string, unknown> = { deletedAt: { $exists: false } };
    if (query.role) filter['role'] = query.role;
    if (query.status) filter['status'] = query.status;
    if (query.q) {
      filter['$or'] = [
        { name: { $regex: query.q, $options: 'i' } },
        { email: { $regex: query.q, $options: 'i' } },
        { phone: { $regex: query.q, $options: 'i' } },
      ];
    }

    const { users, total } = await this.userRepo.list(filter, skip, limit);
    return {
      users,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getUserById(id: string): Promise<UserDocument> {
    const user = await this.userRepo.findById(id);
    if (!user || user.deletedAt) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }
    return user;
  }
}

export const userService = new UserService();
