import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { WalletTransactionType } from '@cabledesk/shared';

export interface IWalletTransaction {
  clientId: Types.ObjectId;
  type: WalletTransactionType;
  amountMinor: number;
  direction: 'IN' | 'OUT';
  balanceAfterMinor: number;
  refPaymentId?: Types.ObjectId;
  refMonthlyDueId?: Types.ObjectId;
  note?: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

export interface WalletTransactionDocument extends IWalletTransaction, Document {}

const WalletTransactionSchema = new Schema<WalletTransactionDocument>(
  {
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    type: {
      type: String,
      enum: Object.values(WalletTransactionType),
      required: true,
      index: true,
    },
    amountMinor: { type: Number, required: true, min: 1 },
    direction: { type: String, enum: ['IN', 'OUT'], required: true },
    balanceAfterMinor: { type: Number, required: true, min: 0 },
    refPaymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
    refMonthlyDueId: { type: Schema.Types.ObjectId, ref: 'MonthlyDue' },
    note: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'walletTransactions',
  }
);

WalletTransactionSchema.index({ clientId: 1, createdAt: -1 });

export const WalletTransactionModel = mongoose.model<WalletTransactionDocument>(
  'WalletTransaction',
  WalletTransactionSchema
);

