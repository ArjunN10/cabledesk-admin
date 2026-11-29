import type { Request, Response, NextFunction } from 'express';
import {
  UserRole,
  type Permission,
  ADMIN_DEFAULT_PERMISSIONS,
  AGENT_DEFAULT_PERMISSIONS,
} from '@cabledesk/shared';
import type { AuthUser } from '../types/index.js';

export function hasEffectivePermission(user: AuthUser, permission: Permission): boolean {
  if (user.role === UserRole.SUPER_ADMIN) {
    return true;
  }

  // Check explicit revokes first
  if (user.permissionOverrides?.revoke?.includes(permission)) {
    return false;
  }

  // Check explicit grants
  if (user.permissionOverrides?.grant?.includes(permission)) {
    return true;
  }

  // Fallback to role defaults
  let basePermissions: readonly string[] = [];
  if (user.role === UserRole.ADMIN) {
    basePermissions = ADMIN_DEFAULT_PERMISSIONS;
  } else if (user.role === UserRole.COLLECTION_AGENT) {
    basePermissions = AGENT_DEFAULT_PERMISSIONS;
  }

  return basePermissions.includes(permission);
}

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
      return;
    }

    if (!hasEffectivePermission(req.user, permission)) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: `Permission denied: missing "${permission}"`,
        },
      });
      return;
    }

    next();
  };
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
      });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'Access restricted to authorized roles',
        },
      });
      return;
    }

    next();
  };
}

