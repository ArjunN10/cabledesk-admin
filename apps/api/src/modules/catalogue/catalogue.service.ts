import { Types } from 'mongoose';
import { ServiceModel, type ServiceDocument } from '../services/service.model.js';
import { ProviderModel, type ProviderDocument } from '../providers/provider.model.js';
import { PlanModel, type PlanDocument } from '../plans/plan.model.js';
import { AreaModel, type AreaDocument } from '../areas/area.model.js';
import { getSettings, type SettingDocument } from '../settings/setting.model.js';
import { notificationService } from '../notifications/notification.service.js';
import { AppError } from '../../core/errors/app-error.js';
import { assertMinorUnit, ServiceType } from '@cabledesk/shared';
import type {
  CreateCategoryInput,
  CreateProviderInput,
  UpdateProviderInput,
  CreatePlanInput,
  UpdatePlanInput,
  CreateAreaInput,
  UpdateAreaInput,
  UpdateSettingsInput,
} from './catalogue.schema.js';

export class CatalogueService {
  // ─── Services / Categories ────────────────────────────────────────────────
  async seedDefaultServices(): Promise<void> {
    // Clean up any legacy combo services (services are strictly Cable TV and Internet)
    await ServiceModel.deleteMany({ type: ServiceType.BOTH_BUNDLE });

    const defaultServices = [
      {
        name: 'Internet Connection',
        type: ServiceType.INTERNET,
        description: 'High-speed broadband and fiber internet services',
        isActive: true,
      },
      {
        name: 'Cable Connection',
        type: ServiceType.CABLE_TV,
        description: 'Digital and HD cable television channels',
        isActive: true,
      },
    ];

    for (const service of defaultServices) {
      await ServiceModel.findOneAndUpdate(
        { type: service.type },
        { $setOnInsert: service },
        { upsert: true }
      );
    }

    // Default Providers / Subcategories: Asianet for Cable TV, Asianet Broadband for Internet
    const defaultProviders = [
      {
        name: 'Asianet',
        serviceType: ServiceType.CABLE_TV,
        contact: '+91800100400',
        isActive: true,
      },
      {
        name: 'Asianet Broadband',
        serviceType: ServiceType.INTERNET,
        contact: '+91800100401',
        isActive: true,
      },
      {
        name: 'Airtel Fiber',
        serviceType: ServiceType.INTERNET,
        contact: '+91800100402',
        isActive: true,
      },
      {
        name: 'Jio Fiber',
        serviceType: ServiceType.INTERNET,
        contact: '+91800100403',
        isActive: true,
      },
    ];

    for (const prov of defaultProviders) {
      await ProviderModel.findOneAndUpdate(
        { name: prov.name, serviceType: prov.serviceType },
        { $setOnInsert: prov },
        { upsert: true }
      );
    }
  }

  async listServices(): Promise<ServiceDocument[]> {
    await this.seedDefaultServices();
    return ServiceModel.find().sort({ type: 1 });
  }

  async createCategory(input: CreateCategoryInput): Promise<ServiceDocument> {
    const escapedName = input.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existing = await ServiceModel.findOne({
      $or: [{ type: input.type }, { name: new RegExp(`^${escapedName}$`, 'i') }],
    });
    if (existing) {
      throw new AppError(409, 'CATEGORY_EXISTS', 'A service category with this name or type already exists');
    }
    return ServiceModel.create(input);
  }

  // ─── Providers ────────────────────────────────────────────────────────────
  async listProviders(serviceType?: ServiceType): Promise<ProviderDocument[]> {
    const filter: Record<string, unknown> = {
      isActive: true,
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    };
    if (serviceType) {
      filter['serviceType'] = serviceType;
    }
    return ProviderModel.find(filter).sort({ name: 1 });
  }

  async createProvider(input: CreateProviderInput): Promise<ProviderDocument> {
    const escapedName = input.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existing = await ProviderModel.findOne({
      serviceType: input.serviceType,
      name: new RegExp(`^${escapedName}$`, 'i'),
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    });
    if (existing) {
      throw new AppError(409, 'PROVIDER_EXISTS', 'A provider with this name already exists for this service');
    }
    return ProviderModel.create(input);
  }

