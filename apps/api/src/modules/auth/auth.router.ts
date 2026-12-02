import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authController } from './auth.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { UserRole } from '@cabledesk/shared';
import { env } from '../../config/env.js';

const router: Router = Router();

// Strict rate limiter for sensitive authentication operations (brute-force defense)
const authBruteForceLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: env.NODE_ENV === 'development' ? 200 : 10, // 10 attempts in production
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    error: { code: 'RATE_LIMIT', message: 'Too many authentication attempts. Please try again later.' },
  },
});

router.post('/login', authBruteForceLimiter, authController.login);
router.post('/refresh', authController.refreshToken);
router.post('/logout', authController.logout);

// Protected routes
router.get('/me', requireAuth, authController.getMe);
router.patch(
  '/profile',
  requireAuth,
  requireRole(UserRole.SUPER_ADMIN),
  authBruteForceLimiter,
  authController.updateProfile
);
router.post(
  '/change-password',
  requireAuth,
  requireRole(UserRole.SUPER_ADMIN),
  authBruteForceLimiter,
  authController.changePassword
);
router.post('/2fa/setup', requireAuth, authController.setup2FA);
router.post('/2fa/confirm', requireAuth, authBruteForceLimiter, authController.confirm2FA);
router.post('/2fa/disable', requireAuth, authController.disable2FA);

export const authRouter: Router = router;

