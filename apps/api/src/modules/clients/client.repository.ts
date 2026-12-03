import { Types, type ClientSession, type FilterQuery } from 'mongoose';
import { CollectionType, PaymentStatus, ServiceType } from '@cabledesk/shared';
import { ClientModel, type ClientDocument } from './client.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import type { ClientListFilters, ClientListSummary } from './client.types.js';

interface PeriodPaymentStat {
  periodCollectedMinor: number;
  periodPaymentsCount: number;
  lastCollectedAt: Date;
}

function parseCollectionBoundary(raw: string, bound: 'start' | 'end'): Date {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const suffix = bound === 'start' ? 'T00:00:00.000+05:30' : 'T23:59:59.999+05:30';
    return new Date(`${trimmed}${suffix}`);
  }
  return new Date(trimmed);
}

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
      .populate('suspension.by', 'name role')
      .populate('suspensionHistory.by', 'name role')
      .populate('suspensionHistory.resumedBy', 'name role')
      .populate('remarks.createdBy', 'name role');
  }

  async findByClientCode(clientCode: string): Promise<ClientDocument | null> {
    return ClientModel.findOne({
      clientCode,
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    });
  }

  async find(filters: ClientListFilters): Promise<{
    clients: Array<
      ClientDocument & {
        periodCollectedMinor?: number;
        periodPaymentsCount?: number;
        lastCollectedAt?: Date;
      }
    >;
    total: number;
    summary: ClientListSummary;
  }> {
    const dateFilterActive = Boolean(filters.collectionFrom || filters.collectionTo);
    const periodStatsByClient = new Map<string, PeriodPaymentStat>();
    let collectedClientObjectIds: Types.ObjectId[] | null = null;

    if (dateFilterActive) {
      const collectedAtFilter: { $gte?: Date; $lte?: Date } = {};
      if (filters.collectionFrom) {
        collectedAtFilter.$gte = parseCollectionBoundary(filters.collectionFrom, 'start');
      }
      if (filters.collectionTo) {
        collectedAtFilter.$lte = parseCollectionBoundary(filters.collectionTo, 'end');
      }

      const aggregated = await PaymentModel.aggregate<{
        _id: Types.ObjectId;
        periodCollectedMinor: number;
        periodPaymentsCount: number;
        lastCollectedAt: Date;
      }>([
        {
          $match: {
            status: PaymentStatus.POSTED,
            collectedAt: collectedAtFilter,
          },
        },
        {
          $group: {
            _id: '$clientId',
            periodCollectedMinor: { $sum: '$amountReceivedMinor' },
            periodPaymentsCount: { $sum: 1 },
            lastCollectedAt: { $max: '$collectedAt' },
          },
        },
      ]);

      if (aggregated.length === 0) {
        return {
          clients: [],
          total: 0,
          summary: {
            periodCollectedTotalMinor: 0,
            periodPaymentsTotalCount: 0,
            dateFilterActive: true,
          },
        };
      }

      collectedClientObjectIds = aggregated.map((entry) => {
        periodStatsByClient.set(String(entry._id), {
          periodCollectedMinor: entry.periodCollectedMinor,
          periodPaymentsCount: entry.periodPaymentsCount,
          lastCollectedAt: entry.lastCollectedAt,
        });
        return entry._id;
      });
    }

    const conditions: FilterQuery<ClientDocument>[] = [
      {
        $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
      },
    ];

    if (collectedClientObjectIds) {
      conditions.push({ _id: { $in: collectedClientObjectIds } });
    }

    if (filters.status) {
      conditions.push({ status: filters.status });
    }

    if (filters.collectionType) {
      conditions.push({ collectionType: filters.collectionType });
    }

    if (filters.assignedAgentId) {
      conditions.push({ assignedAgentId: new Types.ObjectId(filters.assignedAgentId) });
    }

    if (filters.paymentState === 'DUE') {
      conditions.push({ outstandingBalanceMinor: { $gt: 0 } });
    } else if (filters.paymentState === 'PAID') {
      conditions.push({ outstandingBalanceMinor: { $lte: 0 } });
    } else if (filters.paymentState === 'WALLET') {
      conditions.push({ walletBalanceMinor: { $gt: 0 } });
    }

    if (filters.serviceType === ServiceType.CABLE_TV) {
      conditions.push({
        $or: [
          { 'subscriptions.serviceType': ServiceType.CABLE_TV },
          { macId: { $exists: true, $nin: [null, ''] } },
        ],
      });
    } else if (filters.serviceType === ServiceType.INTERNET) {
      conditions.push({ 'subscriptions.serviceType': ServiceType.INTERNET });
    } else if (filters.serviceType === ServiceType.BOTH_BUNDLE) {
      conditions.push({
        $or: [
          { 'subscriptions.serviceType': ServiceType.BOTH_BUNDLE },
          {
            $and: [
              { 'subscriptions.serviceType': ServiceType.CABLE_TV },
              { 'subscriptions.serviceType': ServiceType.INTERNET },
            ],
          },
        ],
      });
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
          { macId: regex },
        ],
      });
    }

    const query: FilterQuery<ClientDocument> =
      conditions.length === 1 ? conditions[0]! : { $and: conditions };

    const page = filters.page || 1;
    const limit = filters.limit || 20;
    const skip = (page - 1) * limit;

    const sortField = filters.sortBy || 'createdAt';
    const sortDir = filters.sortOrder === 'asc' ? 1 : -1;
    const isPaymentDerivedSort =
      sortField === 'periodCollectedMinor' || sortField === 'lastCollectedAt';

    let clientsRaw: Array<Record<string, unknown>>;
    let total: number;

    if (isPaymentDerivedSort) {
      const allMatched = await ClientModel.find(query)
        .populate('assignedAgentId', 'name phone')
        .lean();
      total = allMatched.length;

      // If no date range filter was applied, compute all-time posted payment totals for matched clients
      if (!dateFilterActive && allMatched.length > 0) {
        const allIds = allMatched.map((c) => c._id as Types.ObjectId);
        const allTimeStats = await PaymentModel.aggregate<{
          _id: Types.ObjectId;
          periodCollectedMinor: number;
          periodPaymentsCount: number;
          lastCollectedAt: Date;
        }>([
          {
            $match: {
              status: PaymentStatus.POSTED,
              clientId: { $in: allIds },
            },
          },
          {
            $group: {
              _id: '$clientId',
              periodCollectedMinor: { $sum: '$amountReceivedMinor' },
              periodPaymentsCount: { $sum: 1 },
              lastCollectedAt: { $max: '$collectedAt' },
            },
          },
        ]);
        for (const stat of allTimeStats) {
          periodStatsByClient.set(String(stat._id), {
            periodCollectedMinor: stat.periodCollectedMinor,
            periodPaymentsCount: stat.periodPaymentsCount,
            lastCollectedAt: stat.lastCollectedAt,
          });
        }
      }

      const sorted = [...allMatched].sort((a, b) => {
        const statA = periodStatsByClient.get(String(a._id));
        const statB = periodStatsByClient.get(String(b._id));
        const valA =
          sortField === 'periodCollectedMinor'
            ? statA?.periodCollectedMinor ?? 0
            : statA?.lastCollectedAt
              ? new Date(statA.lastCollectedAt).getTime()
              : 0;
        const valB =
          sortField === 'periodCollectedMinor'
            ? statB?.periodCollectedMinor ?? 0
            : statB?.lastCollectedAt
              ? new Date(statB.lastCollectedAt).getTime()
              : 0;

        if (valA !== valB) {
          return (valA - valB) * sortDir;
        }
        return String(a.name || '').localeCompare(String(b.name || ''));
      });

      clientsRaw = sorted.slice(skip, skip + limit) as Array<Record<string, unknown>>;
    } else {
      const [docs, count] = await Promise.all([
        ClientModel.find(query)
          .collation({ locale: 'en', strength: 2 })
          .populate('assignedAgentId', 'name phone')
          .sort({ [sortField]: sortDir, _id: 1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        ClientModel.countDocuments(query),
      ]);
      clientsRaw = docs as Array<Record<string, unknown>>;
      total = count;
    }

    // Calculate summary across all matching clients when a collection date filter is active
    let periodCollectedTotalMinor = 0;
    let periodPaymentsTotalCount = 0;

    if (dateFilterActive && total > 0) {
      const matchedIds = await ClientModel.find(query).select('_id').lean();
      for (const row of matchedIds) {
        const stat = periodStatsByClient.get(String(row._id));
        if (stat) {
          periodCollectedTotalMinor += stat.periodCollectedMinor;
          periodPaymentsTotalCount += stat.periodPaymentsCount;
        }
      }
    }

    const enrichedClients = clientsRaw.map((doc) => {
      const stat = periodStatsByClient.get(String(doc._id));
      if (!stat) return doc;
      return {
        ...doc,
        periodCollectedMinor: stat.periodCollectedMinor,
        periodPaymentsCount: stat.periodPaymentsCount,
        lastCollectedAt: stat.lastCollectedAt,
      };
    });

    return {
      clients: enrichedClients as unknown as Array<
        ClientDocument & {
          periodCollectedMinor?: number;
          periodPaymentsCount?: number;
          lastCollectedAt?: Date;
        }
      >,
      total,
      summary: {
        periodCollectedTotalMinor,
        periodPaymentsTotalCount,
        dateFilterActive,
      },
    };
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
