import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IPushSubscription {
  userId: Types.ObjectId;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface PushSubscriptionDocument extends IPushSubscription, Document {}

const PushSubscriptionSchema = new Schema<PushSubscriptionDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
  },
  {
    timestamps: true,
    collection: 'pushSubscriptions',
  }
);

export const PushSubscriptionModel = mongoose.model<PushSubscriptionDocument>(
  'PushSubscription',
  PushSubscriptionSchema
);

