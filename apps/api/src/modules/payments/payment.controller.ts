import type { Request, Response, NextFunction } from 'express';
import { paymentService, type PaymentService } from './payment.service.js';
import { voidService, type VoidService } from './void.service.js';
import { receiptService } from './receipt.service.js';
import { PaymentModel } from './payment.model.js';
import {
  CollectionPreviewQuerySchema,
  CollectPaymentBodySchema,
  VoidPaymentBodySchema,
} from './payment.schema.js';

export class PaymentController {
  constructor(
    private payService: PaymentService = paymentService,
    private vService: VoidService = voidService
  ) {}

  getPreview = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = CollectionPreviewQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid query parameters', details: parsed.error.format() },
        });
        return;
      }

      const preview = await this.payService.getCollectionPreview(
        parsed.data.clientId,
        parsed.data.amountMinor,
        parsed.data.year,
        parsed.data.month,
        req.user?.id,
        req.user?.role
      );

      res.status(200).json({ success: true, data: preview });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to get preview' },
      });
    }
  };

  collectPayment = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = CollectPaymentBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid payment data', details: parsed.error.format() },
        });
        return;
      }

      const result = await this.payService.collectPayment(
        {
          clientId: parsed.data.clientId,
          amountReceivedMinor: parsed.data.amountMinor,
          method: parsed.data.method,
          referenceNo: parsed.data.referenceNo,
          targetMonth: parsed.data.targetMonth,
          remarks: parsed.data.remarks,
          idempotencyKey: parsed.data.idempotencyKey,
          source: parsed.data.source,
        },
        req.user!.id,
        req.user?.role
      );

      res.status(201).json({
        success: true,
        data: result,
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Payment collection failed' },
      });
    }
  };

  voidPayment = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = VoidPaymentBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Valid void reason required' },
        });
        return;
      }

      const payment = await this.vService.voidPayment(
        req.params['id'] as string,
        parsed.data.voidReason,
        req.user!.id
      );

      res.status(200).json({
        success: true,
        data: payment,
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to void payment' },
      });
    }
  };

  listPayments = async (req: Request, res: Response): Promise<void> => {
    try {
      const page = req.query['page'] ? parseInt(req.query['page'] as string, 10) : 1;
      const limit = req.query['limit'] ? parseInt(req.query['limit'] as string, 10) : 20;
      const clientId = req.query['clientId'] as string | undefined;
      const agentId = req.query['agentId'] as string | undefined;

      const filter: Record<string, unknown> = {};
      if (clientId) filter['clientId'] = clientId;
      if (agentId) filter['agentId'] = agentId;

      const [payments, total] = await Promise.all([
        PaymentModel.find(filter)
          .sort({ collectedAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .populate('clientId', 'name clientCode phone')
          .populate('agentId', 'name email'),
        PaymentModel.countDocuments(filter),
      ]);

      res.status(200).json({
        success: true,
        data: payments,
        meta: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to list payments' },
      });
    }
  };

  getPaymentById = async (req: Request, res: Response): Promise<void> => {
    try {
      const payment = await PaymentModel.findById(req.params['id'])
        .populate('clientId', 'name clientCode phone address')
        .populate('agentId', 'name email')
        .populate('voidedBy', 'name email');

      if (!payment) {
        res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Payment not found' } });
        return;
      }

      res.status(200).json({ success: true, data: payment });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to get payment' },
      });
    }
  };

  downloadReceiptPdf = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = req.params['id'] as string;
      const pdfBuffer = await receiptService.generateReceiptPdf(id);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="receipt-${id}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  };
}

export const paymentController = new PaymentController();

