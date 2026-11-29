import type { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { duesService } from './dues.service.js';
import { z } from 'zod';

const WaiveDueSchema = z.object({
  reason: z.string().trim().min(3, 'Waiver reason is required'),
});

export class DuesController {
  async getAgeing(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const report = await duesService.getAgeingReport();
      res.json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  }

  async getOverdue(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const agentId = req.query.agentId as string | undefined;
      const minDaysOverdue = req.query.minDaysOverdue
        ? parseInt(req.query.minDaysOverdue as string, 10)
        : undefined;

      const clients = await duesService.getOverdueClients({
        agentId,
        minDaysOverdue,
      });

      res.json({ success: true, data: clients });
    } catch (err) {
      next(err);
    }
  }

  async waiveDue(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const parsed = WaiveDueSchema.parse(req.body);
      const actorId = new Types.ObjectId(req.user!.id);

      const due = await duesService.waiveDue(id, parsed.reason, actorId, {
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json({ success: true, data: due });
    } catch (err) {
      next(err);
    }
  }
}

export const duesController = new DuesController();

