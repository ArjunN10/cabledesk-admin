import { UserModel, type UserDocument, type IUser } from './user.model.js';
import type { FilterQuery, UpdateQuery } from 'mongoose';

export class UserRepository {
  async findByEmail(email: string): Promise<UserDocument | null> {
    return UserModel.findOne({ email: email.toLowerCase().trim() });
  }

  async findById(id: string): Promise<UserDocument | null> {
    return UserModel.findById(id);
  }

  async create(data: Partial<IUser>): Promise<UserDocument> {
    return UserModel.create(data);
  }

  async update(id: string, update: UpdateQuery<UserDocument>): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(id, update, { new: true });
  }

  async incrementFailedLogin(id: string): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      id,
      { $inc: { failedLoginCount: 1 } },
      { new: true }
    );
  }

  async lockAccount(id: string, lockUntil: Date): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      id,
      { $set: { lockUntil } },
      { new: true }
    );
  }

  async resetLoginAttempts(id: string): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      id,
      {
        $set: {
          failedLoginCount: 0,
          lastLoginAt: new Date(),
        },
        $unset: { lockUntil: 1 },
      },
      { new: true }
    );
  }

  async incrementTokenVersion(id: string): Promise<UserDocument | null> {
    return UserModel.findByIdAndUpdate(
      id,
      { $inc: { tokenVersion: 1 } },
      { new: true }
    );
  }

  async list(filter: FilterQuery<UserDocument>, skip: number = 0, limit: number = 20): Promise<{ users: UserDocument[]; total: number }> {
    const [users, total] = await Promise.all([
      UserModel.find(filter)
        .select('-passwordHash -twoFactor.secretEnc -twoFactor.recoveryHashes')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      UserModel.countDocuments(filter),
    ]);
    return { users, total };
  }
}

export const userRepository = new UserRepository();

