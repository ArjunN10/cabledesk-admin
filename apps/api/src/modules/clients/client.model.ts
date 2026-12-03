import mongoose, { Schema, type Document, type Types } from 'mongoose';
import { ClientStatus, SuspensionType, ServiceType, CollectionType } from '@cabledesk/shared';

export interface ISubscription {
  serviceType: ServiceType;
  providerId: Types.ObjectId;
  planId?: Types.ObjectId;
  planName?: string;
  planAmountSnapshotMinor: number;
  boxNumber?: string;
  macId?: string;
  additionalProviderIds?: Types.ObjectId[];
  startedAt: Date;
  isActive: boolean;
}

export interface ISuspension {
  type: SuspensionType;
  reason: string;
  from: Date;
  until?: Date;
  by: Types.ObjectId;
  suspendedAt?: Date;
  preActivationNotifiedAt?: Date;
  confirmationName?: string;
}

export interface ISuspensionHistory {
  _id?: Types.ObjectId;
  type: SuspensionType;
  reason: string;
  from: Date;
  until?: Date;
  by: Types.ObjectId;
  suspendedAt: Date;
  confirmationName?: string;
  billingPausedFromMonth?: {
    year: number;
    month: number;
  };
  resumedAt?: Date;
  resumedBy?: Types.ObjectId;
  resumptionType?: 'MANUAL' | 'AUTOMATIC';
  resumedNote?: string;
  billingResumedFromMonth?: {
    year: number;
    month: number;
  };
}

export interface IClientRemark {
  _id?: Types.ObjectId;
  text: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

export interface ICollectionEditUnlock {
  isUnlocked: boolean;
  targetMonth?: { year: number; month: number };
  paymentId?: Types.ObjectId;
  unlockedBy?: Types.ObjectId;
  unlockedAt?: Date;
  reason?: string;
  requestedBy?: Types.ObjectId;
  requestedAt?: Date;
  requestNote?: string;
}

export interface IClient {
  clientCode: string;
  name: string;
  address: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  macId?: string;
  additionalProviderIds?: Types.ObjectId[];
  subscriptions: ISubscription[];
  monthlyAmountMinor: number;
  collectionType: CollectionType;
  assignedAgentId?: Types.ObjectId;
  activationDate: Date;
  billingStartMonth: {
    year: number;
    month: number;
  };
  status: ClientStatus;
  suspension?: ISuspension;
  lastReactivatedAt?: Date;
  suspensionHistory: ISuspensionHistory[];
  collectionEditUnlock?: ICollectionEditUnlock;
  remarks: IClientRemark[];
  walletBalanceMinor: number;
  outstandingBalanceMinor: number;
  notes?: string;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ClientDocument extends IClient, Document {}

const SubscriptionSchema = new Schema<ISubscription>(
  {
    serviceType: { type: String, enum: Object.values(ServiceType), required: true },
    providerId: { type: Schema.Types.ObjectId, ref: 'Provider', required: true },
    planId: { type: Schema.Types.ObjectId, ref: 'Plan', required: false },
    planName: { type: String, trim: true },
    planAmountSnapshotMinor: { type: Number, required: true, min: 0 },
    boxNumber: { type: String, trim: true },
    macId: { type: String, trim: true },
    additionalProviderIds: [{ type: Schema.Types.ObjectId, ref: 'Provider' }],
    startedAt: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const RemarkSchema = new Schema<IClientRemark>(
  {
    text: { type: String, required: true, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const SuspensionHistorySchema = new Schema<ISuspensionHistory>(
  {
    type: {
      type: String,
      enum: Object.values(SuspensionType),
      required: true,
    },
    reason: { type: String, required: true, trim: true },
    from: { type: Date, required: true },
    until: { type: Date },
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    suspendedAt: { type: Date, default: Date.now, required: true },
    confirmationName: { type: String, trim: true },
    billingPausedFromMonth: {
      year: { type: Number },
      month: { type: Number, min: 1, max: 12 },
    },
    resumedAt: { type: Date },
    resumedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resumptionType: { type: String, enum: ['MANUAL', 'AUTOMATIC'] },
    resumedNote: { type: String, trim: true },
    billingResumedFromMonth: {
      year: { type: Number },
      month: { type: Number, min: 1, max: 12 },
    },
  },
  { _id: true }
);

const ClientSchema = new Schema<ClientDocument>(
  {
    clientCode: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true, index: true },
    whatsapp: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    macId: { type: String, trim: true },
    additionalProviderIds: [{ type: Schema.Types.ObjectId, ref: 'Provider' }],
    subscriptions: { type: [SubscriptionSchema], default: [] },
    monthlyAmountMinor: { type: Number, default: 0, min: 0 },
    collectionType: {
      type: String,
      enum: Object.values(CollectionType),
      default: CollectionType.AGENT,
      index: true,
    },
    assignedAgentId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    activationDate: { type: Date, default: Date.now },
    billingStartMonth: {
      year: { type: Number, required: true },
      month: { type: Number, required: true, min: 1, max: 12 },
    },
    status: {
      type: String,
      enum: Object.values(ClientStatus),
      default: ClientStatus.ACTIVE,
      index: true,
    },
    suspension: {
      type: new Schema(
        {
          type: {
            type: String,
            enum: Object.values(SuspensionType),
          },
          reason: { type: String },
          from: { type: Date },
          until: { type: Date },
          by: { type: Schema.Types.ObjectId, ref: 'User' },
          suspendedAt: { type: Date },
          preActivationNotifiedAt: { type: Date },
          confirmationName: { type: String },
        },
        { _id: false }
      ),
      default: undefined,
    },
    lastReactivatedAt: { type: Date },
    suspensionHistory: { type: [SuspensionHistorySchema], default: [] },
    collectionEditUnlock: {
      type: new Schema(
        {
          isUnlocked: { type: Boolean, default: false },
          targetMonth: {
            year: { type: Number },
            month: { type: Number },
          },
          paymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
          unlockedBy: { type: Schema.Types.ObjectId, ref: 'User' },
          unlockedAt: { type: Date },
          reason: { type: String, trim: true },
          requestedBy: { type: Schema.Types.ObjectId, ref: 'User' },
          requestedAt: { type: Date },
          requestNote: { type: String, trim: true },
        },
        { _id: false }
      ),
      default: undefined,
    },
    remarks: { type: [RemarkSchema], default: [] },
    walletBalanceMinor: { type: Number, default: 0, min: 0 },
    outstandingBalanceMinor: { type: Number, default: 0, min: 0 },
    notes: { type: String, trim: true },
    deletedAt: { type: Date },
  },
  {
    timestamps: true,
    collection: 'clients',
  }
);

ClientSchema.index({ name: 'text', phone: 'text', clientCode: 'text' });
ClientSchema.index({ status: 1, assignedAgentId: 1 });
ClientSchema.index({ status: 1, 'suspension.until': 1 });
ClientSchema.index({ collectionType: 1, assignedAgentId: 1, status: 1 });
ClientSchema.index({ name: 1 });
ClientSchema.index({ outstandingBalanceMinor: -1 });
ClientSchema.index({ monthlyAmountMinor: -1 });
ClientSchema.index({ createdAt: -1 });

export const ClientModel = mongoose.model<ClientDocument>('Client', ClientSchema);

