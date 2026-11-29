import type { Request, Response } from 'express';
import { userService, type UserService } from './user.service.js';
import { CreateUserSchema, UpdateUserSchema, UpdatePermissionsSchema, ResetUserPasswordSchema } from './user.schema.js';
import type { UserRole, UserStatus } from '@cabledesk/shared';

export class UserController {
  constructor(private service: UserService = userService) {}

  createUser = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = CreateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: parsed.error.format() },
        });
        return;
      }

      const user = await this.service.createUser(parsed.data, req.user!.id);
      res.status(201).json({
        success: true,
        data: {
          id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          status: user.status,
        },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to create user' },
      });
    }
  };

  listUsers = async (req: Request, res: Response): Promise<void> => {
    try {
      const page = req.query['page'] ? parseInt(req.query['page'] as string, 10) : 1;
      const limit = req.query['limit'] ? parseInt(req.query['limit'] as string, 10) : 20;
      const role = req.query['role'] as UserRole | undefined;
      const status = req.query['status'] as UserStatus | undefined;
      const q = req.query['q'] as string | undefined;

      const result = await this.service.listUsers({ page, limit, role, status, q });
      res.status(200).json({
        success: true,
        data: result.users,
        meta: result.meta,
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to list users' },
      });
    }
  };

  getUserById = async (req: Request, res: Response): Promise<void> => {
    try {
      const user = await this.service.getUserById(req.params['id'] as string);
      res.status(200).json({
        success: true,
        data: {
          id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          status: user.status,
          permissionOverrides: user.permissionOverrides,
          twoFactorEnabled: user.twoFactor.enabled,
          lastLoginAt: user.lastLoginAt,
          createdAt: user.createdAt,
        },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to get user' },
      });
    }
  };

  updateUser = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = UpdateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: parsed.error.format() },
        });
        return;
      }

      const user = await this.service.updateUser(req.params['id'] as string, parsed.data, req.user!.id);
      res.status(200).json({
        success: true,
        data: {
          id: user._id,
          name: user.name,
          phone: user.phone,
          status: user.status,
        },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to update user' },
      });
    }
  };

  updatePermissions = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = UpdatePermissionsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid input' },
        });
        return;
      }

      const user = await this.service.updatePermissions(req.params['id'] as string, parsed.data, req.user!.id);
      res.status(200).json({
        success: true,
        data: {
          id: user._id,
          permissionOverrides: user.permissionOverrides,
        },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to update permissions' },
      });
    }
  };

  resetPassword = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = ResetUserPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Password must be at least 10 characters' },
        });
        return;
      }

      await this.service.resetPassword(req.params['id'] as string, parsed.data.newPassword, req.user!.id);
      res.status(200).json({
        success: true,
        data: { message: 'Password reset successfully' },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to reset password' },
      });
    }
  };

  deleteUser = async (req: Request, res: Response): Promise<void> => {
    try {
      await this.service.softDeleteUser(req.params['id'] as string, req.user!.id);
      res.status(200).json({
        success: true,
        data: { message: 'User deleted successfully' },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to delete user' },
      });
    }
  };
}

export const userController = new UserController();

