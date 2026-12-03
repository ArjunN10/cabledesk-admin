import { z } from 'zod';
import { ClientStatus, SuspensionType, ServiceType, PaymentMethod, CollectionType } from '@cabledesk/shared';

export const ClientSubscriptionInputSchema = z.object({
  serviceType: z.nativeEnum(ServiceType),
  providerId: z.string().min(1, 'Provider ID is required'),
  planId: z.string().nullable().optional().or(z.literal('')),
  amountMinor: z.number().int().min(0).optional(),
  planName: z.string().trim().nullable().optional(),
  boxNumber: z.string().trim().nullable().optional().or(z.literal('')),
  macId: z.string().trim().nullable().optional().or(z.literal('')),
  additionalProviderIds: z.array(z.string()).max(5).nullable().optional(),
  startedAt: z.coerce.date().nullable().optional(),
});

export const CreateClientSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  address: z.string().trim().min(3, 'Address must be at least 3 characters'),
  phone: z
    .string()
    .trim()
    .min(7, 'Phone number must be at least 7 characters')
    .max(15, 'Phone number cannot exceed 15 characters'),
  whatsapp: z.string().trim().nullable().optional().or(z.literal('')),
  email: z.string().trim().email('Invalid email address').nullable().optional().or(z.literal('')),
  macId: z.string().trim().nullable().optional().or(z.literal('')),
  additionalProviderIds: z.array(z.string()).max(5).nullable().optional(),
  collectionType: z.nativeEnum(CollectionType).default(CollectionType.AGENT),
  assignedAgentId: z.string().nullable().optional().or(z.literal('')),
  activationDate: z.coerce.date().nullable().optional(),
  billingStartMonth: z
    .object({
      year: z.number().int().min(2000).max(2100),
      month: z.number().int().min(1).max(12),
    })
    .optional(),
  monthlyAmountMinor: z.number().int().min(0).optional(),
  subscriptions: z
    .array(ClientSubscriptionInputSchema)
    .min(1, 'At least one subscription (Internet or Cable TV) is required'),
  notes: z.string().trim().nullable().optional().or(z.literal('')),
  initialPaymentMinor: z.number().int().min(0).optional(),
  initialPaymentMethod: z.nativeEnum(PaymentMethod).optional(),
  initialPaymentNote: z.string().trim().nullable().optional().or(z.literal('')),
  initialWalletTopupMinor: z.number().int().min(0).optional(),
});

export const UpdateClientSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').optional(),
  address: z.string().trim().min(3, 'Address must be at least 3 characters').optional(),
  phone: z.string().trim().min(7).max(15).optional(),
  whatsapp: z.string().trim().nullable().optional().or(z.literal('')),
  email: z.string().trim().email('Invalid email address').nullable().optional().or(z.literal('')),
  collectionType: z.nativeEnum(CollectionType).optional(),
  assignedAgentId: z.string().nullable().optional().or(z.literal('')),
  notes: z.string().trim().nullable().optional().or(z.literal('')),
  monthlyAmountMinor: z.number().int().min(0).optional(),
  macId: z.string().trim().nullable().optional().or(z.literal('')),
  additionalProviderIds: z.array(z.string()).max(5).nullable().optional(),
  subscriptions: z.array(ClientSubscriptionInputSchema).optional(),
});

export const SuspendClientSchema = z
  .object({
    type: z.nativeEnum(SuspensionType),
    reason: z.string().trim().min(3, 'Suspension reason is required'),
    from: z.coerce.date().optional(),
    until: z.coerce.date().optional(),
    confirmationName: z.string().trim().optional(),
  })
  .refine(
    (data) => {
      if (data.from && data.until) {
        return data.until.getTime() > data.from.getTime();
      }
      return true;
    },
    {
      message: 'Auto-reinstatement date must be after the suspension date',
      path: ['until'],
    }
  );

export const ReinstateClientSchema = z.object({
  resumedAt: z.coerce.date().optional(),
  note: z.string().trim().max(500).optional(),
});

export const AddRemarkSchema = z.object({
  text: z.string().trim().min(1, 'Remark cannot be empty'),
});

export const CLIENT_SORT_FIELDS = [
  'name',
  'clientCode',
  'outstandingBalanceMinor',
  'monthlyAmountMinor',
  'walletBalanceMinor',
  'createdAt',
  'activationDate',
  'periodCollectedMinor',
  'lastCollectedAt',
] as const;

export const ClientListQuerySchema = z
  .object({
    q: z.string().optional(),
    status: z.nativeEnum(ClientStatus).optional(),
    serviceType: z.nativeEnum(ServiceType).optional(),
    collectionType: z.nativeEnum(CollectionType).optional(),
    assignedAgentId: z.string().optional(),
    paymentState: z.enum(['ALL', 'DUE', 'PAID', 'WALLET']).optional(),
    collectionFrom: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || !Number.isNaN(Date.parse(v)), 'Invalid collectionFrom date'),
    collectionTo: z
      .string()
      .trim()
      .optional()
      .refine((v) => !v || !Number.isNaN(Date.parse(v)), 'Invalid collectionTo date'),
    page: z
      .string()
      .optional()
      .transform((v) => (v ? parseInt(v, 10) : 1))
      .pipe(z.number().int().min(1)),
    limit: z
      .string()
      .optional()
      .transform((v) => (v ? parseInt(v, 10) : 20))
      .pipe(z.number().int().min(1).max(500)),
    sortBy: z.enum(CLIENT_SORT_FIELDS).optional().default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
  })
  .refine(
    (data) => {
      if (data.collectionFrom && data.collectionTo) {
        return Date.parse(data.collectionFrom) <= Date.parse(data.collectionTo);
      }
      return true;
    },
    {
      message: 'collectionFrom date must be before or equal to collectionTo date',
      path: ['collectionFrom'],
    }
  );

export const Client360QuerySchema = z.object({
  year: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : new Date().getFullYear()))
    .pipe(z.number().int().min(2000).max(2100)),
});

export const RequestCollectionEditSchema = z.object({
  paymentId: z.string().optional(),
  reason: z.string().trim().min(3, 'Please provide a valid reason (min 3 characters)'),
});

export const ApproveCollectionEditSchema = z.object({
  paymentId: z.string().optional(),
  reason: z.string().trim().optional(),
});

export const CorrectCollectionSchema = z.object({
  paymentId: z.string().optional(),
  amountMinor: z.number().int().positive('Collection amount must be greater than zero'),
  method: z.nativeEnum(PaymentMethod),
  referenceNo: z.string().trim().optional(),
  remarks: z.string().trim().optional(),
});

