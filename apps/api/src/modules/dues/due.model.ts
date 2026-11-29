import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { MonthlyDueStatus, ServiceType } from '@cabledesk/shared';

export interface IPlanSnapshot {
  serviceType: ServiceType;
  providerId: Types.ObjectId;
  planId?: Types.ObjectId;
  planName: string;
  amountMinor: number;
}

export interface IMonthlyDue {
  clientId: Types.ObjectId;
  year: number;
  month: number;
  billedAmountMinor: number;
  paidAmountMinor: number;
  waivedAmountMinor: number;
  status: MonthlyDueStatus;
  dueDate: Date;
  planSnapshot: IPlanSnapshot[];
  createdAt: Date;
  updatedAt: Date;
}

export interface MonthlyDueDocument extends IMonthlyDue, Document {}

const MonthlyDueSchema = new Schema<MonthlyDueDocument>(
  {
    clientId: { type: Schema.Types.ObjectId, ref: 'Client', required: true, index: true },
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    billedAmountMinor: { type: Number, required: true, min: 0 },
    paidAmountMinor: { type: Number, default: 0, min: 0 },
    waivedAmountMinor: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: Object.values(MonthlyDueStatus),
      default: MonthlyDueStatus.UNPAID,
      index: true,
    },
    dueDate: { type: Date, required: true },
    planSnapshot: [
      {
        serviceType: { type: String, enum: Object.values(ServiceType), required: true },
        providerId: { type: Schema.Types.ObjectId, ref: 'Provider', required: true },
        planId: { type: Schema.Types.ObjectId, ref: 'Plan', required: false },
        planName: { type: String, required: true },
        amountMinor: { type: Number, required: true },
      },
    ],
  },
  {
    timestamps: true,
    collection: 'monthlyDues',
  }
);

// CRITICAL: Unique index preventing duplicate dues for the same client in the same month
MonthlyDueSchema.index({ clientId: 1, year: 1, month: 1 }, { unique: true });
MonthlyDueSchema.index({ year: 1, month: 1, status: 1 });

export const MonthlyDueModel = mongoose.model<MonthlyDueDocument>('MonthlyDue', MonthlyDueSchema);

