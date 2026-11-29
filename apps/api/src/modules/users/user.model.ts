import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { UserRole, UserStatus } from '@cabledesk/shared';

export interface IUser {
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  permissionOverrides: {
    grant: string[];
    revoke: string[];
  };
  emailVerified: boolean;
  twoFactor: {
    enabled: boolean;
    secretEnc?: string;
    recoveryHashes: string[];
  };
  lastLoginAt?: Date;
  failedLoginCount: number;
  lockUntil?: Date;
  tokenVersion: number;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserDocument extends IUser, Document {}

const UserSchema = new Schema<UserDocument>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    phone: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: Object.values(UserRole),
      default: UserRole.COLLECTION_AGENT,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(UserStatus),
      default: UserStatus.ACTIVE,
      required: true,
      index: true,
    },
    permissionOverrides: {
      type: {
        grant: { type: [String], default: [] },
        revoke: { type: [String], default: [] },
      },
      default: () => ({ grant: [], revoke: [] }),
    },
    emailVerified: { type: Boolean, default: false },
    twoFactor: {
      type: {
        enabled: { type: Boolean, default: false },
        secretEnc: { type: String },
        recoveryHashes: { type: [String], default: [] },
      },
      default: () => ({ enabled: false, recoveryHashes: [] }),
    },
    lastLoginAt: { type: Date },
    failedLoginCount: { type: Number, default: 0 },
    lockUntil: { type: Date },
    tokenVersion: { type: Number, default: 0 },
    deletedAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

UserSchema.index({ role: 1, status: 1 });

export const UserModel = mongoose.model<UserDocument>('User', UserSchema);
