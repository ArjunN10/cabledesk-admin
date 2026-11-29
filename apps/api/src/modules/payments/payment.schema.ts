import { z } from 'zod';
import { PaymentMethod, PaymentSource } from '@cabledesk/shared';

export const CollectionPreviewQuerySchema = z.object({
  clientId: z.string().min(1, 'clientId is required'),
  amountMinor: z.string().transform((v) => parseInt(v, 10)).pipe(z.number().int().min(1)),
  year: z.string().transform((v) => parseInt(v, 10)).pipe(z.number().int().min(2000)),
  month: z.string().transform((v) => parseInt(v, 10)).pipe(z.number().int().min(1).max(12)),
});

export const CollectPaymentBodySchema = z.object({
  clientId: z.string().min(1, 'clientId is required'),
  amountMinor: z.number().int().min(1, 'Amount must be at least 1 minor unit'),
  method: z.enum([
    PaymentMethod.CASH,
    PaymentMethod.UPI,
    PaymentMethod.BANK,
    PaymentMethod.CARD,
    PaymentMethod.OTHER,
  ]),
  referenceNo: z.string().optional(),
  targetMonth: z.object({
    year: z.number().int().min(2000),
    month: z.number().int().min(1).max(12),
  }),
  remarks: z.string().optional(),
  idempotencyKey: z.string().uuid('idempotencyKey must be a valid UUID'),
  source: z
    .enum([
      PaymentSource.WEB,
      PaymentSource.MOBILE,
      PaymentSource.OFFLINE_SYNC,
      PaymentSource.CLIENT_CREATION,
      PaymentSource.WALLET_TOPUP,
    ])
    .optional(),
});

export const VoidPaymentBodySchema = z.object({
  voidReason: z.string().min(3, 'A valid reason of at least 3 characters is required'),
});

