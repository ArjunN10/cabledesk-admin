import { z } from 'zod';
import { UserRole, UserStatus } from '@cabledesk/shared';

export const CreateUserSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').trim(),
  email: z.string().email('Invalid email address').trim().toLowerCase(),
  phone: z.string().min(10, 'Phone must be at least 10 digits').trim(),
  password: z.string().min(10, 'Password must be at least 10 characters'),
  role: z.enum([UserRole.ADMIN, UserRole.COLLECTION_AGENT]),
});
export type CreateUserInput = z.infer<typeof CreateUserSchema>;

export const UpdateUserSchema = z.object({
  name: z.string().min(2).trim().optional(),
  phone: z.string().min(10).trim().optional(),
  status: z.enum([UserStatus.ACTIVE, UserStatus.RESTRICTED, UserStatus.DISABLED]).optional(),
});
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

export const UpdatePermissionsSchema = z.object({
  grant: z.array(z.string()).default([]),
  revoke: z.array(z.string()).default([]),
});
export type UpdatePermissionsInput = z.infer<typeof UpdatePermissionsSchema>;

export const ResetUserPasswordSchema = z.object({
  newPassword: z.string().min(10, 'Password must be at least 10 characters'),
});
export type ResetUserPasswordInput = z.infer<typeof ResetUserPasswordSchema>;

