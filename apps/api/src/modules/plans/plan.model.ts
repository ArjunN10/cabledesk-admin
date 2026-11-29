import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { ServiceType, BillingCycle } from '@cabledesk/shared';

export interface IPlan {
  serviceType: ServiceType;
  providerId: Types.ObjectId;
  name: string;
  amountMinor: number;
  billingCycle: BillingCycle;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlanDocument extends IPlan, Document {}

const PlanSchema = new Schema<PlanDocument>(
  {
    serviceType: {
      type: String,
      enum: Object.values(ServiceType),
      required: true,
      index: true,
    },
    providerId: {
      type: Schema.Types.ObjectId,
      ref: 'Provider',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    amountMinor: { type: Number, required: true, min: 0 },
    billingCycle: {
      type: String,
      enum: Object.values(BillingCycle),
      default: BillingCycle.MONTHLY,
      required: true,
    },
    isActive: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
    collection: 'plans',
  }
);

PlanSchema.index({ providerId: 1, isActive: 1 });

export const PlanModel = mongoose.model<PlanDocument>('Plan', PlanSchema);

