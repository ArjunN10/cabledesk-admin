import { z } from 'zod';
import { LedgerEntryType, WalletTransactionType } from '@cabledesk/shared';

export const LedgerQuerySchema = z.object({
  clientId: z.string().optional(),
  entryType: z.nativeEnum(LedgerEntryType).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  page: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 1))
    .pipe(z.number().int().min(1)),
  limit: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 25))
    .pipe(z.number().int().min(1).max(100)),
});

export const WalletQuerySchema = z.object({
  clientId: z.string().optional(),
  type: z.nativeEnum(WalletTransactionType).optional(),
  direction: z.enum(['IN', 'OUT']).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  page: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 1))
    .pipe(z.number().int().min(1)),
  limit: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : 25))
    .pipe(z.number().int().min(1).max(100)),
});

export const CashBookQuerySchema = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  agentId: z.string().optional(),
});

export const CollectionVsBilledQuerySchema = z.object({
  year: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : new Date().getFullYear()))
    .pipe(z.number().int().min(2000).max(2100)),
  month: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : undefined))
    .pipe(z.number().int().min(1).max(12).optional()),
});

