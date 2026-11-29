import mongoose, { Schema, type Document } from 'mongoose';
import { ServiceType } from '@cabledesk/shared';

export interface IService {
  name: string;
  type: ServiceType;
  description?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ServiceDocument extends IService, Document {}

const ServiceSchema = new Schema<ServiceDocument>(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: Object.values(ServiceType), required: true, unique: true },
    description: { type: String, trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
    collection: 'services',
  }
);

export const ServiceModel = mongoose.model<ServiceDocument>('Service', ServiceSchema);

