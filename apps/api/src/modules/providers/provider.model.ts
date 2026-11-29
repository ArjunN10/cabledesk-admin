import mongoose, { Schema, type Document } from 'mongoose';
import { ServiceType } from '@cabledesk/shared';

export interface IProvider {
  serviceType: ServiceType;
  name: string;
  contact?: string;
  isActive: boolean;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProviderDocument extends IProvider, Document {}

const ProviderSchema = new Schema<ProviderDocument>(
  {
    serviceType: {
      type: String,
      enum: Object.values(ServiceType),
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    contact: { type: String, trim: true },
    isActive: { type: Boolean, default: true, index: true },
    deletedAt: { type: Date, index: true },
  },
  {
    timestamps: true,
    collection: 'providers',
  }
);

ProviderSchema.index({ serviceType: 1, name: 1 });

export const ProviderModel = mongoose.model<ProviderDocument>('Provider', ProviderSchema);

