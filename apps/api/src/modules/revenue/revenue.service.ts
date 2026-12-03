import { Types } from 'mongoose';
import { MonthlyDueModel } from '../dues/due.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import { ClientModel } from '../clients/client.model.js';
import { UserModel } from '../users/user.model.js';
import { ProviderModel } from '../providers/provider.model.js';
import { LedgerEntryModel } from '../ledger/ledger.model.js';
import { WalletTransactionModel } from '../wallet/wallet.model.js';
import { getSettings } from '../settings/setting.model.js';
import { duesService } from '../dues/dues.service.js';
import { getDatePartsInTimezone } from '../clients/suspension.utils.js';
import {
  ClientStatus,
  LedgerEntryType,
  MonthlyDueStatus,
  PaymentMethod,
  PaymentStatus,
  ServiceType,
  UserRole,
  UserStatus,
  add,
} from '@cabledesk/shared';
import type {
  RevenueSummary,
  MonthSummary,
  ServiceRevenueBreakdown,
  AreaRevenueBreakdown,
  AgentRevenueBreakdown,
  MonthTrendItem,
  ReportPeriodType,
  FinancialIntelligenceReport,
  PeriodSnapshotMetrics,
  PaymentMethodComparison,
  YearlyMonthCrossMatch,
  ProviderRevenueBreakdown,
  AgentPerformanceBreakdown,
  EnhancedServiceBreakdown,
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

  /**
   * Builds a comprehensive financial, P&L, client portfolio, agent, provider,
   * and period-over-period cross-matched report for Daily, Monthly, or Yearly audits.
   */
  async getFinancialIntelligence(params: {
    periodType?: ReportPeriodType;
    year?: number;
    month?: number;
    date?: string;
  }): Promise<FinancialIntelligenceReport> {
    const settings = await getSettings();
    const tz = settings.timezone || 'Asia/Kolkata';
    const nowParts = getDatePartsInTimezone(new Date(), tz);

    const periodType: ReportPeriodType = params.periodType || 'YEARLY';
    const selectedYear = params.year || nowParts.year;
    const selectedMonth = params.month || nowParts.month;
    const selectedDate =
      params.date ||
      `${nowParts.year}-${String(nowParts.month).padStart(2, '0')}-${String(nowParts.day).padStart(2, '0')}`;

    const pad2 = (n: number) => String(n).padStart(2, '0');
    const lastDayOfMonth = (y: number, m: number) => new Date(y, m, 0).getDate();
    const calcPctDelta = (curr: number, prev: number): number | null => {
      if (prev === 0) return curr === 0 ? 0 : null;
      return Math.round(((curr - prev) / prev) * 1000) / 10;
    };

    interface ResolvedWindow {
      label: string;
      start: Date;
      end: Date;
      dueMatch: Record<string, unknown> | null;
    }

    let currWin: ResolvedWindow;
    let prevWin: ResolvedWindow;

    if (periodType === 'DAILY') {
      const [dy, dm, dd] = selectedDate.split('-').map((n) => parseInt(n, 10));
      const baseY = dy || nowParts.year;
      const baseM = dm || nowParts.month;
      const baseD = dd || nowParts.day;
      const currStr = `${baseY}-${pad2(baseM)}-${pad2(baseD)}`;
      const prevLocal = new Date(baseY, baseM - 1, baseD - 1);
      const prevStr = `${prevLocal.getFullYear()}-${pad2(prevLocal.getMonth() + 1)}-${pad2(prevLocal.getDate())}`;

      currWin = {
        label: `Daily (${currStr})`,
        start: new Date(`${currStr}T00:00:00.000+05:30`),
        end: new Date(`${currStr}T23:59:59.999+05:30`),
        dueMatch: null,
      };
      prevWin = {
        label: `Previous Day (${prevStr})`,
        start: new Date(`${prevStr}T00:00:00.000+05:30`),
        end: new Date(`${prevStr}T23:59:59.999+05:30`),
        dueMatch: null,
      };
    } else if (periodType === 'MONTHLY') {
      const currEndDay = lastDayOfMonth(selectedYear, selectedMonth);
      const prevYear = selectedMonth === 1 ? selectedYear - 1 : selectedYear;
      const prevMonth = selectedMonth === 1 ? 12 : selectedMonth - 1;
      const prevEndDay = lastDayOfMonth(prevYear, prevMonth);

      const currMonthName = MONTH_NAMES[selectedMonth - 1] || `Month ${selectedMonth}`;
      const prevMonthName = MONTH_NAMES[prevMonth - 1] || `Month ${prevMonth}`;

      currWin = {
        label: `${currMonthName.slice(0, 3)} ${selectedYear}`,
        start: new Date(`${selectedYear}-${pad2(selectedMonth)}-01T00:00:00.000+05:30`),
        end: new Date(`${selectedYear}-${pad2(selectedMonth)}-${pad2(currEndDay)}T23:59:59.999+05:30`),
        dueMatch: { year: selectedYear, month: selectedMonth },
      };
      prevWin = {
        label: `${prevMonthName.slice(0, 3)} ${prevYear}`,
        start: new Date(`${prevYear}-${pad2(prevMonth)}-01T00:00:00.000+05:30`),
        end: new Date(`${prevYear}-${pad2(prevMonth)}-${pad2(prevEndDay)}T23:59:59.999+05:30`),
        dueMatch: { year: prevYear, month: prevMonth },
      };
    } else {
      const prevYear = selectedYear - 1;
      currWin = {
        label: `FY ${selectedYear}`,
        start: new Date(`${selectedYear}-01-01T00:00:00.000+05:30`),
        end: new Date(`${selectedYear}-12-31T23:59:59.999+05:30`),
        dueMatch: { year: selectedYear },
      };
      prevWin = {
        label: `FY ${prevYear}`,
        start: new Date(`${prevYear}-01-01T00:00:00.000+05:30`),
        end: new Date(`${prevYear}-12-31T23:59:59.999+05:30`),
        dueMatch: { year: prevYear },
      };
    }

    const computeWindowSnapshot = async (win: ResolvedWindow): Promise<{
      snapshot: PeriodSnapshotMetrics;
      methodMap: Map<PaymentMethod, { amountMinor: number; count: number }>;
      adjustmentsStoppedMinor: number;
      payingClientIds: Set<string>;
    }> => {
      const [postedPayments, voidedPayments, dueAgg, ledgerChargeAgg, ledgerWaiverAgg, ledgerAdjustAgg, walletAgg] =
        await Promise.all([
          PaymentModel.find({
            status: PaymentStatus.POSTED,
            collectedAt: { $gte: win.start, $lte: win.end },
          })
            .select('amountReceivedMinor method clientId')
            .lean(),
          PaymentModel.aggregate<{ _id: null; totalMinor: number; count: number }>([
            {
              $match: {
                status: PaymentStatus.VOIDED,
                $or: [
                  { voidedAt: { $gte: win.start, $lte: win.end } },
                  { voidedAt: { $exists: false }, collectedAt: { $gte: win.start, $lte: win.end } },
                ],
              },
            },
            {
              $group: {
                _id: null,
                totalMinor: { $sum: '$amountReceivedMinor' },
                count: { $sum: 1 },
              },
            },
          ]),
          win.dueMatch
            ? MonthlyDueModel.aggregate<SummaryAgg>([
                { $match: win.dueMatch },
                {
                  $group: {
                    _id: null,
                    totalBilledMinor: { $sum: '$billedAmountMinor' },
                    totalPaidMinor: { $sum: '$paidAmountMinor' },
                    totalWaivedMinor: { $sum: '$waivedAmountMinor' },
                  },
                },
              ])
            : Promise.resolve([]),
          !win.dueMatch
            ? LedgerEntryModel.aggregate<{ _id: null; totalMinor: number }>([
                {
                  $match: {
                    entryType: LedgerEntryType.CHARGE,
                    occurredAt: { $gte: win.start, $lte: win.end },
                  },
                },
                { $group: { _id: null, totalMinor: { $sum: '$debitMinor' } } },
              ])
            : Promise.resolve([]),
          !win.dueMatch
            ? LedgerEntryModel.aggregate<{ _id: null; totalMinor: number }>([
                {
                  $match: {
                    entryType: LedgerEntryType.WAIVER,
                    occurredAt: { $gte: win.start, $lte: win.end },
                  },
                },
                { $group: { _id: null, totalMinor: { $sum: '$creditMinor' } } },
              ])
            : Promise.resolve([]),
          LedgerEntryModel.aggregate<{ _id: null; totalMinor: number }>([
            {
              $match: {
                entryType: LedgerEntryType.ADJUSTMENT,
                creditMinor: { $gt: 0 },
                occurredAt: { $gte: win.start, $lte: win.end },
              },
            },
            { $group: { _id: null, totalMinor: { $sum: '$creditMinor' } } },
          ]),
          WalletTransactionModel.aggregate<{ _id: 'IN' | 'OUT'; totalMinor: number }>([
            { $match: { createdAt: { $gte: win.start, $lte: win.end } } },
            { $group: { _id: '$direction', totalMinor: { $sum: '$amountMinor' } } },
          ]),
        ]);

      const methodMap = new Map<PaymentMethod, { amountMinor: number; count: number }>();
      for (const m of Object.values(PaymentMethod)) {
        methodMap.set(m, { amountMinor: 0, count: 0 });
      }
      const payingClientIds = new Set<string>();
      let collectedMinor = 0;

      for (const p of postedPayments) {
        collectedMinor = add(collectedMinor, p.amountReceivedMinor);
        payingClientIds.add(p.clientId.toString());
        const existing = methodMap.get(p.method) || { amountMinor: 0, count: 0 };
        methodMap.set(p.method, {
          amountMinor: add(existing.amountMinor, p.amountReceivedMinor),
          count: existing.count + 1,
        });
      }

      const dAgg = dueAgg[0];
      const billedMinor = win.dueMatch
        ? dAgg?.totalBilledMinor || 0
        : ledgerChargeAgg[0]?.totalMinor || 0;
      const duePaidMinor = win.dueMatch ? dAgg?.totalPaidMinor || 0 : collectedMinor;
      const waivedMinor = win.dueMatch
        ? dAgg?.totalWaivedMinor || 0
        : ledgerWaiverAgg[0]?.totalMinor || 0;
      const outstandingPendingMinor = Math.max(0, billedMinor - (duePaidMinor + waivedMinor));

      const voidedMinor = voidedPayments[0]?.totalMinor || 0;
      const voidedCount = voidedPayments[0]?.count || 0;
      const adjustmentsStoppedMinor = ledgerAdjustAgg[0]?.totalMinor || 0;

      let walletInflowMinor = 0;
      let walletAppliedMinor = 0;
      for (const w of walletAgg) {
        if (w._id === 'IN') walletInflowMinor = w.totalMinor;
        if (w._id === 'OUT') walletAppliedMinor = w.totalMinor;
      }

      const numerator = win.dueMatch ? duePaidMinor + waivedMinor : collectedMinor + waivedMinor;
      const collectionRatePercentage =
        billedMinor > 0
          ? Math.min(100, Math.round((numerator / billedMinor) * 10000) / 100)
          : collectedMinor > 0
          ? 100
          : 0;

      return {
        snapshot: {
          label: win.label,
          startDate: win.start.toISOString(),
          endDate: win.end.toISOString(),
          billedMinor,
          collectedMinor,
          duePaidMinor,
          waivedMinor,
          voidedMinor,
          voidedCount,
          outstandingPendingMinor,
          receiptsCount: postedPayments.length,
          walletInflowMinor,
          walletAppliedMinor,
          collectionRatePercentage,
        },
        methodMap,
        adjustmentsStoppedMinor,
        payingClientIds,
      };
    };

    const [
      currData,
      prevData,
      allClients,
      providers,
      agents,
      ageing,
      serviceDuesAgg,
      currTrendAgg,
      prevTrendAgg,
      currAgentAgg,
      prevAgentAgg,
    ] = await Promise.all([
      computeWindowSnapshot(currWin),
      computeWindowSnapshot(prevWin),
      ClientModel.find({
        $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
      })
        .select(
          'clientCode name status suspension collectionType assignedAgentId monthlyAmountMinor outstandingBalanceMinor walletBalanceMinor subscriptions macId'
        )
        .lean(),
      ProviderModel.find({
        $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
      })
        .select('name serviceType')
        .lean(),
      UserModel.find({
        role: UserRole.COLLECTION_AGENT,
        status: UserStatus.ACTIVE,
      })
        .select('name')
        .lean(),
      duesService.getAgeingReport(),
      MonthlyDueModel.aggregate<ServiceAgg>([
        { $match: currWin.dueMatch || { year: selectedYear } },
        { $unwind: '$planSnapshot' },
        {
          $group: {
            _id: '$planSnapshot.serviceType',
            billedMinor: { $sum: '$planSnapshot.amountMinor' },
          },
        },
      ]),
      MonthlyDueModel.aggregate<{
        _id: number;
        billedMinor: number;
        collectedMinor: number;
        waivedMinor: number;
      }>([
        { $match: { year: selectedYear } },
        {
          $group: {
            _id: '$month',
            billedMinor: { $sum: '$billedAmountMinor' },
            collectedMinor: { $sum: '$paidAmountMinor' },
            waivedMinor: { $sum: '$waivedAmountMinor' },
          },
        },
      ]),
      MonthlyDueModel.aggregate<{
        _id: number;
        billedMinor: number;
        collectedMinor: number;
      }>([
        { $match: { year: selectedYear - 1 } },
        {
          $group: {
            _id: '$month',
            billedMinor: { $sum: '$billedAmountMinor' },
            collectedMinor: { $sum: '$paidAmountMinor' },
          },
        },
      ]),
      PaymentModel.aggregate<{
        _id: { agentId: Types.ObjectId | null; method: PaymentMethod };
        collectedMinor: number;
        receiptsCount: number;
      }>([
        {
          $match: {
            status: PaymentStatus.POSTED,
            collectedAt: { $gte: currWin.start, $lte: currWin.end },
          },
        },
        {
          $group: {
            _id: { agentId: '$agentId', method: '$method' },
            collectedMinor: { $sum: '$amountReceivedMinor' },
            receiptsCount: { $sum: 1 },
          },
        },
      ]),
      PaymentModel.aggregate<{ _id: Types.ObjectId | null; collectedMinor: number }>([
        {
          $match: {
            status: PaymentStatus.POSTED,
            collectedAt: { $gte: prevWin.start, $lte: prevWin.end },
          },
        },
        {
          $group: {
            _id: '$agentId',
            collectedMinor: { $sum: '$amountReceivedMinor' },
          },
        },
      ]),
    ]);

    // ─── Client Portfolio Audit & Service/Provider Aggregations ───
    let activeClients = 0;
    let suspendedTempClients = 0;
    let suspendedScheduledAutoCount = 0;
    let suspendedManualCount = 0;
    let suspendedPermClients = 0;
    let onlineCollectionClients = 0;
    let agentCollectionClients = 0;
    let settledClientsCount = 0;
    let pendingClientsCount = 0;
    let walletClientsCount = 0;
    let activeMonthlyRecurringMinor = 0;
    let pausedMonthlyRecurringMinor = 0;
    let totalPortfolioOutstandingMinor = 0;
    let totalPortfolioWalletMinor = 0;

    const suspendedRoster: FinancialIntelligenceReport['clientPortfolio']['suspendedRoster'] = [];

    const serviceStats = new Map<
      ServiceType,
      { active: number; suspended: number; mrrMinor: number }
    >([
      [ServiceType.CABLE_TV, { active: 0, suspended: 0, mrrMinor: 0 }],
      [ServiceType.INTERNET, { active: 0, suspended: 0, mrrMinor: 0 }],
      [ServiceType.BOTH_BUNDLE, { active: 0, suspended: 0, mrrMinor: 0 }],
    ]);

    const providerStats = new Map<
      string,
      { active: number; suspended: number; monthlyValueMinor: number }
    >();
    const agentPortfolioMap = new Map<
      string,
      { active: number; suspended: number; pendingMinor: number }
    >();

    for (const c of allClients) {
      const status = c.status || ClientStatus.ACTIVE;
      const isSuspended =
        status === ClientStatus.SUSPENDED_TEMPORARY ||
        status === ClientStatus.SUSPENDED_PERMANENT;

      if (status === ClientStatus.ACTIVE) {
        activeClients++;
        activeMonthlyRecurringMinor = add(activeMonthlyRecurringMinor, c.monthlyAmountMinor || 0);
      } else if (status === ClientStatus.SUSPENDED_TEMPORARY) {
        suspendedTempClients++;
        pausedMonthlyRecurringMinor = add(pausedMonthlyRecurringMinor, c.monthlyAmountMinor || 0);
        if (c.suspension?.until) suspendedScheduledAutoCount++;
        else suspendedManualCount++;
      } else if (status === ClientStatus.SUSPENDED_PERMANENT) {
        suspendedPermClients++;
        pausedMonthlyRecurringMinor = add(pausedMonthlyRecurringMinor, c.monthlyAmountMinor || 0);
      }

      if (isSuspended) {
        suspendedRoster.push({
          clientId: c._id.toString(),
          clientCode: c.clientCode,
          name: c.name,
          status,
          monthlyAmountMinor: c.monthlyAmountMinor || 0,
          outstandingBalanceMinor: c.outstandingBalanceMinor || 0,
          suspendedFrom: c.suspension?.from
            ? new Date(c.suspension.from).toISOString()
            : undefined,
          scheduledUntil: c.suspension?.until
            ? new Date(c.suspension.until).toISOString()
            : undefined,
          reason: c.suspension?.reason,
        });
      }

      if ((c.collectionType || 'AGENT') === 'ONLINE') onlineCollectionClients++;
      else agentCollectionClients++;

      if ((c.outstandingBalanceMinor || 0) > 0) pendingClientsCount++;
      else settledClientsCount++;

      if ((c.walletBalanceMinor || 0) > 0) walletClientsCount++;

      totalPortfolioOutstandingMinor = add(
        totalPortfolioOutstandingMinor,
        c.outstandingBalanceMinor || 0
      );
      totalPortfolioWalletMinor = add(totalPortfolioWalletMinor, c.walletBalanceMinor || 0);

      // Service classification
      const hasCable =
        c.subscriptions?.some((s) => s.serviceType === ServiceType.CABLE_TV) ||
        Boolean(c.macId);
      const hasInternet = c.subscriptions?.some((s) => s.serviceType === ServiceType.INTERNET);
      const isBoth =
        (hasCable && hasInternet) ||
        c.subscriptions?.some((s) => s.serviceType === ServiceType.BOTH_BUNDLE);
      const primarySvc = isBoth
        ? ServiceType.BOTH_BUNDLE
        : hasCable
        ? ServiceType.CABLE_TV
        : ServiceType.INTERNET;
      const svcBucket = serviceStats.get(primarySvc);
      if (svcBucket) {
        if (isSuspended) svcBucket.suspended++;
        else {
          svcBucket.active++;
          svcBucket.mrrMinor = add(svcBucket.mrrMinor, c.monthlyAmountMinor || 0);
        }
      }

      // Provider attribution
      for (const sub of c.subscriptions || []) {
        if (!sub.isActive || !sub.providerId) continue;
        const pId = sub.providerId.toString();
        const pBucket = providerStats.get(pId) || {
          active: 0,
          suspended: 0,
          monthlyValueMinor: 0,
        };
        if (isSuspended) pBucket.suspended++;
        else {
          pBucket.active++;
          pBucket.monthlyValueMinor = add(
            pBucket.monthlyValueMinor,
            sub.planAmountSnapshotMinor || 0
          );
        }
        providerStats.set(pId, pBucket);
      }

      // Agent assignment portfolio
      if (c.assignedAgentId) {
        const aId = c.assignedAgentId.toString();
        const aBucket = agentPortfolioMap.get(aId) || {
          active: 0,
          suspended: 0,
          pendingMinor: 0,
        };
        if (isSuspended) aBucket.suspended++;
        else aBucket.active++;
        aBucket.pendingMinor = add(aBucket.pendingMinor, c.outstandingBalanceMinor || 0);
        agentPortfolioMap.set(aId, aBucket);
      }
    }

    const curr = currData.snapshot;
    const prev = prevData.snapshot;

    const deltas = {
      billedDeltaMinor: curr.billedMinor - prev.billedMinor,
      billedDeltaPercent: calcPctDelta(curr.billedMinor, prev.billedMinor),
      collectedDeltaMinor: curr.collectedMinor - prev.collectedMinor,
      collectedDeltaPercent: calcPctDelta(curr.collectedMinor, prev.collectedMinor),
      waivedDeltaMinor: curr.waivedMinor - prev.waivedMinor,
      voidedDeltaMinor: curr.voidedMinor - prev.voidedMinor,
      receiptsDeltaCount: curr.receiptsCount - prev.receiptsCount,
      rateDeltaPoints:
        Math.round((curr.collectionRatePercentage - prev.collectionRatePercentage) * 100) / 100,
      walletInflowDeltaMinor: curr.walletInflowMinor - prev.walletInflowMinor,
    };

    const suspendedAccountsCount = suspendedTempClients + suspendedPermClients;
    const profitLoss = {
      potentialBilledMinor: add(curr.billedMinor, pausedMonthlyRecurringMinor),
      grossBilledMinor: curr.billedMinor,
      realizedCollectionsMinor: curr.collectedMinor,
      voidedReversalsMinor: curr.voidedMinor,
      voidedReceiptsCount: curr.voidedCount,
      netCashRealizedMinor: Math.max(0, curr.collectedMinor - curr.voidedMinor),
      waiversGrantedMinor: curr.waivedMinor,
      suspensionPausedMonthlyMinor: pausedMonthlyRecurringMinor,
      suspendedAccountsCount,
      billingStoppedAdjustmentsMinor: currData.adjustmentsStoppedMinor,
      walletAdvanceFloatMinor: totalPortfolioWalletMinor,
      pendingReceivablesMinor: totalPortfolioOutstandingMinor,
      overdue61PlusExposureMinor: add(
        ageing.days_61_90.amountMinor,
        ageing.days_90_plus.amountMinor
      ),
      critical90PlusExposureMinor: ageing.days_90_plus.amountMinor,
      collectionSurplusVsPrevPeriodMinor: deltas.collectedDeltaMinor,
      collectionSurplusVsPrevPeriodPercent: deltas.collectedDeltaPercent,
    };

    const serviceLabels: Record<ServiceType, string> = {
      [ServiceType.CABLE_TV]: 'Cable TV',
      [ServiceType.INTERNET]: 'Broadband Internet',
      [ServiceType.BOTH_BUNDLE]: 'Combo Bundle (Cable + Net)',
    };

    const serviceBreakdown: EnhancedServiceBreakdown[] = [
      ServiceType.CABLE_TV,
      ServiceType.INTERNET,
      ServiceType.BOTH_BUNDLE,
    ].map((st) => {
      const sStat = serviceStats.get(st) || { active: 0, suspended: 0, mrrMinor: 0 };
      const sAgg = serviceDuesAgg.find((a) => a._id === st);
      const billed = sAgg?.billedMinor || 0;
      const estCollected =
        curr.billedMinor > 0
          ? Math.round((billed / curr.billedMinor) * curr.collectedMinor)
          : 0;
      return {
        serviceType: st,
        label: serviceLabels[st],
        activeClientsCount: sStat.active,
        suspendedClientsCount: sStat.suspended,
        monthlyPotentialMinor: sStat.mrrMinor,
        billedMinor: billed,
        collectedEstimateMinor: estCollected,
      };
    });

    const providerBreakdown: ProviderRevenueBreakdown[] = providers.map((prov) => {
      const pStat = providerStats.get(prov._id.toString()) || {
        active: 0,
        suspended: 0,
        monthlyValueMinor: 0,
      };
      return {
        providerId: prov._id.toString(),
        providerName: prov.name,
        serviceType: prov.serviceType,
        activeClientsCount: pStat.active,
        suspendedClientsCount: pStat.suspended,
        monthlyValueMinor: pStat.monthlyValueMinor,
      };
    });

    const prevAgentMap = new Map<string, number>();
    for (const entry of prevAgentAgg) {
      if (entry._id) prevAgentMap.set(entry._id.toString(), entry.collectedMinor);
    }

    const agentBreakdown: AgentPerformanceBreakdown[] = agents.map((agent) => {
      const aId = agent._id.toString();
      const port = agentPortfolioMap.get(aId) || { active: 0, suspended: 0, pendingMinor: 0 };
      let collectedMinor = 0;
      let cashCollectedMinor = 0;
      let digitalCollectedMinor = 0;
      let receiptsCount = 0;

      for (const row of currAgentAgg) {
        if (row._id.agentId?.toString() === aId) {
          collectedMinor = add(collectedMinor, row.collectedMinor);
          receiptsCount += row.receiptsCount;
          if (row._id.method === PaymentMethod.CASH) {
            cashCollectedMinor = add(cashCollectedMinor, row.collectedMinor);
          } else {
            digitalCollectedMinor = add(digitalCollectedMinor, row.collectedMinor);
          }
        }
      }

      return {
        agentId: aId,
        agentName: agent.name,
        assignedActiveCount: port.active,
        assignedSuspendedCount: port.suspended,
        assignedPendingMinor: port.pendingMinor,
        collectedMinor,
        cashCollectedMinor,
        digitalCollectedMinor,
        receiptsCount,
        prevCollectedMinor: prevAgentMap.get(aId) || 0,
      };
    });

    const paymentMethods: PaymentMethodComparison[] = [
      PaymentMethod.CASH,
      PaymentMethod.UPI,
      PaymentMethod.BANK,
      PaymentMethod.CARD,
      PaymentMethod.OTHER,
    ].map((method) => {
      const cM = currData.methodMap.get(method) || { amountMinor: 0, count: 0 };
      const pM = prevData.methodMap.get(method) || { amountMinor: 0, count: 0 };
      return {
        method,
        currentMinor: cM.amountMinor,
        currentCount: cM.count,
        previousMinor: pM.amountMinor,
        previousCount: pM.count,
        deltaMinor: cM.amountMinor - pM.amountMinor,
      };
    });

    const currTrendMap = new Map(currTrendAgg.map((t) => [t._id, t]));
    const prevTrendMap = new Map(prevTrendAgg.map((t) => [t._id, t]));
    const monthlyCrossMatch: YearlyMonthCrossMatch[] = [];

    for (let m = 1; m <= 12; m++) {
      const cRow = currTrendMap.get(m);
      const pRow = prevTrendMap.get(m);
      const billed = cRow?.billedMinor || 0;
      const collected = cRow?.collectedMinor || 0;
      const waived = cRow?.waivedMinor || 0;
      const pending = Math.max(0, billed - (collected + waived));
      const recoveryPercent =
        billed > 0 ? Math.min(100, Math.round(((collected + waived) / billed) * 1000) / 10) : 0;
      const prevYearBilledMinor = pRow?.billedMinor || 0;
      const prevYearCollectedMinor = pRow?.collectedMinor || 0;

      monthlyCrossMatch.push({
        month: m,
        monthName: MONTH_NAMES[m - 1] || `Month ${m}`,
        billedMinor: billed,
        collectedMinor: collected,
        waivedMinor: waived,
        pendingMinor: pending,
        recoveryPercent,
        prevYearBilledMinor,
        prevYearCollectedMinor,
        yoyCollectedDeltaMinor: collected - prevYearCollectedMinor,
        yoyCollectedDeltaPercent: calcPctDelta(collected, prevYearCollectedMinor),
      });
    }

    return {
      periodType,
      timezone: tz,
      selectedYear,
      selectedMonth,
      selectedDate,
      currentPeriod: curr,
      previousPeriod: prev,
      deltas,
      profitLoss,
      clientPortfolio: {
        totalClients: allClients.length,
        activeClients,
        suspendedTempClients,
        suspendedScheduledAutoCount,
        suspendedManualCount,
        suspendedPermClients,
        onlineCollectionClients,
        agentCollectionClients,
        settledClientsCount,
        pendingClientsCount,
        walletClientsCount,
        payingClientsInPeriodCount: currData.payingClientIds.size,
        activeMonthlyRecurringMinor,
        pausedMonthlyRecurringMinor,
        totalPortfolioOutstandingMinor,
        totalPortfolioWalletMinor,
        suspendedRoster,
      },
      serviceBreakdown,
      providerBreakdown,
      agentBreakdown,
      paymentMethods,
      monthlyCrossMatch,
    };
  }
}

export const revenueService = new RevenueService();
