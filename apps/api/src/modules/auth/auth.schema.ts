import { z } from 'zod';

export const LoginSchema = z.object({
  email: z.string().email('Invalid email address').trim().toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  totpCode: z.string().optional(),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(10, 'Password must be at least 10 characters'),
});
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;

export const UpdateProfileSchema = z
  .object({
    name: z.string().min(2, 'Name must be at least 2 characters').trim().optional(),
    email: z.string().email('Invalid email address').trim().toLowerCase().optional(),
    phone: z.string().min(10, 'Phone must be at least 10 digits').trim().optional(),
    currentPassword: z.string().min(1, 'Current password is required').optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.email !== undefined || data.phone !== undefined,
    { message: 'At least one profile field (name, email, or phone) must be provided' }
  );
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;

export const Setup2FASchema = z.object({
  code: z.string().length(6, 'TOTP code must be 6 digits'),
});
export type Setup2FAInput = z.infer<typeof Setup2FASchema>;

export const Verify2FASchema = z.object({
  code: z.string().min(6, 'Code must be at least 6 characters'),
});
export type Verify2FAInput = z.infer<typeof Verify2FASchema>;

