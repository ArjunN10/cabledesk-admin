import type { Request, Response } from 'express';
import { authService, type AuthService } from './auth.service.js';
import { LoginSchema, ChangePasswordSchema, Verify2FASchema, UpdateProfileSchema } from './auth.schema.js';
import { env } from '../../config/env.js';
import { ACCESS_TOKEN_TTL_MS, REFRESH_TOKEN_TTL_MS, verifyAccessToken } from '../../core/security/jwt.js';

const isProduction = env.NODE_ENV === 'production';

export const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProduction,
  sameSite: (isProduction ? 'none' : 'lax') as 'none' | 'lax',
  path: '/',
};

export class AuthController {
  constructor(private service: AuthService = authService) {}

  login = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = LoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: parsed.error.format() },
        });
        return;
      }

      const result = await this.service.login(parsed.data, {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      });

      if ('requires2FA' in result) {
        res.status(200).json({
          success: true,
          data: { requires2FA: true, tempToken: result.tempToken },
        });
        return;
      }

      // Set cookies
      res.cookie('access_token', result.accessToken, {
        ...COOKIE_OPTIONS,
        maxAge: ACCESS_TOKEN_TTL_MS,
      });

      res.cookie('refresh_token', result.refreshToken, {
        ...COOKIE_OPTIONS,
        maxAge: REFRESH_TOKEN_TTL_MS,
      });

      res.status(200).json({
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
          refreshToken: result.refreshToken,
        },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Login failed' },
      });
    }
  };

  refreshToken = async (req: Request, res: Response): Promise<void> => {
    try {
      const body = req.body as { refreshToken?: string } | undefined;
      const refreshToken = (req.cookies?.['refresh_token'] as string | undefined) || body?.refreshToken;
      if (!refreshToken) {
        res.status(401).json({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Refresh token required' },
        });
        return;
      }

      const result = await this.service.refreshToken(refreshToken, {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.cookie('access_token', result.accessToken, {
        ...COOKIE_OPTIONS,
        maxAge: ACCESS_TOKEN_TTL_MS,
      });

      res.cookie('refresh_token', result.refreshToken, {
        ...COOKIE_OPTIONS,
        maxAge: REFRESH_TOKEN_TTL_MS,
      });

      res.status(200).json({
        success: true,
        data: {
          accessToken: result.accessToken,
          refreshToken: result.refreshToken,
        },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 401).json({
        success: false,
        error: { code: error.code || 'INVALID_REFRESH', message: error.message || 'Failed to refresh token' },
      });
    }
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as { refreshToken?: string } | undefined;
    const refreshToken =
      (req.cookies?.['refresh_token'] as string | undefined) || body?.refreshToken;
    let userId = req.user?.id;

    if (!userId) {
      const accessToken =
        (req.cookies?.['access_token'] as string | undefined) ||
        (req.headers.authorization?.startsWith('Bearer ')
          ? req.headers.authorization.slice(7)
          : undefined);
      if (accessToken) {
        try {
          const decoded = verifyAccessToken(accessToken);
          userId = decoded.userId;
        } catch {
          // Fallback to refresh token session lookup inside service.logout
        }
      }
    }

    await this.service.logout(refreshToken, userId, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.clearCookie('access_token', COOKIE_OPTIONS);
    res.clearCookie('refresh_token', COOKIE_OPTIONS);

    res.status(200).json({
      success: true,
      data: { message: 'Logged out successfully' },
    });
  };

  getMe = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        return;
      }
      const user = await this.service.getProfile(req.user.id);
      res.status(200).json({
        success: true,
        data: { user },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to load profile' },
      });
    }
  };

  updateProfile = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        return;
      }

      const parsed = UpdateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0]?.message || 'Invalid profile input';
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: firstIssue, details: parsed.error.format() },
        });
        return;
      }

      const user = await this.service.updateSuperAdminProfile(req.user.id, parsed.data, {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.status(200).json({
        success: true,
        data: { user, message: 'Profile and login credentials updated successfully' },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to update profile' },
      });
    }
  };

  changePassword = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        return;
      }

      const parsed = ChangePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0]?.message || 'Invalid input';
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: firstIssue, details: parsed.error.format() },
        });
        return;
      }

      await this.service.changePassword(req.user.id, parsed.data);
      res.clearCookie('access_token', COOKIE_OPTIONS);
      res.clearCookie('refresh_token', COOKIE_OPTIONS);

      res.status(200).json({
        success: true,
        data: { message: 'Password changed successfully. Please log in again.' },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to change password' },
      });
    }
  };

  setup2FA = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        return;
      }
      const data = await this.service.setup2FA(req.user.id);
      res.status(200).json({ success: true, data });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to setup 2FA' },
      });
    }
  };

  confirm2FA = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        return;
      }
      const parsed = Verify2FASchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Code is required' },
        });
        return;
      }

      await this.service.confirm2FA(req.user.id, parsed.data.code);
      res.status(200).json({ success: true, data: { message: '2FA enabled successfully' } });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 400).json({
        success: false,
        error: { code: error.code || 'INVALID_CODE', message: error.message || 'Failed to enable 2FA' },
      });
    }
  };

  disable2FA = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } });
        return;
      }
      const parsed = Verify2FASchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Code is required' },
        });
        return;
      }

      await this.service.disable2FA(req.user.id, parsed.data.code);
      res.status(200).json({ success: true, data: { message: '2FA disabled successfully' } });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 400).json({
        success: false,
        error: { code: error.code || 'INVALID_CODE', message: error.message || 'Failed to disable 2FA' },
      });
    }
  };
}

export const authController = new AuthController();

