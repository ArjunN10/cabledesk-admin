import type { Request, Response } from 'express';
import { catalogueService, type CatalogueService } from './catalogue.service.js';
import {
  CreateCategorySchema,
  CreateProviderSchema,
  UpdateProviderSchema,
  CreatePlanSchema,
  UpdatePlanSchema,
  CreateAreaSchema,
  UpdateAreaSchema,
  UpdateSettingsSchema,
} from './catalogue.schema.js';
import type { ServiceType } from '@cabledesk/shared';

export class CatalogueController {
  constructor(private service: CatalogueService = catalogueService) {}

  // ─── Services / Categories ────────────────────────────────────────────────
  getServices = async (_req: Request, res: Response): Promise<void> => {
    const services = await this.service.listServices();
    res.status(200).json({ success: true, data: services });
  };

  createCategory = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = CreateCategorySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } });
        return;
      }
      const category = await this.service.createCategory(parsed.data);
      res.status(201).json({ success: true, data: category });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to create category' },
      });
    }
  };

  // ─── Providers ────────────────────────────────────────────────────────────
  getProviders = async (req: Request, res: Response): Promise<void> => {
    const serviceType = req.query['serviceType'] as ServiceType | undefined;
    const providers = await this.service.listProviders(serviceType);
    res.status(200).json({ success: true, data: providers });
  };

  createProvider = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = CreateProviderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } });
        return;
      }
      const provider = await this.service.createProvider(parsed.data);
      res.status(201).json({ success: true, data: provider });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to create provider' },
      });
    }
  };

  updateProvider = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = UpdateProviderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } });
        return;
      }
      const provider = await this.service.updateProvider(req.params['id'] as string, parsed.data);
      res.status(200).json({ success: true, data: provider });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to update provider' },
      });
    }
  };

  deleteProvider = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = req.params['id'] as string;
      const result = await this.service.deleteProvider(id);
      res.status(200).json({ success: true, data: result });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to delete provider' },
      });
    }
  };

  // ─── Plans ────────────────────────────────────────────────────────────────
  getPlans = async (req: Request, res: Response): Promise<void> => {
    const providerId = req.query['providerId'] as string | undefined;
    const serviceType = req.query['serviceType'] as ServiceType | undefined;
    const plans = await this.service.listPlans(providerId, serviceType);
    res.status(200).json({ success: true, data: plans });
  };

  createPlan = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = CreatePlanSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid input', details: parsed.error.format() },
        });
        return;
      }
      const plan = await this.service.createPlan(parsed.data);
      res.status(201).json({ success: true, data: plan });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to create plan' },
      });
    }
  };

  updatePlan = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = UpdatePlanSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } });
        return;
      }
      const plan = await this.service.updatePlan(req.params['id'] as string, parsed.data);
      res.status(200).json({ success: true, data: plan });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to update plan' },
      });
    }
  };

  // ─── Areas ────────────────────────────────────────────────────────────────
  getAreas = async (_req: Request, res: Response): Promise<void> => {
    const areas = await this.service.listAreas();
    res.status(200).json({ success: true, data: areas });
  };

  createArea = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = CreateAreaSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } });
        return;
      }
      const area = await this.service.createArea(parsed.data);
      res.status(201).json({ success: true, data: area });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to create area' },
      });
    }
  };

  updateArea = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = UpdateAreaSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } });
        return;
      }
      const area = await this.service.updateArea(req.params['id'] as string, parsed.data);
      res.status(200).json({ success: true, data: area });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to update area' },
      });
    }
  };

  // ─── Settings ─────────────────────────────────────────────────────────────
  getBrand = async (_req: Request, res: Response): Promise<void> => {
    try {
      const settings = await this.service.getSettings();
      res.status(200).json({
        success: true,
        data: {
          businessName: settings.businessName || 'CableDesk CRM',
          logo: settings.logo || '',
          currency: 'INR',
        },
      });
    } catch {
      res.status(200).json({
        success: true,
        data: {
          businessName: 'CableDesk CRM',
          logo: '',
          currency: 'INR',
        },
      });
    }
  };

  getSettings = async (_req: Request, res: Response): Promise<void> => {
    const settings = await this.service.getSettings();
    res.status(200).json({ success: true, data: settings });
  };

  updateSettings = async (req: Request, res: Response): Promise<void> => {
    try {
      const parsed = UpdateSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid input' } });
        return;
      }
      const settings = await this.service.updateSettings(parsed.data);
      res.status(200).json({ success: true, data: settings });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: { code: error.code || 'INTERNAL_ERROR', message: error.message || 'Failed to update settings' },
      });
    }
  };
}

export const catalogueController = new CatalogueController();

