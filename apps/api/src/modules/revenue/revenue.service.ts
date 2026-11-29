import { Types } from 'mongoose';
import { MonthlyDueModel } from '../dues/due.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import { ClientModel } from '../clients/client.model.js';
import { UserModel } from '../users/user.model.js';
import { ClientStatus, MonthlyDueStatus, PaymentStatus, ServiceType, UserRole, UserStatus } from '@cabledesk/shared';
import type {
  RevenueSummary,
  MonthSummary,
  ServiceRevenueBreakdown,
  AreaRevenueBreakdown,
  AgentRevenueBreakdown,
  MonthTrendItem,
} from './revenue.types.js';

interface SummaryAgg {
  _id: null;
  totalBilledMinor: number;
  totalPaidMinor: number;
  totalWaivedMinor: number;
}

interface ServiceAgg {
  _id: ServiceType;
  billedMinor: number;
}

interface AgentAgg {
  _id: Types.ObjectId | null;
  collectedMinor: number;
  receiptsCount: number;
}

interface MonthTrendAgg {
  _id: number;
  billedMinor: number;
  collectedMinor: number;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export class RevenueService {
  async getRevenueSummary(year: number, month?: number): Promise<RevenueSummary> {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    const match: Record<string, unknown> = { year };
    if (month) match['month'] = month;

    const [duesAgg, thisMonthAgg, pendingAccountsCount, activeClientsCount] = await Promise.all([
      MonthlyDueModel.aggregate<SummaryAgg>([
        { $match: match },
        {
          $group: {
            _id: null,
            totalBilledMinor: { $sum: '$billedAmountMinor' },
            totalPaidMinor: { $sum: '$paidAmountMinor' },
            totalWaivedMinor: { $sum: '$waivedAmountMinor' },
          },
        },
      ]),
      MonthlyDueModel.aggregate<SummaryAgg>([
        { $match: { year: currentYear, month: currentMonth } },
        {
          $group: {
            _id: null,
            totalBilledMinor: { $sum: '$billedAmountMinor' },
            totalPaidMinor: { $sum: '$paidAmountMinor' },
            totalWaivedMinor: { $sum: '$waivedAmountMinor' },
          },
        },
      ]),
      MonthlyDueModel.countDocuments({
        year: currentYear,
        month: currentMonth,
        status: { $in: [MonthlyDueStatus.UNPAID, MonthlyDueStatus.PARTIAL] },
      }),
      ClientModel.countDocuments({
        status: ClientStatus.ACTIVE,
        $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
      }),
    ]);

    const res: SummaryAgg = duesAgg[0] || {
      _id: null,
      totalBilledMinor: 0,
      totalPaidMinor: 0,
      totalWaivedMinor: 0,
    };
    const totalBilled = res.totalBilledMinor;
    const totalPaid = res.totalPaidMinor;
    const totalWaived = res.totalWaivedMinor;
    const outstanding = Math.max(0, totalBilled - (totalPaid + totalWaived));

    const collectionRate =
      totalBilled > 0
        ? Math.round(((totalPaid + totalWaived) / totalBilled) * 10000) / 100
        : 100;

    const tmRes: SummaryAgg = thisMonthAgg[0] || {
      _id: null,
      totalBilledMinor: 0,
      totalPaidMinor: 0,
      totalWaivedMinor: 0,
    };
    const tmBilled = tmRes.totalBilledMinor;
    const tmPaid = tmRes.totalPaidMinor;
    const tmWaived = tmRes.totalWaivedMinor;
    const tmOutstanding = Math.max(0, tmBilled - (tmPaid + tmWaived));
    const tmRate =
      tmBilled > 0
        ? Math.round(((tmPaid + tmWaived) / tmBilled) * 10000) / 100
        : 100;

    const thisMonthName = MONTH_NAMES[currentMonth - 1] || `Month ${currentMonth}`;

    return {
      period: month ? `${year}-${month.toString().padStart(2, '0')}` : `${year}`,
      totalBilledMinor: totalBilled,
      totalCollectedMinor: totalPaid,
      totalWaivedMinor: totalWaived,
      totalOutstandingMinor: outstanding,
      collectionRatePercentage: collectionRate,
      activeClientsCount,
      thisMonth: {
        year: currentYear,
        month: currentMonth,
        monthName: thisMonthName,
        period: `${thisMonthName.slice(0, 3)} ${currentYear}`,
        billedMinor: tmBilled,
        collectedMinor: tmPaid,
        waivedMinor: tmWaived,
        outstandingMinor: tmOutstanding,
        collectionRatePercentage: tmRate,
        pendingAccountsCount,
      },
    };
  }

  async getRevenueByService(year: number): Promise<ServiceRevenueBreakdown[]> {
    const agg = await MonthlyDueModel.aggregate<ServiceAgg>([
      { $match: { year } },
      { $unwind: '$planSnapshot' },
      {
        $group: {
          _id: '$planSnapshot.serviceType',
          billedMinor: { $sum: '$planSnapshot.amountMinor' },
        },
      },
    ]);

    const serviceTypes = [ServiceType.INTERNET, ServiceType.CABLE_TV];
    const results: ServiceRevenueBreakdown[] = [];

    for (const st of serviceTypes) {
      const match = agg.find((a) => a._id === st);
      const activeCount = await ClientModel.countDocuments({
        status: ClientStatus.ACTIVE,
        $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
        'subscriptions.serviceType': st,
        'subscriptions.isActive': true,
      });

      results.push({
        serviceType: st,
        activeSubscriptionsCount: activeCount,
        billedMinor: match?.billedMinor || 0,
        collectedMinor: match?.billedMinor || 0, // Dues level snapshot estimate
      });
    }

    return results;
  }

  async getRevenueByArea(_year: number, _month?: number): Promise<AreaRevenueBreakdown[]> {
    return [];
  }

  async getRevenueByAgent(year: number, month?: number): Promise<AgentRevenueBreakdown[]> {
    const match: Record<string, unknown> = {
      status: PaymentStatus.POSTED,
    };

    if (month) {
      match['targetMonth.year'] = year;
      match['targetMonth.month'] = month;
    } else {
      match['targetMonth.year'] = year;
    }

    const [agents, agg] = await Promise.all([
      UserModel.find({ role: UserRole.COLLECTION_AGENT, status: UserStatus.ACTIVE }).lean(),
      PaymentModel.aggregate<AgentAgg>([
        { $match: match },
        {
          $group: {
            _id: '$agentId',
            collectedMinor: { $sum: '$amountReceivedMinor' },
            receiptsCount: { $sum: 1 },
          },
        },
      ]),
    ]);

    const aggMap = new Map<string, AgentAgg>(
      agg.map((a) => [a._id ? a._id.toString() : 'unknown', a])
    );

    const results: AgentRevenueBreakdown[] = [];
    for (const agent of agents) {
      const data = aggMap.get(agent._id.toString());
      const assignedCount = await ClientModel.countDocuments({
        assignedAgentId: agent._id,
        status: ClientStatus.ACTIVE,
        $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
      });

      results.push({
        agentId: agent._id.toString(),
        agentName: agent.name,
        assignedClientsCount: assignedCount,
        collectedMinor: data?.collectedMinor || 0,
        receiptsCount: data?.receiptsCount || 0,
      });
    }

    return results;
  }

  async getMonthlyTrend(year: number): Promise<MonthTrendItem[]> {
    const agg = await MonthlyDueModel.aggregate<MonthTrendAgg>([
      { $match: { year } },
      {
        $group: {
          _id: '$month',
          billedMinor: { $sum: '$billedAmountMinor' },
          collectedMinor: { $sum: '$paidAmountMinor' },
        },
      },
    ]);

    const aggMap = new Map<number, MonthTrendAgg>(agg.map((a) => [a._id, a]));

    const trend: MonthTrendItem[] = [];
    for (let m = 1; m <= 12; m++) {
      const data = aggMap.get(m);
      trend.push({
        month: m,
        monthName: MONTH_NAMES[m - 1] || `Month ${m}`,
        billedMinor: data?.billedMinor || 0,
        collectedMinor: data?.collectedMinor || 0,
      });
    }

    return trend;
  }
}

export const revenueService = new RevenueService();
