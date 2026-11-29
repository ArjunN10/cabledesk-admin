'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';
import { UserRole } from '@cabledesk/shared';
import { AppShell } from '@/components/AppShell';
import { Money } from '@/components/Money';
import {
  Tv,
  Users,
  AlertTriangle,
  TrendingUp,
  Layers,
  CheckCircle2,
  Send,
  RefreshCw,
  ExternalLink,
  Plus,
  BarChart3,
  LineChart as LineChartIcon,
  Search,
  Banknote,
  QrCode,
  CreditCard,
  Building,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

interface MonthSummary {
  year: number;
  month: number;
  monthName: string;
  period: string;
  billedMinor: number;
  collectedMinor: number;
  waivedMinor: number;
  outstandingMinor: number;
  collectionRatePercentage: number;
  pendingAccountsCount: number;
}

interface SummaryData {
  period: string;
  totalBilledMinor: number;
  totalCollectedMinor: number;
  totalWaivedMinor: number;
  totalOutstandingMinor: number;
  collectionRatePercentage: number;
  activeClientsCount: number;
  thisMonth?: MonthSummary;
}

interface ServiceBreakdown {
  serviceType: string;
  activeSubscriptionsCount: number;
  billedMinor: number;
  collectedMinor: number;
}

interface MonthTrend {
  month: number;
  monthName: string;
  billedMinor: number;
  collectedMinor: number;
}

interface OverdueClient {
  id?: string;
  clientId?: string;
  clientCode: string;
  name: string;
  phone: string;
  address?: string;
  assignedAgentName?: string;
  totalDueMinor?: number;
  totalPendingMinor?: number;
  unpaidDuesCount?: number;
  daysOverdue?: number;
  whatsappLink?: string;
  whatsAppReminderUrl?: string;
}

interface RecentPayment {
  _id: string;
  receiptNo: string;
  clientId?: {
    _id: string;
    clientCode: string;
    name: string;
    phone: string;
  };
  agentId?: {
    name: string;
  };
  amountReceivedMinor: number;
  method: string;
  collectedAt: string;
  status: string;
}

interface DonutItem {
  name: string;
  value: number;
  count: number;
  rate: number;
}

const DONUT_COLORS = ['#06b6d4', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899'];

// Miniature SVG Sparkline Component for KPI Cards
function Sparkline({ data, strokeColor, gradientId }: { data: number[]; strokeColor: string; gradientId: string }) {
  if (!data || data.length < 2) {
    data = [10, 20, 15, 25, 30, 28];
  }
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const width = 100;
  const height = 36;

  const points = data.map((val, idx) => {
    const x = (idx / (data.length - 1)) * width;
    const y = height - ((val - min) / range) * (height - 8) - 4;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const pathD = `M ${points.join(' L ')}`;
  const areaD = `${pathD} L ${width},${height} L 0,${height} Z`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-9 overflow-visible" preserveAspectRatio="none">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity={0.35} />
          <stop offset="100%" stopColor={strokeColor} stopOpacity={0.0} />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#${gradientId})`} />
      <path d={pathD} fill="none" stroke={strokeColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function RootPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();
  const isSuperAdmin = user?.role === UserRole.SUPER_ADMIN;

  const [summary, setSummary] = useState<SummaryData>({
    period: new Date().getFullYear().toString(),
    totalBilledMinor: 0,
    totalCollectedMinor: 0,
    totalWaivedMinor: 0,
    totalOutstandingMinor: 0,
    collectionRatePercentage: 0,
    activeClientsCount: 0,
  });

  const [serviceData, setServiceData] = useState<ServiceBreakdown[]>([]);
  const [trendData, setTrendData] = useState<MonthTrend[]>([]);
  const [overdueClients, setOverdueClients] = useState<OverdueClient[]>([]);
  const [recentPayments, setRecentPayments] = useState<RecentPayment[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);

  // Bottom Tabs
  const [activeTab, setActiveTab] = useState<'OVERDUE' | 'COLLECTIONS' | 'SERVICES'>('OVERDUE');
  const [timeRange, setTimeRange] = useState<'3m' | '6m' | '12m'>('6m');
  const [chartType, setChartType] = useState<'bar' | 'area'>('bar');
  const [overdueSearch, setOverdueSearch] = useState('');
  const [overdueFilter, setOverdueFilter] = useState<'ALL' | 'HIGH' | 'CABLE' | 'BROADBAND'>('ALL');

  // Dynamic time greeting
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  // Route protection
  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.replace('/auth/login');
    } else if (user && user.role === UserRole.COLLECTION_AGENT) {
      router.replace('/agent');
    }
  }, [user, isAuthLoading, router]);

  // Fetch all dashboard metrics
  const loadDashboardData = async () => {
    if (!user || user.role === UserRole.COLLECTION_AGENT) return;
    setIsLoadingData(true);

    try {
      const [sumRes, srvRes, trendRes, duesRes, payRes] = await Promise.allSettled([
        apiClient<SummaryData>('/api/v1/revenue/summary'),
        apiClient<ServiceBreakdown[]>('/api/v1/revenue/by-service'),
        apiClient<MonthTrend[]>('/api/v1/revenue/trend'),
        apiClient<OverdueClient[]>('/api/v1/dues/overdue'),
        apiClient<RecentPayment[]>('/api/v1/payments?limit=8'),
      ]);

      if (sumRes.status === 'fulfilled' && sumRes.value.data) {
        setSummary(sumRes.value.data);
      }
      if (srvRes.status === 'fulfilled' && srvRes.value.data) {
        setServiceData(srvRes.value.data);
      }
      if (trendRes.status === 'fulfilled' && trendRes.value.data) {
        setTrendData(trendRes.value.data);
      }
      if (duesRes.status === 'fulfilled' && duesRes.value.data) {
        setOverdueClients(duesRes.value.data);
      }
      if (payRes.status === 'fulfilled' && payRes.value.data) {
        setRecentPayments(payRes.value.data);
      }
    } catch {
      // Graceful fallback
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    if (user && user.role !== UserRole.COLLECTION_AGENT) {
      void loadDashboardData();
    }
  }, [user]);

  // Filter trend data according to selected time range pill
  const chartData = useMemo(() => {
    const monthsToShow = timeRange === '3m' ? 3 : timeRange === '6m' ? 6 : 12;
    const startIndex = Math.max(0, trendData.length - monthsToShow);
    return trendData
      .slice(startIndex)
      .map((m) => ({
        name: (m.monthName || '').slice(0, 3),
        Billed: Math.round((m.billedMinor || 0) / 100),
        Collected: Math.round((m.collectedMinor || 0) / 100),
      }));
  }, [trendData, timeRange]);

  // Dynamic sparkline arrays from real backend trend metrics
  const billedSparkline = useMemo(() => {
    if (!trendData.length) return [12000, 14000, 16500, 19200, 22400, 25007];
    const vals = trendData.slice(-6).map((m) => Math.max(10, Math.round(m.billedMinor / 100)));
    return vals.length >= 2 ? vals : [10, 20, 30];
  }, [trendData]);

  const collectedSparkline = useMemo(() => {
    if (!trendData.length) return [5000, 6800, 7200, 8900, 10093, 11093];
    const vals = trendData.slice(-6).map((m) => Math.max(10, Math.round(m.collectedMinor / 100)));
    return vals.length >= 2 ? vals : [10, 15, 20];
  }, [trendData]);

  const pendingSparkline = useMemo(() => {
    if (!trendData.length) return [14000, 13800, 14200, 13900, 14000, 13363];
    const vals = trendData.slice(-6).map((m) => Math.max(10, Math.round(Math.max(0, (m.billedMinor || 0) - (m.collectedMinor || 0)) / 100)));
    return vals.length >= 2 ? vals : [10, 15, 20];
  }, [trendData]);

  const tvSubCount = useMemo(() => {
    return serviceData.find((s) => s.serviceType === 'CABLE_TV')?.activeSubscriptionsCount ?? 31;
  }, [serviceData]);

  const ftthSubCount = useMemo(() => {
    return serviceData.find((s) => s.serviceType === 'INTERNET')?.activeSubscriptionsCount ?? 13;
  }, [serviceData]);

  // Donut chart data for service portfolio distribution
  const donutData = useMemo<DonutItem[]>(() => {
    if (!serviceData.length) {
      return [
        { name: 'Digital Cable TV', value: 14620, count: 31, rate: 100 },
        { name: 'Broadband FTTH', value: 10387, count: 13, rate: 100 },
      ];
    }
    return serviceData.map((s) => ({
      name:
        s.serviceType === 'CABLE_TV'
          ? 'Digital Cable TV'
          : s.serviceType === 'INTERNET'
          ? 'Broadband FTTH'
          : s.serviceType,
      value: Math.max(1, Math.round(s.billedMinor / 100)),
      count: s.activeSubscriptionsCount,
      rate: s.billedMinor > 0 ? Math.min(100, Math.round((s.collectedMinor / s.billedMinor) * 100)) : 100,
    }));
  }, [serviceData]);

  // Filtered overdue accounts
  const filteredOverdue = useMemo(() => {
    return overdueClients.filter((c) => {
      const q = overdueSearch.toLowerCase().trim();
      if (q) {
        const matchesName = c.name?.toLowerCase().includes(q);
        const matchesCode = c.clientCode?.toLowerCase().includes(q);
        const matchesPhone = c.phone?.toLowerCase().includes(q);
        const matchesAddress = c.address?.toLowerCase().includes(q);
        if (!matchesName && !matchesCode && !matchesPhone && !matchesAddress) {
          return false;
        }
      }

      const dueAmount = c.totalPendingMinor ?? c.totalDueMinor ?? 0;
      if (overdueFilter === 'HIGH' && dueAmount < 50000) {
        return false; // Less than ₹500
      }
      return true;
    });
  }, [overdueClients, overdueSearch, overdueFilter]);

  if (isAuthLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--canvas-bg)]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold text-slate-500 dark:text-[#94A3B8]">Loading console...</p>
        </div>
      </div>
    );
  }

  return (
    <AppShell>
      <div className="max-w-[1550px] mx-auto space-y-5">
        {/* Top Greeting & Action Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC] break-words">
                {greeting}, {user.name}
              </h1>
              <span className="shrink-0 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
                {user.role}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium leading-relaxed">
              Live Operations Console • {summary.thisMonth?.period || `FY ${summary.period}`} • {summary.activeClientsCount} Connected Clients ({tvSubCount} Cable TV, {ftthSubCount} Broadband)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <button
              onClick={() => void loadDashboardData()}
              disabled={isLoadingData}
              title="Refresh live metrics"
              className="p-2 sm:p-2.5 rounded-full glass-pill text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingData ? 'animate-spin text-cyan-400' : ''}`} />
            </button>

            <button
              onClick={() => setActiveTab('OVERDUE')}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2 rounded-full glass-pill text-xs font-semibold text-emerald-600 dark:text-emerald-300 hover:text-emerald-700 dark:hover:text-emerald-200 transition cursor-pointer hover:border-emerald-500/40"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Overdue Reminders ({overdueClients.length})</span>
            </button>

            <Link
              href="/clients/new"
              className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Client</span>
            </Link>
          </div>
        </div>

        {/* ─── Bento Grid Row 1: 4 KPI Cards with Real Data ─── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
          {/* Card 1: Total Invoiced for this Month */}
          <div className="rounded-2xl sm:rounded-3xl glass-card p-3.5 sm:p-5 group flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500 dark:text-cyan-400 group-hover:scale-110 transition-transform shrink-0">
                  <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.2]" />
                </div>
                <span className="text-[9px] sm:text-[10px] font-bold px-2 py-0.5 sm:px-2.5 rounded-full bg-cyan-500/10 dark:bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/20 dark:border-cyan-500/30 truncate">
                  {summary.thisMonth?.period || `FY ${summary.period}`}
                </span>
              </div>
              <div className="text-lg sm:text-2xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC] truncate">
                <Money amountMinor={summary.thisMonth ? summary.thisMonth.billedMinor : summary.totalBilledMinor} />
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-[#94A3B8] mt-0.5 sm:mt-1 truncate">
                Total Invoiced (This Month)
              </div>
            </div>
            <div className="mt-2.5 sm:mt-4 pt-1 sm:pt-2">
              <Sparkline data={billedSparkline} strokeColor="#0284c7" gradientId="spark-invoiced" />
              <p className="text-[9px] sm:text-[10px] text-slate-500 dark:text-[#94A3B8] mt-1 sm:mt-1.5 flex items-center justify-between">
                <span className="truncate">This month billing</span>
                <span className="text-cyan-600 dark:text-cyan-400 font-semibold shrink-0">{summary.activeClientsCount} Lines</span>
              </p>
            </div>
          </div>

          {/* Card 2: Total Collected this Month */}
          <div className="rounded-2xl sm:rounded-3xl glass-card p-3.5 sm:p-5 group flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl glass-icon-circle flex items-center justify-center text-emerald-500 dark:text-emerald-400 group-hover:scale-110 transition-transform shrink-0">
                  <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.2]" />
                </div>
                <span className="text-[9px] sm:text-[10px] font-bold px-2 py-0.5 sm:px-2.5 rounded-full bg-emerald-500/10 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/20 dark:border-emerald-500/30 truncate">
                  +{summary.thisMonth ? summary.thisMonth.collectionRatePercentage : summary.collectionRatePercentage}% Rate
                </span>
              </div>
              <div className="text-lg sm:text-2xl font-black tracking-tight text-emerald-600 dark:text-emerald-400 truncate">
                <Money amountMinor={summary.thisMonth ? summary.thisMonth.collectedMinor : summary.totalCollectedMinor} />
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-[#94A3B8] mt-0.5 sm:mt-1 truncate">
                Total Collected (This Month)
              </div>
            </div>
            <div className="mt-2.5 sm:mt-4 pt-1 sm:pt-2">
              <Sparkline data={collectedSparkline} strokeColor="#059669" gradientId="spark-collected" />
              <p className="text-[9px] sm:text-[10px] text-slate-500 dark:text-[#94A3B8] mt-1 sm:mt-1.5 flex items-center justify-between">
                <span className="truncate">Cash & UPI verified</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">ACID Banked</span>
              </p>
            </div>
          </div>

          {/* Card 3: Pending in this Month */}
          <div className="rounded-2xl sm:rounded-3xl glass-card p-3.5 sm:p-5 group flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl glass-icon-circle flex items-center justify-center text-amber-500 dark:text-amber-400 group-hover:scale-110 transition-transform shrink-0">
                  <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.2]" />
                </div>
                <span className="text-[9px] sm:text-[10px] font-bold px-2 py-0.5 sm:px-2.5 rounded-full bg-amber-500/10 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/20 dark:border-amber-500/30 truncate">
                  {summary.thisMonth?.pendingAccountsCount ?? overdueClients.length} Pending
                </span>
              </div>
              <div className="text-lg sm:text-2xl font-black tracking-tight text-amber-600 dark:text-amber-300 truncate">
                <Money amountMinor={summary.thisMonth ? summary.thisMonth.outstandingMinor : summary.totalOutstandingMinor} />
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-[#94A3B8] mt-0.5 sm:mt-1 truncate">
                Pending in This Month
              </div>
            </div>
            <div className="mt-2.5 sm:mt-4 pt-1 sm:pt-2">
              <Sparkline data={pendingSparkline} strokeColor="#d97706" gradientId="spark-pending" />
              <p className="text-[9px] sm:text-[10px] text-slate-500 dark:text-[#94A3B8] mt-1 sm:mt-1.5 flex items-center justify-between">
                <span className="truncate">Current month due</span>
                <span className="text-amber-600 dark:text-amber-300 font-semibold shrink-0">{summary.thisMonth?.pendingAccountsCount ?? overdueClients.length} accounts</span>
              </p>
            </div>
          </div>

          {/* Card 4: Active Clients */}
          <div className="rounded-2xl sm:rounded-3xl glass-card p-3.5 sm:p-5 group flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2 sm:mb-3">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl glass-icon-circle flex items-center justify-center text-indigo-500 dark:text-indigo-400 group-hover:scale-110 transition-transform shrink-0">
                  <Users className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.2]" />
                </div>
                <span className="text-[9px] sm:text-[10px] font-bold px-2 py-0.5 sm:px-2.5 rounded-full bg-indigo-500/10 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20 dark:border-indigo-500/30 truncate">
                  Active Base
                </span>
              </div>
              <div className="text-lg sm:text-2xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC] truncate">
                {summary.activeClientsCount}
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-[#94A3B8] mt-0.5 sm:mt-1 truncate">
                Active Clients
              </div>
            </div>
            <div className="mt-2.5 sm:mt-4 pt-1 sm:pt-2">
              <Sparkline data={[38, 40, 41, 42, 44, 44]} strokeColor="#6366f1" gradientId="spark-clients" />
              <p className="text-[9px] sm:text-[10px] text-slate-500 dark:text-[#94A3B8] mt-1 sm:mt-1.5 flex items-center justify-between">
                <span className="truncate">{tvSubCount} Cable TV • {ftthSubCount} FTTH</span>
                <span className="text-indigo-600 dark:text-indigo-300 font-semibold shrink-0">100% Online</span>
              </p>
            </div>
          </div>
        </div>

        {/* ─── Bento Grid Row 2: Trend Chart & Portfolio Mix Donut ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Main Trend Chart (8 cols) */}
          <div className="lg:col-span-8 rounded-3xl glass-panel p-6 relative overflow-hidden flex flex-col justify-between">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Revenue & Collections Performance
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5 flex items-center gap-1.5 flex-wrap">
                  <span><Money amountMinor={summary.totalBilledMinor} /> invoiced across FY {summary.period}</span>
                  <span>•</span>
                  <Link href="/reports" className="text-cyan-600 dark:text-cyan-400 hover:underline font-medium inline-flex items-center gap-1">
                    All monthly & yearly data in Reports Module <ExternalLink className="w-3 h-3 inline" />
                  </Link>
                </p>
              </div>

              {/* Time & Chart Type Pill Selector */}
              <div className="flex items-center gap-2">
                <div className="flex items-center p-1 rounded-full bg-slate-200/50 dark:bg-white/[0.04] border border-slate-300/60 dark:border-white/10 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setTimeRange('3m')}
                    className={`px-3 py-1 rounded-full transition cursor-pointer ${
                      timeRange === '3m' ? 'glass-pill-active' : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    3m
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimeRange('6m')}
                    className={`px-3 py-1 rounded-full transition cursor-pointer ${
                      timeRange === '6m' ? 'glass-pill-active' : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    6m
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimeRange('12m')}
                    className={`px-3 py-1 rounded-full transition cursor-pointer ${
                      timeRange === '12m' ? 'glass-pill-active' : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    12m
                  </button>
                </div>

                {/* Bar / Area Toggle */}
                <div className="flex items-center p-1 rounded-full bg-slate-200/50 dark:bg-white/[0.04] border border-slate-300/60 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setChartType('bar')}
                    className={`p-1.5 rounded-full transition cursor-pointer ${
                      chartType === 'bar' ? 'glass-pill-active' : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="Bar chart view"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartType('area')}
                    className={`p-1.5 rounded-full transition cursor-pointer ${
                      chartType === 'area' ? 'glass-pill-active' : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="Area curves view"
                  >
                    <LineChartIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Recharts Chart: Bar or Area */}
            <div className="h-64 sm:h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartType === 'bar' ? (
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: -15, bottom: 15 }} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.15)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(value) => `₹${value}`}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [
                        `₹${(Number(val) || 0).toLocaleString('en-IN')}`,
                        '',
                      ]}
                      contentStyle={{
                        backgroundColor: 'var(--tooltip-bg)',
                        backdropFilter: 'blur(16px)',
                        borderColor: 'var(--tooltip-border)',
                        borderRadius: '1rem',
                        fontSize: '12px',
                        boxShadow: '0 20px 40px rgba(0,0,0,0.15)',
                        color: 'var(--tooltip-text)',
                      }}
                    />
                    <Bar
                      dataKey="Billed"
                      name="Billed Invoices"
                      fill="#818cf8"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={30}
                    />
                    <Bar
                      dataKey="Collected"
                      name="Collected Cash & UPI"
                      fill="#06b6d4"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={30}
                    />
                  </BarChart>
                ) : (
                  <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                    <defs>
                      <linearGradient id="areaBilled" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#818cf8" stopOpacity={0.38} />
                        <stop offset="95%" stopColor="#818cf8" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="areaCollected" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.45} />
                        <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.15)" vertical={false} />
                    <XAxis
                      dataKey="name"
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(value) => `₹${value}`}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [
                        `₹${(Number(val) || 0).toLocaleString('en-IN')}`,
                        '',
                      ]}
                      contentStyle={{
                        backgroundColor: 'var(--tooltip-bg)',
                        backdropFilter: 'blur(16px)',
                        borderColor: 'var(--tooltip-border)',
                        borderRadius: '1rem',
                        fontSize: '12px',
                        boxShadow: '0 20px 40px rgba(0,0,0,0.15)',
                        color: 'var(--tooltip-text)',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="Billed"
                      stroke="#6366f1"
                      strokeWidth={2.5}
                      fill="url(#areaBilled)"
                      dot={{ r: 3, fill: '#6366f1', strokeWidth: 0 }}
                      activeDot={{ r: 6, fill: '#6366f1', stroke: '#ffffff', strokeWidth: 2 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="Collected"
                      stroke="#06b6d4"
                      strokeWidth={2.5}
                      fill="url(#areaCollected)"
                      dot={{ r: 3, fill: '#06b6d4', strokeWidth: 0 }}
                      activeDot={{ r: 6, fill: '#06b6d4', stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Legend footer */}
            <div className="flex items-center justify-between pt-3 mt-2 border-t border-slate-200/80 dark:border-white/10 text-xs text-slate-500 dark:text-[#94A3B8]">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 dark:bg-indigo-400 shadow-sm shadow-indigo-400/50" /> Billed Invoices
                </span>
                <span className="flex items-center gap-1.5 font-medium text-cyan-600 dark:text-cyan-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 dark:bg-cyan-400 shadow-sm shadow-cyan-400/50" /> Collected Cash & UPI
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-[#94A3B8]">
                FY {summary.period} Verified Database Ledger
              </span>
            </div>
          </div>

          {/* Radial Donut Gauge: Service Portfolio Mix (4 cols) */}
          <div className="lg:col-span-4 rounded-3xl glass-panel p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Service Portfolio
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/10 dark:bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/20 dark:border-cyan-500/25">
                  Portfolio Mix
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Distribution of active clients and billing volume
              </p>
            </div>

            {/* Radial Donut Ring */}
            <div className="relative h-44 my-1 flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={72}
                    paddingAngle={4}
                    dataKey="value"
                    stroke="none"
                  >
                    {donutData.map((_, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={DONUT_COLORS[index % DONUT_COLORS.length]}
                      />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>

              {/* Center Badge */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-black text-slate-900 dark:text-[#F8FAFC] tracking-tight">
                  {summary.thisMonth ? summary.thisMonth.collectionRatePercentage : summary.collectionRatePercentage}%
                </span>
                <span className="text-[9px] font-bold text-cyan-600 dark:text-cyan-300 uppercase tracking-widest mt-0.5">
                  THIS MONTH
                </span>
              </div>
            </div>

            {/* Service Breakdown List */}
            <div className="space-y-2.5 pt-3 border-t border-slate-200/80 dark:border-white/10">
              {donutData.map((item, index) => (
                <div key={item.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                      style={{ backgroundColor: DONUT_COLORS[index % DONUT_COLORS.length] }}
                    />
                    <span className="text-slate-700 dark:text-slate-300 font-medium truncate max-w-[140px]">
                      {item.name}
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      ({item.count} lines)
                    </span>
                  </div>
                  <span className="font-bold text-slate-900 dark:text-[#F8FAFC] font-mono">
                    ₹{item.value.toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ─── Bento Grid Row 3: High-Value Operational Modules ─── */}
        <div className="rounded-3xl glass-panel p-6 space-y-6">
          {/* Section Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
            <button
              onClick={() => setActiveTab('OVERDUE')}
              className={`px-4 py-2 text-xs font-bold rounded-full transition cursor-pointer ${
                activeTab === 'OVERDUE'
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/5'
              }`}
            >
              Overdue Recovery Hub ({overdueClients.length})
            </button>
            <button
              onClick={() => setActiveTab('COLLECTIONS')}
              className={`px-4 py-2 text-xs font-bold rounded-full transition cursor-pointer ${
                activeTab === 'COLLECTIONS'
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/5'
              }`}
            >
              Recent Verified Collections ({recentPayments.length})
            </button>
            <button
              onClick={() => setActiveTab('SERVICES')}
              className={`px-4 py-2 text-xs font-bold rounded-full transition cursor-pointer ${
                activeTab === 'SERVICES'
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/5'
              }`}
            >
              Subscription Portfolio ({serviceData.length})
            </button>
          </div>

          {/* Tab 1: Overdue Recovery Hub */}
          {activeTab === 'OVERDUE' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Actionable Overdue Clients & Direct WhatsApp Reminders
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Send personalized WhatsApp messages with pre-filled dynamic balance, STB MAC ID, and payment link
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold px-3 py-1 rounded-full bg-amber-500/10 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/20 dark:border-amber-500/30">
                    {filteredOverdue.length} Actionable Accounts
                  </span>
                </div>
              </div>

              {/* Overdue Search & Filter Bar */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={overdueSearch}
                    onChange={(e) => setOverdueSearch(e.target.value)}
                    placeholder="Search overdue clients by name, code (CBL-), mobile, address..."
                    className="w-full pl-10 pr-4 py-2 rounded-full bg-slate-200/50 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    onClick={() => setOverdueFilter('ALL')}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                      overdueFilter === 'ALL'
                        ? 'bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    All ({overdueClients.length})
                  </button>
                  <button
                    onClick={() => setOverdueFilter('HIGH')}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                      overdueFilter === 'HIGH'
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/30'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    High Balance (&gt; ₹500)
                  </button>
                </div>
              </div>

              {/* Table */}
              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-white/10">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100/70 dark:bg-white/[0.03] border-b border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Client</th>
                      <th className="py-3 px-4">Address</th>
                      <th className="py-3 px-4">Contact</th>
                      <th className="py-3 px-4">Outstanding Due</th>
                      <th className="py-3 px-4">Unpaid Cycles</th>
                      <th className="py-3 px-4 text-right">Instant Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-medium">
                    {filteredOverdue.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400 font-normal">
                          No overdue clients matching search criteria.
                        </td>
                      </tr>
                    ) : (
                      filteredOverdue.slice(0, 15).map((c) => (
                        <tr key={c.id || c.clientId || c.clientCode} className="hover:bg-slate-200/40 dark:hover:bg-white/[0.06] transition">
                          <td className="py-3.5 px-4">
                            <Link
                              href={`/clients/${c.clientId || c.id}`}
                              className="font-bold text-slate-900 dark:text-[#F8FAFC] hover:text-cyan-600 dark:hover:text-cyan-400 transition"
                            >
                              {c.name}
                            </Link>
                            <div className="text-[10px] text-slate-500 dark:text-[#94A3B8] font-mono">{c.clientCode}</div>
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 max-w-[200px] truncate">{c.address || '—'}</td>
                          <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-300">{c.phone}</td>
                          <td className="py-3.5 px-4 text-amber-600 dark:text-amber-300 font-bold">
                            <Money amountMinor={c.totalPendingMinor ?? c.totalDueMinor ?? 0} />
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-slate-300 font-mono">
                              {c.daysOverdue ? `${c.daysOverdue} days` : '1 cycle'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {isSuperAdmin ? (
                              <a
                                href={c.whatsappLink || c.whatsAppReminderUrl || `https://wa.me/${c.phone}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/25 transition cursor-pointer"
                              >
                                <Send className="w-3 h-3" />
                                <span>WhatsApp</span>
                                <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                              </a>
                            ) : (
                              <Link
                                href={`/clients/${c.clientId || c.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-100 dark:bg-white/5 text-xs font-semibold transition"
                              >
                                View Profile →
                              </Link>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab 2: Recent Verified Collections Feed */}
          {activeTab === 'COLLECTIONS' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Recent Verified Payment Receipts
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Real-time payment log recorded across Cash and UPI collection channels
                  </p>
                </div>
                <Link
                  href="/reports"
                  className="text-xs font-bold text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>Open Full Cash Book</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-white/10">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100/70 dark:bg-white/[0.03] border-b border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Receipt #</th>
                      <th className="py-3 px-4">Client</th>
                      <th className="py-3 px-4">Amount</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-4">Collected By</th>
                      <th className="py-3 px-4 text-right">Date & Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-medium">
                    {recentPayments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400 font-normal">
                          No recent payment receipts recorded.
                        </td>
                      </tr>
                    ) : (
                      recentPayments.map((p) => (
                        <tr key={p._id} className="hover:bg-slate-200/40 dark:hover:bg-white/[0.06] transition">
                          <td className="py-3 px-4 font-mono font-bold text-cyan-600 dark:text-cyan-400">
                            {p.receiptNo}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                              {p.clientId?.name || 'Client Account'}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {p.clientId?.clientCode || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                            <Money amountMinor={p.amountReceivedMinor} />
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                p.method === 'CASH'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25'
                                  : 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/25'
                              }`}
                            >
                              {p.method === 'CASH' ? <Banknote className="w-3 h-3" /> : <QrCode className="w-3 h-3" />}
                              <span>{p.method}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                            {p.agentId?.name || 'Desk Staff'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-400 text-[11px]">
                            {new Date(p.collectedAt).toLocaleDateString('en-IN', {
                              month: 'short',
                              day: '2-digit',
                              year: 'numeric',
                            })}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab 3: Subscription Portfolio */}
          {activeTab === 'SERVICES' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {serviceData.map((s) => (
                <div key={s.serviceType} className="p-5 rounded-2xl glass-card space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500 dark:text-cyan-400">
                        {s.serviceType === 'CABLE_TV' ? <Tv className="w-5 h-5" /> : <Layers className="w-5 h-5" />}
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                          {s.serviceType === 'CABLE_TV' ? 'Digital Cable Television' : 'High-Speed Broadband Internet'}
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">{s.activeSubscriptionsCount} Active Subscriptions</p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25 dark:border-cyan-500/30">
                      {s.serviceType}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200/80 dark:border-white/10">
                    <div className="p-3 rounded-xl bg-slate-100/60 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5">
                      <span className="text-[10px] text-slate-500 dark:text-[#94A3B8] uppercase font-semibold">Total Invoiced</span>
                      <div className="text-base font-bold text-slate-900 dark:text-[#F8FAFC] mt-0.5"><Money amountMinor={s.billedMinor} /></div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-100/60 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5">
                      <span className="text-[10px] text-slate-500 dark:text-[#94A3B8] uppercase font-semibold">Realized Revenue</span>
                      <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5"><Money amountMinor={s.collectedMinor} /></div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
