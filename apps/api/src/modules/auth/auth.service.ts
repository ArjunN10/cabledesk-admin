import crypto from 'crypto';
import { env } from '../../config/env.js';
import { userRepository, type UserRepository } from '../users/user.repository.js';
import { authRepository, type AuthRepository } from './auth.repository.js';
import { verifyPassword, hashPassword, validatePasswordStrength } from '../../core/security/password.js';
import { signAccessToken, REFRESH_TOKEN_TTL_MS } from '../../core/security/jwt.js';
import { hashToken, encrypt, decrypt } from '../../core/security/crypto.js';
import {
  generateTotpSecret,
  generateTotpUri,
  generateTotpQrCode,
  verifyTotpToken,
  generateRecoveryCodes,
} from '../../core/security/totp.js';
import { createAuditLog } from '../audit/audit.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { AppError } from '../../core/errors/app-error.js';
import { UserRole, UserStatus } from '@cabledesk/shared';
import type { LoginInput, ChangePasswordInput, UpdateProfileInput } from './auth.schema.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

export interface AuthSuccessResult {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    status: UserStatus;
    twoFactorEnabled: boolean;
  };
}

export interface AuthRequires2FAResult {
  requires2FA: true;
  tempToken: string;
}

export interface AuthProfileResult {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  permissionOverrides: {
    grant: string[];
    revoke: string[];
  };
  twoFactorEnabled: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export class AuthService {
  constructor(
    private userRepo: UserRepository = userRepository,
    private authRepo: AuthRepository = authRepository
  ) {}

  async login(
    input: LoginInput,
    meta: { ip?: string; userAgent?: string }
  ): Promise<AuthSuccessResult | AuthRequires2FAResult> {
    const user = await this.userRepo.findByEmail(input.email);
    if (!user || user.deletedAt) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (user.status === UserStatus.DISABLED) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'Your account has been disabled');
    }

