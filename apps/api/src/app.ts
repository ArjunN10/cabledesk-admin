import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import hpp from 'hpp';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { httpLogger, logger } from './config/logger.js';
import { env } from './config/env.js';
import { authRouter } from './modules/auth/auth.router.js';
import { userRouter } from './modules/users/user.router.js';
import { catalogueRouter } from './modules/catalogue/catalogue.router.js';
import { paymentRouter } from './modules/payments/payment.router.js';
import { clientRouter } from './modules/clients/client.router.js';
import { accountsRouter } from './modules/accounts/accounts.router.js';
import { revenueRouter } from './modules/revenue/revenue.router.js';
import { duesRouter } from './modules/dues/dues.router.js';
import { reportsRouter } from './modules/reports/reports.router.js';
import { notificationRouter } from './modules/notifications/notification.router.js';
import { databaseRouter } from './modules/database/database.router.js';
import { AppError } from './core/errors/app-error.js';
import { ZodError } from 'zod';

const app: Express = express();

// Trust Render / Cloudflare reverse proxy so req.ip & rate limiters use real client IP
app.set('trust proxy', 1);

// ─── Security headers ─────────────────────────────────────────────────────────
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: true,
  })
);

// ─── CORS ─────────────────────────────────────────────────────────────────────
const normalizeOrigin = (url: string) => url.trim().replace(/\/+$/, '');
const allowedOrigins = env.CORS_ORIGIN.split(',').map(normalizeOrigin).filter(Boolean);

const isOriginAllowed = (origin: string): boolean => {
  const normalized = normalizeOrigin(origin);
  if (allowedOrigins.includes('*')) return true;
  if (allowedOrigins.includes(normalized)) return true;

  return allowedOrigins.some((allowed) => {
    if (allowed.includes('*')) {
      const pattern = allowed.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      return new RegExp(`^${pattern}$`, 'i').test(normalized);
    }
    return false;
  });
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
  })
);

// ─── Global rate limiter ──────────────────────────────────────────────────────
const globalLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    env.NODE_ENV === 'test' ||
    env.NODE_ENV === 'development' ||
    req.path === '/health/live' ||
    req.path === '/health/ready',
  message: { success: false, error: { code: 'RATE_LIMIT', message: 'Too many requests' } },
});

app.use(globalLimiter);

// ─── HTTP Parameter Pollution protection ──────────────────────────────────────
app.use(hpp());

// ─── Compression ──────────────────────────────────────────────────────────────
app.use(compression());

// ─── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use(cookieParser());

// ─── HTTP logging ─────────────────────────────────────────────────────────────
app.use(httpLogger);

// ─── Request ID middleware ────────────────────────────────────────────────────
app.use((req: Request, res: Response, next: NextFunction) => {
  const requestId = (req.headers['x-request-id'] as string) || randomUUID();
  req.headers['x-request-id'] = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
});

// ─── NoSQL injection guard ────────────────────────────────────────────────────
app.use((req: Request, res: Response, next: NextFunction) => {
  const isMalicious = (obj: unknown): boolean => {
    if (typeof obj !== 'object' || obj === null) return false;
    return Object.keys(obj).some(
      (key) => key.startsWith('$') || key.includes('.')
    );
  };

  if (isMalicious(req.body) || isMalicious(req.query) || isMalicious(req.params)) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_INPUT', message: 'Invalid input detected' },
    });
    return;
  }
  next();
});

// ─── Health endpoints ─────────────────────────────────────────────────────────
app.get('/health/live', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok' });
});

app.get('/health/ready', (_req: Request, res: Response) => {
  const readyState = mongoose.connection.readyState;
  const dbConnected = readyState === mongoose.ConnectionStates.connected;
  if (!dbConnected) {
    res.status(503).json({ status: 'not ready', db: 'disconnected' });
    return;
  }
  res.status(200).json({ status: 'ok', db: 'connected' });
});

// ─── API info ─────────────────────────────────────────────────────────────────
app.get('/api/v1', (_req: Request, res: Response) => {
  res.status(200).json({ name: env.APP_NAME, version: '0.1.0' });
});

// ─── Feature Routes ───────────────────────────────────────────────────────────
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', userRouter);
app.use('/api/v1', catalogueRouter);
app.use('/api/v1/payments', paymentRouter);
app.use('/api/v1/clients', clientRouter);
app.use('/api/v1/accounts', accountsRouter);
app.use('/api/v1/revenue', revenueRouter);
app.use('/api/v1/dues', duesRouter);
app.use('/api/v1/reports', reportsRouter);
app.use('/api/v1/notifications', notificationRouter);
app.use('/api/v1/database', databaseRouter);

// ─── 404 handler ──────────────────────────────────────────────────────────────
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: 'The requested resource was not found' },
  });
});

// ─── Global error handler ─────────────────────────────────────────────────────
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    res.status(err.status).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const formattedErrors = err.issues.map((i) => {
      const field = i.path.join('.');
      return field ? `${field}: ${i.message}` : i.message;
    });
    const message = formattedErrors.length > 0 ? formattedErrors.join('; ') : 'Validation failed';
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message,
        details: err.issues,
      },
    });
    return;
  }

  logger.error({ err, msg: 'Unhandled error' });
  const isProd = env.NODE_ENV === 'production';
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: isProd ? 'An internal error occurred' : err.message,
      ...(isProd ? {} : { stack: err.stack }),
    },
  });
});

export { app };
