import { AuditLogModel } from './audit.model.js';
import type { Types } from 'mongoose';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'secretEnc',
  'token',
  'refreshToken',
  'tokenHash',
  'recoveryHashes',
]);

function redact(obj?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!obj || typeof obj !== 'object') return obj;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(key)) {
      result[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = redact(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}

export interface CreateAuditLogParams {
  actorId?: Types.ObjectId | string;
  action: string;
  entity: string;
  entityId?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
}

export async function createAuditLog(params: CreateAuditLogParams): Promise<void> {
  try {
    await AuditLogModel.create({
      actorId: params.actorId,
      action: params.action,
      entity: params.entity,
      entityId: params.entityId,
      before: redact(params.before),
      after: redact(params.after),
      ip: params.ip,
      userAgent: params.userAgent,
      at: new Date(),
    });
  } catch {
    // Audit logging should never crash the main application
  }
}

