import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../core/security/jwt.js';
import { UserModel } from '../modules/users/user.model.js';
import { UserStatus } from '@cabledesk/shared';
import '../types/index.js';

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token =
    (req.cookies?.['access_token'] as string | undefined) ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : undefined);

  if (!token) {
    const hasRefreshToken = Boolean(req.cookies?.['refresh_token']);
    res.status(401).json({
      success: false,
      error: {
        code: hasRefreshToken ? 'TOKEN_EXPIRED' : 'UNAUTHORIZED',
        message: hasRefreshToken
          ? 'Access token missing or expired'
          : 'Authentication required',
      },
    });
    return;
  }

  try {
    const payload = verifyAccessToken(token);

    const user = await UserModel.findById(payload.userId).lean();
    if (!user || user.deletedAt) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'User not found' },
      });
      return;
    }

    if (user.status === UserStatus.DISABLED) {
      res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_DISABLED', message: 'Your account has been disabled' },
      });
      return;
    }

    if (user.tokenVersion !== payload.tokenVersion) {
      res.status(401).json({
        success: false,
        error: { code: 'SESSION_REVOKED', message: 'Session has been revoked' },
      });
      return;
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      permissionOverrides: {
        grant: user.permissionOverrides?.grant || [],
        revoke: user.permissionOverrides?.revoke || [],
      },
      tokenVersion: user.tokenVersion,
    };

    next();
  } catch (err: unknown) {
    const isExpired = (err as { name?: string }).name === 'TokenExpiredError';
    res.status(401).json({
      success: false,
      error: {
        code: isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
        message: isExpired ? 'Access token has expired' : 'Invalid or expired access token',
      },
    });
  }
}

