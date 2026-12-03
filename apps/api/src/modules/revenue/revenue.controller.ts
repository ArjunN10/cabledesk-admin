import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { revenueService } from './revenue.service.js';

const IntelligenceQuerySchema = z.object({
  periodType: z.enum(['DAILY', 'MONTHLY', 'YEARLY']).optional().default('MONTHLY'),
  year: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : undefined))
    .pipe(z.number().int().min(2000).max(2100).optional()),
  month: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : undefined))
    .pipe(z.number().int().min(1).max(12).optional()),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (expected YYYY-MM-DD)')
    .optional(),
});

export class RevenueController {
  async getIntelligence(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = IntelligenceQuerySchema.parse(req.query);
      const report = await revenueService.getFinancialIntelligence(parsed);
      res.json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }
  async getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const year = req.query.year ? parseInt(req.query.year as string, 10) : new Date().getFullYear();
      const month = req.query.month ? parseInt(req.query.month as string, 10) : undefined;

      const summary = await revenueService.getRevenueSummary(year, month);
      res.json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }

  async getByService(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const year = req.query.year ? parseInt(req.query.year as string, 10) : new Date().getFullYear();
      const breakdown = await revenueService.getRevenueByService(year);
      res.json({ success: true, data: breakdown });
    } catch (err) {
      next(err);
    }
  }

  async getByArea(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.json({ success: true, data: [] });
    } catch (err) {
      next(err);
    }
  }

  async getByAgent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const year = req.query.year ? parseInt(req.query.year as string, 10) : new Date().getFullYear();
      const month = req.query.month ? parseInt(req.query.month as string, 10) : undefined;
      const breakdown = await revenueService.getRevenueByAgent(year, month);
      res.json({ success: true, data: breakdown });
    } catch (err) {
      next(err);
    }
  }

  async getTrend(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const year = req.query.year ? parseInt(req.query.year as string, 10) : new Date().getFullYear();
      const trend = await revenueService.getMonthlyTrend(year);
      res.json({ success: true, data: trend });
    } catch (err) {
      next(err);
    }
  }
}

export const revenueController = new RevenueController();