    // Check account lockout
    if (user.lockUntil && user.lockUntil > new Date()) {
      const waitMinutes = Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000);
      throw new AppError(
        423,
        'ACCOUNT_LOCKED',
        `Account is temporarily locked due to failed attempts. Try again in ${waitMinutes} minutes.`
      );
    }

    const isValidPassword = await verifyPassword(user.passwordHash, input.password);
    if (!isValidPassword) {
      const updated = await this.userRepo.incrementFailedLogin(user._id.toString());
      if (updated && updated.failedLoginCount >= MAX_FAILED_ATTEMPTS) {
        await this.userRepo.lockAccount(user._id.toString(), new Date(Date.now() + LOCKOUT_DURATION_MS));
        await createAuditLog({
          actorId: user._id,
          action: 'auth:account_locked',
          entity: 'User',
          entityId: user._id.toString(),
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    // Check 2FA
    if (user.twoFactor?.enabled) {
      if (!input.totpCode) {
        // Return prompt for 2FA
        return {
          requires2FA: true,
          tempToken: signAccessToken({
            userId: user._id.toString(),
            role: user.role,
            tokenVersion: user.tokenVersion,
          }),
        };
      }

      // Verify TOTP code or recovery code
      let is2faValid = false;
      if (user.twoFactor.secretEnc) {
        const decryptedSecret = decrypt(user.twoFactor.secretEnc);
        is2faValid = verifyTotpToken(input.totpCode, decryptedSecret);
      }

      // Check recovery codes if TOTP failed
      if (!is2faValid && user.twoFactor.recoveryHashes?.length) {
        const hashedAttempt = hashToken(input.totpCode.toUpperCase());
        const codeIndex = user.twoFactor.recoveryHashes.indexOf(hashedAttempt);
        if (codeIndex !== -1) {
          is2faValid = true;
          // Consume recovery code
          user.twoFactor.recoveryHashes.splice(codeIndex, 1);
          await user.save();
        }
      }

      if (!is2faValid) {
        throw new AppError(401, 'INVALID_2FA', 'Invalid two-factor authentication code');
      }
    }

    // Reset login attempts
    await this.userRepo.resetLoginAttempts(user._id.toString());

    // Generate tokens & session
    const rawRefreshToken = crypto.randomBytes(40).toString('hex');
    const tokenHash = hashToken(rawRefreshToken);
    const family = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    await this.authRepo.createSession({
      userId: user._id,
      tokenHash,
      family,
      userAgent: meta.userAgent,
      ip: meta.ip,
      expiresAt,
    });

    const accessToken = signAccessToken({
      userId: user._id.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion,
    });

    await createAuditLog({
      actorId: user._id,
      action: 'auth:login',
      entity: 'User',
      entityId: user._id.toString(),
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    if (user.role === UserRole.COLLECTION_AGENT) {
      try {
        await notificationService.createNotification({
          recipientRole: UserRole.SUPER_ADMIN,
          title: `Agent Logged In: ${user.name}`,
          message: `Collection Agent ${user.name} (${user.email}) signed into the portal.`,
          type: 'AGENT_LOGIN',
          severity: 'INFO',
          metadata: {
            agentId: user._id.toString(),
            agentName: user.name,
            agentEmail: user.email,
            ip: meta.ip,
            occurredAt: new Date().toISOString(),
          },
        });
      } catch {
        // Non-fatal: login must still succeed if notification dispatch fails
      }
    }

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        twoFactorEnabled: user.twoFactor.enabled,
      },
    };
  }

  async refreshToken(
    rawRefreshToken: string,
    meta: { ip?: string; userAgent?: string }
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const tokenHash = hashToken(rawRefreshToken);
    const session = await this.authRepo.findSessionByHash(tokenHash);

    // Grace Period Leeway for Token Rotation (RFC 6819 Section 5.2.2.3)
    // Allows multi-tab and concurrent requests in flight to rotate safely without false positives
    const gracePeriodMs =
      env.NODE_ENV === 'test'
        ? (process.env.TEST_GRACE_PERIOD_SECONDS ? parseInt(process.env.TEST_GRACE_PERIOD_SECONDS, 10) : 0) * 1000
        : (env.JWT_ROTATION_GRACE_SECONDS ?? 30) * 1000;

    // Reuse detection: If session was already rotated and replaced
    if (session?.replacedBy) {
      const timeSinceRotation = session.updatedAt
        ? Date.now() - new Date(session.updatedAt).getTime()
        : Infinity;

      if (timeSinceRotation < gracePeriodMs) {
        const user = await this.userRepo.findById(session.userId.toString());
        if (user && user.status !== UserStatus.DISABLED && !user.deletedAt) {
          const newRawRefreshToken = crypto.randomBytes(40).toString('hex');
          const newTokenHash = hashToken(newRawRefreshToken);
          const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

          await this.authRepo.createSession({
            userId: user._id,
            tokenHash: newTokenHash,
            family: session.family,
            userAgent: meta.userAgent,
            ip: meta.ip,
            expiresAt,
          });

          const accessToken = signAccessToken({
            userId: user._id.toString(),
            role: user.role,
            tokenVersion: user.tokenVersion,
          });

          return {
            accessToken,
            refreshToken: newRawRefreshToken,
          };
        }
      }

      await this.authRepo.revokeFamily(session.family);
      await createAuditLog({
        actorId: session.userId,
        action: 'auth:token_reuse_detected',
        entity: 'Session',
        entityId: session._id.toString(),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      throw new AppError(401, 'TOKEN_REUSE_DETECTED', 'Session compromised. All sessions revoked.');
    }

    if (!session) {
      const replacedSession = await this.authRepo.findReplacedSession(tokenHash);
      if (replacedSession) {
        const timeSinceRotation = replacedSession.updatedAt
          ? Date.now() - new Date(replacedSession.updatedAt).getTime()
          : Infinity;

        if (timeSinceRotation < gracePeriodMs) {
          const user = await this.userRepo.findById(replacedSession.userId.toString());
          if (user && user.status !== UserStatus.DISABLED && !user.deletedAt) {
            const newRawRefreshToken = crypto.randomBytes(40).toString('hex');
            const newTokenHash = hashToken(newRawRefreshToken);
            const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

            await this.authRepo.createSession({
              userId: user._id,
              tokenHash: newTokenHash,
              family: replacedSession.family,
              userAgent: meta.userAgent,
              ip: meta.ip,
              expiresAt,
            });

            const accessToken = signAccessToken({
              userId: user._id.toString(),
              role: user.role,
              tokenVersion: user.tokenVersion,
            });

            return {
              accessToken,
              refreshToken: newRawRefreshToken,
            };
          }
        }

        // TOKEN REUSE DETECTED! Revoke entire family!
        await this.authRepo.revokeFamily(replacedSession.family);
        await createAuditLog({
          actorId: replacedSession.userId,
          action: 'auth:token_reuse_detected',
          entity: 'Session',
          entityId: replacedSession._id.toString(),
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        throw new AppError(401, 'TOKEN_REUSE_DETECTED', 'Session compromised. All sessions revoked.');
      }
      throw new AppError(401, 'INVALID_SESSION', 'Invalid refresh token');
    }

    if (session.revokedAt || session.expiresAt <= new Date()) {
      throw new AppError(401, 'SESSION_EXPIRED', 'Session expired or revoked');
    }

    const user = await this.userRepo.findById(session.userId.toString());
    if (!user || user.status === UserStatus.DISABLED || user.deletedAt) {
      throw new AppError(401, 'USER_INACTIVE', 'User account is not active');
    }

    // Rotate refresh token
    const newRawRefreshToken = crypto.randomBytes(40).toString('hex');
    const newTokenHash = hashToken(newRawRefreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

    // Mark current session as replaced and revoked
    await this.authRepo.revokeSession(tokenHash, newTokenHash);

    // Create new session in same family
    await this.authRepo.createSession({
      userId: user._id,
      tokenHash: newTokenHash,
      family: session.family,
      userAgent: meta.userAgent,
      ip: meta.ip,
      expiresAt,
    });

    const accessToken = signAccessToken({
      userId: user._id.toString(),
      role: user.role,
      tokenVersion: user.tokenVersion,
    });

    return {
      accessToken,
      refreshToken: newRawRefreshToken,
    };
  }

  async logout(
    rawRefreshToken?: string,
    userId?: string,
    meta?: { ip?: string; userAgent?: string }
  ): Promise<void> {
    let resolvedUserId = userId;

    if (rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      if (!resolvedUserId) {
        const session = await this.authRepo.findSessionByHash(tokenHash);
        if (session?.userId) {
          resolvedUserId = session.userId.toString();
        }
      }
      await this.authRepo.revokeSession(tokenHash);
    } else if (resolvedUserId) {
      await this.authRepo.revokeAllUserSessions(resolvedUserId);
    }

    if (resolvedUserId) {
      try {
        const user = await this.userRepo.findById(resolvedUserId);
        if (user && !user.deletedAt && user.role === UserRole.COLLECTION_AGENT) {
          await notificationService.createNotification({
            recipientRole: UserRole.SUPER_ADMIN,
            title: `Agent Logged Out: ${user.name}`,
            message: `Collection Agent ${user.name} (${user.email}) signed out of the portal.`,
            type: 'AGENT_LOGOUT',
            severity: 'INFO',
            metadata: {
              agentId: user._id.toString(),
              agentName: user.name,
              agentEmail: user.email,
              ip: meta?.ip,
              occurredAt: new Date().toISOString(),
            },
          });
        }
      } catch {
        // Non-fatal
      }
    }
  }

  async getProfile(userId: string): Promise<AuthProfileResult> {
    const user = await this.userRepo.findById(userId);
    if (!user || user.deletedAt) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }

    return {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      status: user.status,
      permissionOverrides: {
        grant: user.permissionOverrides?.grant || [],
        revoke: user.permissionOverrides?.revoke || [],
      },
      twoFactorEnabled: user.twoFactor?.enabled ?? false,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async updateSuperAdminProfile(
    userId: string,
    input: UpdateProfileInput,
    meta?: { ip?: string; userAgent?: string }
  ): Promise<AuthProfileResult> {
    const user = await this.userRepo.findById(userId);
    if (!user || user.deletedAt) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }

    if (user.role !== UserRole.SUPER_ADMIN) {
      throw new AppError(403, 'FORBIDDEN', 'Only Super Admin can edit login credentials');
    }

    const before = {
      name: user.name,
      email: user.email,
      phone: user.phone,
    };

    let changed = false;

    if (input.email && input.email !== user.email) {
      if (!input.currentPassword) {
        throw new AppError(
          400,
          'CURRENT_PASSWORD_REQUIRED',
          'Current password is required to change your login email address'
        );
      }

      const isValid = await verifyPassword(user.passwordHash, input.currentPassword);
      if (!isValid) {
        throw new AppError(400, 'INVALID_PASSWORD', 'Current password is incorrect');
      }

      const existing = await this.userRepo.findByEmail(input.email);
      if (existing && existing._id.toString() !== user._id.toString()) {
        throw new AppError(409, 'EMAIL_EXISTS', 'Another account already uses this email address');
      }

      user.email = input.email;
      changed = true;
    }

    if (input.name && input.name !== user.name) {
      user.name = input.name;
      changed = true;
    }

    if (input.phone && input.phone !== user.phone) {
      user.phone = input.phone;
      changed = true;
    }

    if (changed) {
      await user.save();
      await createAuditLog({
        actorId: user._id,
        action: 'auth:update_profile',
        entity: 'User',
        entityId: user._id.toString(),
        before,
        after: {
          name: user.name,
          email: user.email,
          phone: user.phone,
        },
        ip: meta?.ip,
        userAgent: meta?.userAgent,
      });
    }

    return {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      status: user.status,
      permissionOverrides: {
        grant: user.permissionOverrides?.grant || [],
        revoke: user.permissionOverrides?.revoke || [],
      },
      twoFactorEnabled: user.twoFactor?.enabled ?? false,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
    const user = await this.userRepo.findById(userId);
    if (!user || user.deletedAt) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }

    if (user.role !== UserRole.SUPER_ADMIN) {
      throw new AppError(403, 'FORBIDDEN', 'Only Super Admin can change login password here');
    }

    const isValid = await verifyPassword(user.passwordHash, input.currentPassword);
    if (!isValid) {
      throw new AppError(400, 'INVALID_PASSWORD', 'Current password is incorrect');
    }

    if (input.newPassword === input.currentPassword) {
      throw new AppError(400, 'SAME_PASSWORD', 'New password must be different from your current password');
    }

    const strength = validatePasswordStrength(input.newPassword);
    if (!strength.valid) {
      throw new AppError(400, 'WEAK_PASSWORD', strength.reason || 'Weak password');
    }

    const newHash = await hashPassword(input.newPassword);
    user.passwordHash = newHash;
    user.tokenVersion += 1; // Instant session revocation across devices
    await user.save();

    await this.authRepo.revokeAllUserSessions(userId);
    await createAuditLog({
      actorId: user._id,
      action: 'auth:change_password',
      entity: 'User',
      entityId: user._id.toString(),
    });
  }

  async setup2FA(userId: string): Promise<{ secret: string; qrCode: string; recoveryCodes: string[] }> {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new AppError(404, 'NOT_FOUND', 'User not found');
    }

    const secret = generateTotpSecret();
    const uri = generateTotpUri(secret, user.email);
    const qrCode = await generateTotpQrCode(uri);
    const { rawCodes, hashedCodes } = generateRecoveryCodes(8);

    // Temporarily save secret encrypted
    user.twoFactor.secretEnc = encrypt(secret);
    user.twoFactor.recoveryHashes = hashedCodes;
    await user.save();

    return { secret, qrCode, recoveryCodes: rawCodes };
  }

  async confirm2FA(userId: string, code: string): Promise<void> {
    const user = await this.userRepo.findById(userId);
    if (!user || !user.twoFactor.secretEnc) {
      throw new AppError(400, 'SETUP_NOT_INITIATED', '2FA setup was not initiated');
    }

    const secret = decrypt(user.twoFactor.secretEnc);
    const isValid = verifyTotpToken(code, secret);
    if (!isValid) {
      throw new AppError(400, 'INVALID_CODE', 'Invalid verification code');
    }

    user.twoFactor.enabled = true;
    await user.save();

    await createAuditLog({
      actorId: user._id,
      action: 'auth:2fa_enabled',
      entity: 'User',
      entityId: user._id.toString(),
    });
  }

  async disable2FA(userId: string, code: string): Promise<void> {
    const user = await this.userRepo.findById(userId);
    if (!user || !user.twoFactor.enabled || !user.twoFactor.secretEnc) {
      throw new AppError(400, '2FA_NOT_ENABLED', '2FA is not enabled');
    }

    const secret = decrypt(user.twoFactor.secretEnc);
    const isValid = verifyTotpToken(code, secret);
    if (!isValid) {
      throw new AppError(400, 'INVALID_CODE', 'Invalid verification code');
    }

    user.twoFactor.enabled = false;
    user.twoFactor.secretEnc = undefined;
    user.twoFactor.recoveryHashes = [];
    await user.save();

    await createAuditLog({
      actorId: user._id,
      action: 'auth:2fa_disabled',
      entity: 'User',
      entityId: user._id.toString(),
    });
  }
}

export const authService = new AuthService();
