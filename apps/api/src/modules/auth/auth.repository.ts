import { SessionModel, type SessionDocument } from './session.model.js';
import type { Types } from 'mongoose';

export class AuthRepository {
  async createSession(data: {
    userId: Types.ObjectId;
    tokenHash: string;
    family: string;
    userAgent?: string;
    ip?: string;
    expiresAt: Date;
  }): Promise<SessionDocument> {
    return SessionModel.create(data);
  }

  async findSessionByHash(tokenHash: string): Promise<SessionDocument | null> {
    return SessionModel.findOne({ tokenHash });
  }

  async findReplacedSession(tokenHash: string): Promise<SessionDocument | null> {
    return SessionModel.findOne({ replacedBy: tokenHash });
  }

  async revokeFamily(family: string): Promise<void> {
    await SessionModel.updateMany(
      { family, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );
  }

  async revokeSession(tokenHash: string, replacedBy?: string): Promise<void> {
    await SessionModel.updateOne(
      { tokenHash },
      { $set: { revokedAt: new Date(), ...(replacedBy ? { replacedBy } : {}) } }
    );
  }

  async revokeAllUserSessions(userId: Types.ObjectId | string): Promise<void> {
    await SessionModel.updateMany(
      { userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );
  }

  async getUserActiveSessions(userId: Types.ObjectId | string): Promise<SessionDocument[]> {
    return SessionModel.find({
      userId,
      revokedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });
  }
}

export const authRepository = new AuthRepository();