  async updateProvider(id: string, input: UpdateProviderInput): Promise<ProviderDocument> {
    const provider = await ProviderModel.findOneAndUpdate(
      {
        _id: id,
        $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
      },
      { $set: input },
      { new: true }
    );
    if (!provider) {
      throw new AppError(404, 'NOT_FOUND', 'Provider not found');
    }
    return provider;
  }

  async deleteProvider(id: string): Promise<{ deleted: boolean; id: string; name: string }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new AppError(400, 'INVALID_ID', 'Invalid subcategory ID format');
    }

    const provider = await ProviderModel.findOne({
      _id: new Types.ObjectId(id),
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    });
    if (!provider) {
      throw new AppError(404, 'NOT_FOUND', 'Subcategory / Provider not found');
    }

    // 1. Cascade soft-delete / archive any active plans linked to this subcategory
    await PlanModel.updateMany(
      { providerId: new Types.ObjectId(id) },
      { $set: { isActive: false, deletedAt: new Date() } }
    );

    // 2. Soft-delete & deactivate the subcategory from active onboarding & routing
    provider.isActive = false;
    provider.deletedAt = new Date();
    await provider.save();

    return { deleted: true, id, name: provider.name };
  }

  // ─── Plans ────────────────────────────────────────────────────────────────
  async listPlans(providerId?: string, serviceType?: ServiceType): Promise<PlanDocument[]> {
    const filter: Record<string, unknown> = { isActive: true };
    if (providerId) filter['providerId'] = new Types.ObjectId(providerId);
    if (serviceType) filter['serviceType'] = serviceType;
    return PlanModel.find(filter).populate('providerId').sort({ amountMinor: 1 });
  }

  async createPlan(input: CreatePlanInput): Promise<PlanDocument> {
    assertMinorUnit(input.amountMinor, 'amountMinor');

    const provider = await ProviderModel.findById(input.providerId);
    if (!provider || !provider.isActive) {
      throw new AppError(404, 'NOT_FOUND', 'Active provider not found');
    }

    return PlanModel.create({
      serviceType: input.serviceType,
      providerId: new Types.ObjectId(input.providerId),
      name: input.name,
      amountMinor: input.amountMinor,
      billingCycle: input.billingCycle,
      isActive: true,
    });
  }

  async updatePlan(id: string, input: UpdatePlanInput): Promise<PlanDocument> {
    if (input.amountMinor !== undefined) {
      assertMinorUnit(input.amountMinor, 'amountMinor');
    }
    const plan = await PlanModel.findByIdAndUpdate(id, { $set: input }, { new: true });
    if (!plan) {
      throw new AppError(404, 'NOT_FOUND', 'Plan not found');
    }
    return plan;
  }

  // ─── Areas ────────────────────────────────────────────────────────────────
  async listAreas(): Promise<AreaDocument[]> {
    return AreaModel.find({ isActive: true }).sort({ name: 1 });
  }

  async createArea(input: CreateAreaInput): Promise<AreaDocument> {
    const existing = await AreaModel.findOne({ code: input.code.trim().toUpperCase() });
    if (existing) {
      throw new AppError(409, 'AREA_EXISTS', 'An area with this code already exists');
    }
    return AreaModel.create(input);
  }

  async updateArea(id: string, input: UpdateAreaInput): Promise<AreaDocument> {
    const area = await AreaModel.findByIdAndUpdate(id, { $set: input }, { new: true });
    if (!area) {
      throw new AppError(404, 'NOT_FOUND', 'Area not found');
    }
    return area;
  }

  // ─── Settings ─────────────────────────────────────────────────────────────
  async getSettings(): Promise<SettingDocument> {
    return getSettings();
  }

  async updateSettings(input: UpdateSettingsInput): Promise<SettingDocument> {
    const settings = await getSettings();
    const { notificationsConfig, ...rest } = input;
    Object.assign(settings, rest);
    if (notificationsConfig) {
      settings.notificationsConfig = {
        ...(settings.notificationsConfig || {}),
        ...notificationsConfig,
      };
    }
    await settings.save();
    if (notificationsConfig) {
      notificationService.broadcastSettingsUpdated(settings.notificationsConfig);
    }
    return settings;
  }
}

export const catalogueService = new CatalogueService();
