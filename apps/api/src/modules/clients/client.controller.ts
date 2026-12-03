import type { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { clientService } from './client.service.js';
import {
  CreateClientSchema,
  UpdateClientSchema,
  SuspendClientSchema,
  ReinstateClientSchema,
  AddRemarkSchema,
  ClientListQuerySchema,
  Client360QuerySchema,
  RequestCollectionEditSchema,
  ApproveCollectionEditSchema,
  CorrectCollectionSchema,
} from './client.schema.js';
import { UserRole, CollectionType } from '@cabledesk/shared';
import { AppError } from '../../core/errors/app-error.js';

export class ClientController {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = CreateClientSchema.parse(req.body);
      const actorId = new Types.ObjectId(req.user!.id);
      const client = await clientService.createClient(parsed, actorId, {
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.status(201).json({
        success: true,
        data: client,
      });
    } catch (err) {
      next(err);
    }
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = ClientListQuerySchema.parse(req.query);
      const isAgent = req.user?.role === UserRole.COLLECTION_AGENT;

      const filters = {
        ...query,
        ...(isAgent && {
          scopedAgentId: new Types.ObjectId(req.user!.id),
        }),
      };

      const { clients, total, summary } = await clientService.listClients(filters);
      const limit = query.limit || 20;
      const totalPages = Math.ceil(total / limit) || 1;

      res.json({
        success: true,
        data: clients,
        summary,
        meta: {
          page: query.page || 1,
          limit,
          total,
          totalPages,
        },
      });
    } catch (err) {
      next(err);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const client = await clientService.getClientById(id);

      // Scoping check for collection agents: cannot view ONLINE clients or clients assigned to another agent
      if (req.user?.role === UserRole.COLLECTION_AGENT) {
        if (client.collectionType === CollectionType.ONLINE) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied to online collection client');
        }
        const rawAssigned = client.assignedAgentId as unknown;
        const assignedId =
          rawAssigned && typeof rawAssigned === 'object' && '_id' in rawAssigned
            ? String((rawAssigned as { _id: unknown })._id)
            : rawAssigned
            ? String(rawAssigned)
            : undefined;
        const isAssigned = assignedId === req.user.id;
        if (!isAssigned) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied to unassigned client');
        }
      }

      res.json({
        success: true,
        data: client,
      });
    } catch (err) {
      next(err);
    }
  }

  async get360(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const query = Client360QuerySchema.parse(req.query);
      const view = await clientService.getClient360(id, query.year);

      // Scoping check for collection agents: cannot view ONLINE clients or clients assigned to another agent
      if (req.user?.role === UserRole.COLLECTION_AGENT) {
        const client = view.client;
        if (client.collectionType === CollectionType.ONLINE) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied to online collection client');
        }
        const rawAssigned = client.assignedAgentId as unknown;
        const assignedId =
          rawAssigned && typeof rawAssigned === 'object' && '_id' in rawAssigned
            ? String((rawAssigned as { _id: unknown })._id)
            : rawAssigned
            ? String(rawAssigned)
            : undefined;
        const isAssigned = assignedId === req.user.id;
        if (!isAssigned) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied to unassigned client');
        }
      }

      res.json({
        success: true,
        data: view,
      });
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const parsed = UpdateClientSchema.parse(req.body);
      const actorId = new Types.ObjectId(req.user!.id);
      const client = await clientService.updateClient(id, parsed, actorId, {
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json({
        success: true,
        data: client,
      });
    } catch (err) {
      next(err);
    }
  }

  async suspend(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const parsed = SuspendClientSchema.parse(req.body);
      const actorId = new Types.ObjectId(req.user!.id);
      const client = await clientService.suspendClient(id, parsed, actorId, {
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json({
        success: true,
        data: client,
      });
    } catch (err) {
      next(err);
    }
  }

  async reinstate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const parsed = ReinstateClientSchema.parse(req.body ?? {});
      const actorId = new Types.ObjectId(req.user!.id);
      const client = await clientService.reinstateClient(
        id,
        actorId,
        {
          ip: req.ip,
          userAgent: req.get('user-agent'),
        },
        parsed
      );

      res.json({
        success: true,
        data: client,
      });
    } catch (err) {
      next(err);
    }
  }

  async addRemark(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const parsed = AddRemarkSchema.parse(req.body);
      const actorId = new Types.ObjectId(req.user!.id);

      if (req.user?.role === UserRole.COLLECTION_AGENT) {
        const existing = await clientService.getClientById(id);
        const rawAssigned = existing.assignedAgentId as unknown;
        const assignedId =
          rawAssigned && typeof rawAssigned === 'object' && '_id' in rawAssigned
            ? String((rawAssigned as { _id: unknown })._id)
            : rawAssigned
            ? String(rawAssigned)
            : undefined;
        if (assignedId !== req.user.id) {
          throw new AppError(403, 'FORBIDDEN', 'Access denied to unassigned client');
        }
      }

      const client = await clientService.addRemark(id, parsed.text, actorId);

      res.json({
        success: true,
        data: client.remarks,
      });
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const actorId = new Types.ObjectId(req.user!.id);
      await clientService.deleteClient(id, actorId, {
        ip: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json({
        success: true,
        data: { deleted: true },
      });
    } catch (err) {
      next(err);
    }
  }

  async requestCollectionEdit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const parsed = RequestCollectionEditSchema.parse(req.body);
      const actorId = new Types.ObjectId(req.user!.id);

      const client = await clientService.requestCollectionEdit(
        id,
        parsed.paymentId,
        parsed.reason,
        actorId
      );

      res.json({
        success: true,
        data: client,
      });
    } catch (err) {
      next(err);
    }
  }

  async approveCollectionEdit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const parsed = ApproveCollectionEditSchema.parse(req.body);
      const actorId = new Types.ObjectId(req.user!.id);

      const client = await clientService.approveCollectionEdit(
        id,
        parsed.paymentId,
        parsed.reason,
        actorId
      );

      res.json({
        success: true,
        data: client,
      });
    } catch (err) {
      next(err);
    }
  }

  async revokeCollectionEdit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const actorId = new Types.ObjectId(req.user!.id);

      const client = await clientService.revokeCollectionEdit(id, actorId);

      res.json({
        success: true,
        data: client,
      });
    } catch (err) {
      next(err);
    }
  }

  async correctCollection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const parsed = CorrectCollectionSchema.parse(req.body);
      const actorId = new Types.ObjectId(req.user!.id);

      const result = await clientService.correctCollection(
        id,
        parsed.paymentId,
        parsed,
        actorId,
        {
          ip: req.ip,
          userAgent: req.get('user-agent'),
        }
      );

      res.json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
}

export const clientController = new ClientController();
