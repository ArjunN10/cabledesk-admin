import mongoose, { Schema, type Document } from 'mongoose';

export interface IArea {
  name: string;
  code: string;
  description?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AreaDocument extends IArea, Document {}

const AreaSchema = new Schema<AreaDocument>(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
    description: { type: String, trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
    collection: 'areas',
  }
);

export const AreaModel = mongoose.model<AreaDocument>('Area', AreaSchema);

