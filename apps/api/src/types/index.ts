/* eslint-disable @typescript-eslint/no-namespace */
import type { UserRole, UserStatus } from '@cabledesk/shared';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  permissionOverrides: {
    grant: string[];
    revoke: string[];
  };
  tokenVersion: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
