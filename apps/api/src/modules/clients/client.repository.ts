import { Types, type ClientSession, type FilterQuery } from 'mongoose';
import { CollectionType } from '@cabledesk/shared';
import { ClientModel, type ClientDocument } from './client.model.js';
import type { ClientListFilters } from './client.types.js';

export class ClientRepository {
  async create(data: Partial<ClientDocument>, session?: ClientSession): Promise<ClientDocument> {
    const [client] = await ClientModel.create([data], { session });
    if (!client) {
      throw new Error('Failed to create client document');
    }
    return client;
  }

  async findById(id: string | Types.ObjectId, session?: ClientSession): Promise<ClientDocument | null> {
    return ClientModel.findOne({
      _id: new Types.ObjectId(id),
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    }).session(session || null);
  }

  async findByIdWithDetails(id: string | Types.ObjectId): Promise<ClientDocument | null> {
    return ClientModel.findOne({
      _id: new Types.ObjectId(id),
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    })
      .populate('assignedAgentId', 'name email phone role')
      .populate('subscriptions.providerId', 'name code')
      .populate('subscriptions.planId', 'name priceMinor speed validityDays')
      .populate('subscriptions.additionalProviderIds', 'name code')
      .populate('additionalProviderIds', 'name code')
      .populate('remarks.createdBy', 'name role');
  }

  async findByClientCode(clientCode: string): Promise<ClientDocument | null> {
    return ClientModel.findOne({
      clientCode,
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    });
  }

  async find(filters: ClientListFilters): Promise<{ clients: ClientDocument[]; total: number }> {
    const conditions: FilterQuery<ClientDocument>[] = [
      {
        $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
      },
    ];

    if (filters.status) {
      conditions.push({ status: filters.status });
    }

    if (filters.collectionType) {
      conditions.push({ collectionType: filters.collectionType });
    }

    if (filters.assignedAgentId) {
      conditions.push({ assignedAgentId: new Types.ObjectId(filters.assignedAgentId) });
    }

    // Agent scoping: if caller is a restricted agent, restrict to AGENT collection and assigned to this agent
    if (filters.scopedAgentId) {
      conditions.push({
        collectionType: CollectionType.AGENT,
        assignedAgentId: filters.scopedAgentId,
      });
    }

    if (filters.q && filters.q.trim()) {
      const escaped = filters.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      conditions.push({
        $or: [
          { name: regex },
          { phone: regex },
          { clientCode: regex },
          { address: regex },
        ],
      });
    }

    const query: FilterQuery<ClientDocument> =
      conditions.length === 1 ? conditions[0]! : { $and: conditions };

    const page = filters.page || 1;
    const limit = filters.limit || 20;
    const skip = (page - 1) * limit;

    const sortField = filters.sortBy || 'createdAt';
    const sortOrder = filters.sortOrder === 'asc' ? 1 : -1;

    const [clients, total] = await Promise.all([
      ClientModel.find(query)
        .populate('assignedAgentId', 'name phone')
        .sort({ [sortField]: sortOrder })
        .skip(skip)
        .limit(limit)
        .lean(),
      ClientModel.countDocuments(query),
    ]);

    return { clients: clients as unknown as ClientDocument[], total };
  }

  async update(
    id: string | Types.ObjectId,
    update: Partial<ClientDocument>,
    session?: ClientSession
  ): Promise<ClientDocument | null> {
    return ClientModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
      },
      { $set: update },
      { new: true, session }
    );
  }

  async softDelete(id: string | Types.ObjectId, session?: ClientSession): Promise<ClientDocument | null> {
    return ClientModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id) },
      { $set: { deletedAt: new Date() } },
      { new: true, session }
    );
  }

  async addRemark(
    id: string | Types.ObjectId,
    remark: { text: string; createdBy: Types.ObjectId; createdAt: Date },
    session?: ClientSession
  ): Promise<ClientDocument | null> {
    return ClientModel.findByIdAndUpdate(
      id,
      { $push: { remarks: remark } },
      { new: true, session }
    );
  }
}
