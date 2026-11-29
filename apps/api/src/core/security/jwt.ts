import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import type { UserRole } from '@cabledesk/shared';

export interface TokenPayload {
  userId: string;
  role: UserRole;
  tokenVersion: number;
}

export function parseDurationToMs(duration?: string): number {
  if (!duration) return 15 * 60 * 1000;
  const match = duration.match(/^(\d+)([smhd])$/);
  if (!match || !match[1] || !match[2]) return 15 * 60 * 1000;
  const val = parseInt(match[1], 10);
  const unit = match[2];
  switch (unit) {
    case 's':
      return val * 1000;
    case 'm':
      return val * 60 * 1000;
    case 'h':
      return val * 60 * 60 * 1000;
    case 'd':
      return val * 24 * 60 * 60 * 1000;
    default:
      return 15 * 60 * 1000;
  }
}

export const ACCESS_TOKEN_TTL_MS = parseDurationToMs(env.JWT_ACCESS_EXPIRES_IN || '15m');
export const REFRESH_TOKEN_TTL_MS = parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN || '7d');

export function signAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): TokenPayload {
  return jwt.verify(token, env.JWT_SECRET) as TokenPayload;
}

