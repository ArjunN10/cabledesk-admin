import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { PaymentMethod, PaymentStatus, PaymentSource } from '@cabledesk/shared';

export interface IPaymentAllocation {
  monthlyDueId: Types.ObjectId;
  year: number;
  month: number;
  amountMinor: number;
}

export interface IPayment {
  receiptNo: string;
  clientId: Types.ObjectId;
  agentId: Types.ObjectId;
  amountReceivedMinor: number;
  method: PaymentMethod;
  referenceNo?: string;
  collectedAt: Date;
  targetMonth: {
    year: number;
    month: number;
  };
  remarks?: string;
  allocations: IPaymentAllocation[];
  walletCreditedMinor: number;
  walletUsedMinor: number;
  status: PaymentStatus;
  voidedBy?: Types.ObjectId;
  voidReason?: string;
  voidedAt?: Date;
  idempotencyKey: string;
  source: PaymentSource;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentDocument extends IPayment, Document {}

const PaymentSchema = new Schema<PaymentDocument>(
  {
    receiptNo: { type: String, required: true, unique: true, index: true },
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    agentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amountReceivedMinor: { type: Number, required: true, min: 1 },
    method: {
      type: String,
      enum: Object.values(PaymentMethod),
      required: true,
    },
    referenceNo: { type: String, trim: true },
    collectedAt: { type: Date, default: Date.now, index: true },
    targetMonth: {
      year: { type: Number, required: true },
      month: { type: Number, required: true, min: 1, max: 12 },
    },
    remarks: { type: String, trim: true },
    allocations: [
      {
        monthlyDueId: { type: Schema.Types.ObjectId, ref: 'MonthlyDue', required: true },
        year: { type: Number, required: true },
        month: { type: Number, required: true },
        amountMinor: { type: Number, required: true, min: 0 },
      },
    ],
    walletCreditedMinor: { type: Number, default: 0, min: 0 },
    walletUsedMinor: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: Object.values(PaymentStatus),
      default: PaymentStatus.POSTED,
      index: true,
    },
    voidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    voidReason: { type: String, trim: true },
    voidedAt: { type: Date },
    idempotencyKey: { type: String, required: true, unique: true, index: true },
    source: {
      type: String,
      enum: Object.values(PaymentSource),
      default: PaymentSource.WEB,
    },
  },
  {
    timestamps: true,
    collection: 'payments',
  }
);

PaymentSchema.index({ clientId: 1, collectedAt: -1 });
PaymentSchema.index({ agentId: 1, collectedAt: -1 });
PaymentSchema.index({ status: 1, collectedAt: -1, clientId: 1 });

export const PaymentModel = mongoose.model<PaymentDocument>('Payment', PaymentSchema);

