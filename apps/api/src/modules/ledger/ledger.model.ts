import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { LedgerEntryType } from '@cabledesk/shared';

export interface ILedgerEntry {
  clientId: Types.ObjectId;
  entryType: LedgerEntryType;
  debitMinor: number;
  creditMinor: number;
  refPaymentId?: Types.ObjectId;
  refMonthlyDueId?: Types.ObjectId;
  refWalletTxId?: Types.ObjectId;
  description: string;
  occurredAt: Date;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

export interface LedgerEntryDocument extends ILedgerEntry, Document {}

const LedgerEntrySchema = new Schema<LedgerEntryDocument>(
  {
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    entryType: {
      type: String,
      enum: Object.values(LedgerEntryType),
      required: true,
      index: true,
    },
    debitMinor: { type: Number, default: 0, min: 0 },
    creditMinor: { type: Number, default: 0, min: 0 },
    refPaymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
    refMonthlyDueId: { type: Schema.Types.ObjectId, ref: 'MonthlyDue' },
    refWalletTxId: { type: Schema.Types.ObjectId, ref: 'WalletTransaction' },
    description: { type: String, required: true, trim: true },
    occurredAt: { type: Date, default: Date.now, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'ledgerEntries',
  }
);

LedgerEntrySchema.index({ clientId: 1, occurredAt: -1 });

export const LedgerEntryModel = mongoose.model<LedgerEntryDocument>('LedgerEntry', LedgerEntrySchema);

