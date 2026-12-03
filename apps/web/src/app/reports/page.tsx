'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';
import { AppShell } from '@/components/AppShell';
import { Money, formatMinor } from '@/components/Money';
import { Pagination } from '@/components/Pagination';
import { Tooltip } from '@/components/Tooltip';
import { UserRole, ClientStatus, PaymentMethod, ServiceType } from '@cabledesk/shared';
import { toast } from 'sonner';
import {
  Download,
  Calendar,
  Search,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  CreditCard,
  ChevronDown,
  Building,
  Banknote,
  QrCode,
  Send,
  ExternalLink,
  Info,
  Wallet,
  Users,
  PauseCircle,
  BarChart3,
  ArrowRightLeft,
  UserCheck,
  Tv,
  Wifi,
  Zap,
  Layers,
  Scale,
  Filter,
  RotateCcw,
  X,
  Check,
  AlertTriangle,
} from 'lucide-react';

type PeriodType = 'DAILY' | 'MONTHLY' | 'YEARLY';
type ReportTab =
  | 'OVERVIEW'
  | 'CLIENTS_AGENTS'
  | 'YOY_TREND'
  | 'LEDGER'
  | 'CASHBOOK'
  | 'WALLET'
  | 'AGEING';

interface PeriodSnapshot {
  label: string;
  startDate: string;
  endDate: string;
  billedMinor: number;
  collectedMinor: number;
  duePaidMinor: number;
  waivedMinor: number;
  voidedMinor: number;
  voidedCount: number;
  outstandingPendingMinor: number;
  receiptsCount: number;
  walletInflowMinor: number;
  walletAppliedMinor: number;
  collectionRatePercentage: number;
}

interface IntelligenceData {
  periodType: PeriodType;
  timezone: string;
  selectedYear: number;
  selectedMonth: number;
  selectedDate: string;
  currentPeriod: PeriodSnapshot;
  previousPeriod: PeriodSnapshot;
  deltas: {
    billedDeltaMinor: number;
    billedDeltaPercent: number | null;
    collectedDeltaMinor: number;
    collectedDeltaPercent: number | null;
    waivedDeltaMinor: number;
    voidedDeltaMinor: number;
    receiptsDeltaCount: number;
    rateDeltaPoints: number;
    walletInflowDeltaMinor: number;
  };
  profitLoss: {
    potentialBilledMinor: number;
    grossBilledMinor: number;
    realizedCollectionsMinor: number;
    voidedReversalsMinor: number;
    voidedReceiptsCount: number;
    netCashRealizedMinor: number;
    waiversGrantedMinor: number;
    suspensionPausedMonthlyMinor: number;
    suspendedAccountsCount: number;
    billingStoppedAdjustmentsMinor: number;
    walletAdvanceFloatMinor: number;
    pendingReceivablesMinor: number;
    overdue61PlusExposureMinor: number;
    critical90PlusExposureMinor: number;
    collectionSurplusVsPrevPeriodMinor: number;
    collectionSurplusVsPrevPeriodPercent: number | null;
  };
  clientPortfolio: {
    totalClients: number;
    activeClients: number;
    suspendedTempClients: number;
    suspendedScheduledAutoCount: number;
    suspendedManualCount: number;
    suspendedPermClients: number;
    onlineCollectionClients: number;
    agentCollectionClients: number;
    settledClientsCount: number;
    pendingClientsCount: number;
    walletClientsCount: number;
    payingClientsInPeriodCount: number;
    activeMonthlyRecurringMinor: number;
    pausedMonthlyRecurringMinor: number;
    totalPortfolioOutstandingMinor: number;
    totalPortfolioWalletMinor: number;
    suspendedRoster: Array<{
      clientId: string;
      clientCode: string;
      name: string;
      status: ClientStatus;
      monthlyAmountMinor: number;
      outstandingBalanceMinor: number;
      suspendedFrom?: string;
      scheduledUntil?: string;
      reason?: string;
    }>;
  };
  serviceBreakdown: Array<{
    serviceType: ServiceType;
    label: string;
    activeClientsCount: number;
    suspendedClientsCount: number;
    monthlyPotentialMinor: number;
    billedMinor: number;
    collectedEstimateMinor: number;
  }>;
  providerBreakdown: Array<{
    providerId: string;
    providerName: string;
    serviceType: ServiceType;
    activeClientsCount: number;
    suspendedClientsCount: number;
    monthlyValueMinor: number;
  }>;
  agentBreakdown: Array<{
    agentId: string;
    agentName: string;
    assignedActiveCount: number;
    assignedSuspendedCount: number;
    assignedPendingMinor: number;
    collectedMinor: number;
    cashCollectedMinor: number;
    digitalCollectedMinor: number;
    receiptsCount: number;
    prevCollectedMinor: number;
  }>;
  paymentMethods: Array<{
    method: PaymentMethod;
    currentMinor: number;
    currentCount: number;
    previousMinor: number;
    previousCount: number;
    deltaMinor: number;
  }>;
  monthlyCrossMatch: Array<{
    month: number;
    monthName: string;
    billedMinor: number;
    collectedMinor: number;
    waivedMinor: number;
    pendingMinor: number;
    recoveryPercent: number;
    prevYearBilledMinor: number;
    prevYearCollectedMinor: number;
    yoyCollectedDeltaMinor: number;
    yoyCollectedDeltaPercent: number | null;
  }>;
}

interface LedgerItem {
  _id: string;
  clientId?: {
    _id: string;
    clientCode: string;
    name: string;
    phone: string;
  };
  entryType: string;
  debitMinor: number;
  creditMinor: number;
  description: string;
  occurredAt: string;
  refPaymentId?: {
    _id: string;
    receiptNo: string;
  };
  createdBy?: {
    name: string;
    role: string;
  };
}

interface WalletTxItem {
  _id: string;
  clientId?: {
    _id: string;
    clientCode: string;
    name: string;
    phone: string;
  };
  type: string;
  direction: 'IN' | 'OUT';
  amountMinor: number;
  balanceAfterMinor: number;
  note?: string;
  createdAt: string;
  createdBy?: {
    name: string;
    role: string;
  };
}

interface CashBookDay {
  date: string;
  collectionsCount: number;
  byMethod?: Record<string, number>;
  totalCollectedMinor: number;
}

interface CashBookData {
  totalCollectedMinor: number;
  totalReceiptsCount: number;
  methodTotals?: Record<string, number>;
  days?: CashBookDay[];
}

interface AgeingBucket {
  count: number;
  amountMinor: number;
}

interface AgeingData {
  current_0_30?: AgeingBucket;
  days_31_60?: AgeingBucket;
  days_61_90?: AgeingBucket;
  days_90_plus?: AgeingBucket;
  totalOverdueMinor: number;
  totalOverdueClients: number;
}

interface OverdueClientItem {
  clientId: string;
  clientCode: string;
  name: string;
  phone: string;
  address?: string;
  totalDueMinor: number;
  daysOverdue: number;
  whatsAppReminderUrl?: string;
}

const MONTH_OPTIONS = [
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

const TOOLTIP_CLASS = 'max-w-xs whitespace-normal leading-relaxed py-1.5 px-3';

function InfoBadge({ tip, label }: { tip: string; label?: string }) {
  const [pinned, setPinned] = useState(false);

  return (
    <span
      className="relative inline-flex items-center shrink-0"
      onMouseLeave={() => setPinned(false)}
    >
      <Tooltip content={tip} className={TOOLTIP_CLASS} delayDuration={80}>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setPinned((prev) => !prev);
          }}
          aria-label={label || 'Help details'}
          className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/25 hover:border-cyan-400/60 transition cursor-help shrink-0 outline-none focus:ring-2 focus:ring-cyan-400/50"
        >
          <Info className="w-3 h-3" />
        </button>
      </Tooltip>
      {pinned && (
        <div
          role="dialog"
          onClick={(e) => e.stopPropagation()}
          className="fixed sm:absolute left-4 sm:left-0 right-4 sm:right-auto top-auto sm:top-6 z-[9999] sm:w-72 rounded-2xl p-3 text-[11px] font-medium leading-relaxed text-slate-900 dark:text-slate-100 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl border border-cyan-500/40 shadow-2xl shadow-black/45"
        >
          <div className="flex items-start justify-between gap-2">
            <span>{tip}</span>
            <button
              type="button"
              onClick={() => setPinned(false)}
              className="text-slate-400 hover:text-slate-800 dark:hover:text-white text-[11px] font-bold shrink-0 px-1"
              aria-label="Close help"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </span>
  );
}

function DeltaPill({
  deltaMinor,
  deltaPercent,
  positiveIsGood = true,
  tooltip,
}: {
  deltaMinor: number;
  deltaPercent: number | null;
  positiveIsGood?: boolean;
  tooltip: string;
}) {
  const isZero = deltaMinor === 0;
  const isUp = deltaMinor > 0;
  const isGood = isZero ? true : positiveIsGood ? isUp : !isUp;

  const badgeClass = isZero
    ? 'bg-slate-200/70 dark:bg-white/10 text-slate-500 dark:text-slate-300 border-slate-300/60 dark:border-white/10'
    : isGood
    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
    : 'bg-rose-500/15 text-rose-500 border-rose-500/25';

  const pctLabel =
    deltaPercent === null
      ? deltaMinor > 0
        ? 'New'
        : '0%'
      : `${deltaPercent > 0 ? '+' : ''}${deltaPercent}%`;

  return (
    <Tooltip content={tooltip} className={TOOLTIP_CLASS}>
      <span
        tabIndex={0}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-help ${badgeClass}`}
      >
        {isZero ? null : isUp ? (
          <TrendingUp className="w-2.5 h-2.5" />
        ) : (
          <TrendingDown className="w-2.5 h-2.5" />
        )}
        <span>
          {deltaMinor > 0 ? '+' : deltaMinor < 0 ? '-' : ''}
          {formatMinor(Math.abs(deltaMinor))} ({pctLabel})
        </span>
      </span>
    </Tooltip>
  );
}

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface GlassSelectOption<T extends string | number> {
  value: T;
  label: string;
  badge?: string | number;
}

function GlassSelect<T extends string | number>({
  value,
  options,
  onChange,
  icon,
  placeholder,
  tooltip,
  className = '',
  align = 'left',
}: {
  value: T;
  options: GlassSelectOption<T>[];
  onChange: (val: T) => void;
  icon?: React.ReactNode;
  placeholder?: string;
  tooltip?: string;
  className?: string;
  align?: 'left' | 'right';
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const activeOpt = options.find((o) => o.value === value);

  const buttonNode = (
    <button
      type="button"
      onClick={() => setOpen((v) => !v)}
      className={`w-full inline-flex items-center justify-between gap-2 px-3.5 py-2 rounded-full bg-white/85 dark:bg-white/[0.06] hover:bg-white dark:hover:bg-white/[0.1] border transition text-xs font-bold cursor-pointer backdrop-blur-xl ${
        open
          ? 'border-cyan-400/60 ring-2 ring-cyan-400/25 text-slate-900 dark:text-white'
          : 'border-slate-300/80 dark:border-white/15 text-slate-800 dark:text-slate-100'
      }`}
    >
      <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
        {icon && <span className="text-cyan-500 shrink-0">{icon}</span>}
        <span className="truncate">{activeOpt?.label || placeholder || 'Select'}</span>
      </span>
      <span className="inline-flex items-center gap-1.5 shrink-0">
        {activeOpt?.badge !== undefined && (
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
            {activeOpt.badge}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
            open ? 'rotate-180 text-cyan-400' : ''
          }`}
        />
      </span>
    </button>
  );

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {tooltip ? (
        <Tooltip content={tooltip} className={TOOLTIP_CLASS}>
          {buttonNode}
        </Tooltip>
      ) : (
        buttonNode
      )}

      {open && (
        <div
          className={`absolute top-[calc(100%+6px)] ${
            align === 'right' ? 'right-0' : 'left-0'
          } z-50 min-w-[200px] w-full max-h-64 overflow-y-auto rounded-2xl p-1.5 bg-white/95 dark:bg-[#081b26]/95 backdrop-blur-2xl border border-slate-200/90 dark:border-cyan-400/25 shadow-2xl shadow-black/40 space-y-0.5`}
        >
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-left transition cursor-pointer ${
                  selected
                    ? 'bg-gradient-to-r from-cyan-500/20 to-indigo-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                <span className="inline-flex items-center gap-1.5 shrink-0">
                  {opt.badge !== undefined && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                      {opt.badge}
                    </span>
                  )}
                  {selected && <Check className="w-3.5 h-3.5 text-cyan-400" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

type AgeingBucketFilter = 'ALL' | '0_30' | '31_60' | '61_90' | '90_PLUS';

function getLedgerTypeBadgeClass(entryType: string): string {
  switch (entryType) {
    case 'PAYMENT':
      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25';
    case 'CHARGE':
      return 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25';
    case 'WALLET_IN':
      return 'bg-teal-500/15 text-teal-600 dark:text-teal-300 border border-teal-500/25';
    case 'WALLET_OUT':
      return 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25';
    case 'WAIVER':
      return 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/25';
    case 'ADJUSTMENT':
      return 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/25';
    case 'REVERSAL':
      return 'bg-rose-500/15 text-rose-500 border border-rose-500/25';
    default:
      return 'bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-300 border border-slate-300/60 dark:border-white/10';
  }
}

export default function ReportsPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();
  const isSuperAdmin = user?.role === UserRole.SUPER_ADMIN;

  const now = useMemo(() => new Date(), []);
  const [periodType, setPeriodType] = useState<PeriodType>('MONTHLY');
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalDateStr(now));

  const [activeTab, setActiveTab] = useState<ReportTab>('OVERVIEW');
  const [intel, setIntel] = useState<IntelligenceData | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerItem[]>([]);
  const [ledgerSummary, setLedgerSummary] = useState<{ totalDebitMinor: number; totalCreditMinor: number }>({
    totalDebitMinor: 0,
    totalCreditMinor: 0,
  });
  const [walletTxs, setWalletTxs] = useState<WalletTxItem[]>([]);
  const [walletSummary, setWalletSummary] = useState<{ totalInMinor: number; totalOutMinor: number }>({
    totalInMinor: 0,
    totalOutMinor: 0,
  });
  const [cashBook, setCashBook] = useState<CashBookData | null>(null);
  const [ageing, setAgeing] = useState<AgeingData | null>(null);
  const [overdueList, setOverdueList] = useState<OverdueClientItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
  const [serviceFilter, setServiceFilter] = useState<'ALL' | ServiceType>('ALL');
  const [providerFilter, setProviderFilter] = useState<string>('ALL');
  const [agentFilter, setAgentFilter] = useState<string>('ALL');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<'ALL' | PaymentMethod>('ALL');
  const [suspensionFilter, setSuspensionFilter] = useState<'ALL' | 'AUTO' | 'MANUAL' | 'PERMANENT'>('ALL');
  const [ageingBucketFilter, setAgeingBucketFilter] = useState<AgeingBucketFilter>('ALL');
  const [entryTypeFilter, setEntryTypeFilter] = useState<string>('ALL');
  const [walletDirectionFilter, setWalletDirectionFilter] = useState<'ALL' | 'IN' | 'OUT'>('ALL');
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(10);
  const [walletPage, setWalletPage] = useState(1);
  const [walletPageSize, setWalletPageSize] = useState(10);
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const resetAllFilters = useCallback(() => {
    setSearchQuery('');
    setServiceFilter('ALL');
    setProviderFilter('ALL');
    setAgentFilter('ALL');
    setPaymentMethodFilter('ALL');
    setSuspensionFilter('ALL');
    setAgeingBucketFilter('ALL');
    setEntryTypeFilter('ALL');
    setWalletDirectionFilter('ALL');
    setLedgerPage(1);
    setWalletPage(1);
  }, []);

  const applyQuickPreset = useCallback((preset: 'today' | 'yesterday' | 'this_month' | 'last_month' | 'this_year') => {
    const today = new Date();
    if (preset === 'today') {
      setPeriodType('DAILY');
      setSelectedDate(toLocalDateStr(today));
    } else if (preset === 'yesterday') {
      const yest = new Date(today);
      yest.setDate(today.getDate() - 1);
      setPeriodType('DAILY');
      setSelectedDate(toLocalDateStr(yest));
    } else if (preset === 'this_month') {
      setPeriodType('MONTHLY');
      setSelectedYear(today.getFullYear());
      setSelectedMonth(today.getMonth() + 1);
    } else if (preset === 'last_month') {
      const lm = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      setPeriodType('MONTHLY');
      setSelectedYear(lm.getFullYear());
      setSelectedMonth(lm.getMonth() + 1);
    } else {
      setPeriodType('YEARLY');
      setSelectedYear(today.getFullYear());
    }
    setLedgerPage(1);
    setWalletPage(1);
  }, []);

  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.replace('/auth/login');
    }
  }, [user, isAuthLoading, router]);

  const periodRangeIso = useMemo(() => {
    const pad2 = (n: number) => String(n).padStart(2, '0');
    if (periodType === 'DAILY') {
      return {
        startDate: new Date(`${selectedDate}T00:00:00.000+05:30`).toISOString(),
        endDate: new Date(`${selectedDate}T23:59:59.999+05:30`).toISOString(),
      };
    }
    if (periodType === 'MONTHLY') {
      const lastDay = new Date(selectedYear, selectedMonth, 0).getDate();
      return {
        startDate: new Date(`${selectedYear}-${pad2(selectedMonth)}-01T00:00:00.000+05:30`).toISOString(),
        endDate: new Date(`${selectedYear}-${pad2(selectedMonth)}-${pad2(lastDay)}T23:59:59.999+05:30`).toISOString(),
      };
    }
    return {
      startDate: new Date(`${selectedYear}-01-01T00:00:00.000+05:30`).toISOString(),
      endDate: new Date(`${selectedYear}-12-31T23:59:59.999+05:30`).toISOString(),
    };
  }, [periodType, selectedYear, selectedMonth, selectedDate]);

  const fetchReports = useCallback(async () => {
    setIsLoading(true);
    try {
      const intelParams = new URLSearchParams({
        periodType,
        year: String(selectedYear),
        month: String(selectedMonth),
        date: selectedDate,
      });

      const rangeParams = new URLSearchParams({
        startDate: periodRangeIso.startDate,
        endDate: periodRangeIso.endDate,
        limit: '100',
      });

      const cashParams = new URLSearchParams({
        startDate: periodRangeIso.startDate,
        endDate: periodRangeIso.endDate,
      });

      const [intelRes, ledgerRes, walletRes, cashRes, ageRes, duesRes] = await Promise.allSettled([
        apiClient<IntelligenceData>(`/api/v1/revenue/intelligence?${intelParams.toString()}`),
        apiClient<LedgerItem[]>(`/api/v1/accounts/ledger?${rangeParams.toString()}`),
        apiClient<WalletTxItem[]>(`/api/v1/accounts/wallet?${rangeParams.toString()}`),
        apiClient<CashBookData>(`/api/v1/accounts/cash-book?${cashParams.toString()}`),
        apiClient<AgeingData>('/api/v1/dues/ageing'),
        apiClient<OverdueClientItem[]>('/api/v1/dues/overdue'),
      ]);

      if (intelRes.status === 'fulfilled' && intelRes.value.data) {
        setIntel(intelRes.value.data);
      }
      if (ledgerRes.status === 'fulfilled' && ledgerRes.value.data) {
        setLedgerEntries(Array.isArray(ledgerRes.value.data) ? ledgerRes.value.data : []);
        if (ledgerRes.value.summary) {
          setLedgerSummary({
            totalDebitMinor: ledgerRes.value.summary.totalDebitMinor || 0,
            totalCreditMinor: ledgerRes.value.summary.totalCreditMinor || 0,
          });
        }
      }
      if (walletRes.status === 'fulfilled' && walletRes.value.data) {
        setWalletTxs(Array.isArray(walletRes.value.data) ? walletRes.value.data : []);
        if (walletRes.value.summary) {
          setWalletSummary({
            totalInMinor:
              typeof walletRes.value.summary.totalInMinor === 'number'
                ? walletRes.value.summary.totalInMinor
                : 0,
            totalOutMinor:
              typeof walletRes.value.summary.totalOutMinor === 'number'
                ? walletRes.value.summary.totalOutMinor
                : 0,
          });
        }
      }
      if (cashRes.status === 'fulfilled' && cashRes.value.data) {
        setCashBook(cashRes.value.data);
      }
      if (ageRes.status === 'fulfilled' && ageRes.value.data) {
        setAgeing(ageRes.value.data);
      }
      if (duesRes.status === 'fulfilled' && duesRes.value.data) {
        setOverdueList(duesRes.value.data);
      }
    } catch {
      toast.error('Failed to load financial reports');
    } finally {
      setIsLoading(false);
    }
  }, [periodType, selectedYear, selectedMonth, selectedDate, periodRangeIso]);

  useEffect(() => {
    if (user) {
      void fetchReports();
    }
  }, [user, fetchReports]);

  const ledgerTypeCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: ledgerEntries.length,
      CHARGE: 0,
      PAYMENT: 0,
      WALLET_IN: 0,
      WALLET_OUT: 0,
      WAIVER: 0,
      ADJUSTMENT: 0,
      REVERSAL: 0,
    };
    for (const item of ledgerEntries) {
      counts[item.entryType] = (counts[item.entryType] || 0) + 1;
    }
    return counts;
  }, [ledgerEntries]);

  const filteredLedger = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return ledgerEntries.filter((item) => {
      if (q) {
        const clientName = item.clientId?.name?.toLowerCase() || '';
        const clientCode = item.clientId?.clientCode?.toLowerCase() || '';
        const desc = item.description?.toLowerCase() || '';
        const receipt = item.refPaymentId?.receiptNo?.toLowerCase() || '';
        if (
          !clientName.includes(q) &&
          !clientCode.includes(q) &&
          !desc.includes(q) &&
          !receipt.includes(q)
        ) {
          return false;
        }
      }
      if (entryTypeFilter !== 'ALL' && item.entryType !== entryTypeFilter) {
        return false;
      }
      if (paymentMethodFilter !== 'ALL') {
        const descUpper = item.description?.toUpperCase() || '';
        const methodMatch =
          paymentMethodFilter === PaymentMethod.BANK
            ? descUpper.includes('BANK') || descUpper.includes('NEFT') || descUpper.includes('IMPS')
            : descUpper.includes(paymentMethodFilter);
        if (item.entryType === 'PAYMENT' && !methodMatch) {
          return false;
        }
      }
      return true;
    });
  }, [ledgerEntries, searchQuery, entryTypeFilter, paymentMethodFilter]);

  const paginatedLedger = useMemo(() => {
    const start = (ledgerPage - 1) * ledgerPageSize;
    return filteredLedger.slice(start, start + ledgerPageSize);
  }, [filteredLedger, ledgerPage, ledgerPageSize]);

  const walletCounts = useMemo(() => {
    let inCount = 0;
    let outCount = 0;
    for (const tx of walletTxs) {
      if (tx.direction === 'IN') inCount++;
      else outCount++;
    }
    return { all: walletTxs.length, inCount, outCount };
  }, [walletTxs]);

  const filteredWallet = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return walletTxs.filter((tx) => {
      if (walletDirectionFilter !== 'ALL' && tx.direction !== walletDirectionFilter) {
        return false;
      }
      if (q) {
        const name = tx.clientId?.name?.toLowerCase() || '';
        const code = tx.clientId?.clientCode?.toLowerCase() || '';
        const note = tx.note?.toLowerCase() || '';
        const type = tx.type?.toLowerCase() || '';
        if (!name.includes(q) && !code.includes(q) && !note.includes(q) && !type.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [walletTxs, walletDirectionFilter, searchQuery]);

  const paginatedWallet = useMemo(() => {
    const start = (walletPage - 1) * walletPageSize;
    return filteredWallet.slice(start, start + walletPageSize);
  }, [filteredWallet, walletPage, walletPageSize]);

  const filteredServices = useMemo(() => {
    return (intel?.serviceBreakdown || []).filter((svc) => {
      if (serviceFilter !== 'ALL' && svc.serviceType !== serviceFilter) return false;
      if (searchQuery.trim() && !svc.label.toLowerCase().includes(searchQuery.toLowerCase().trim())) {
        return false;
      }
      return true;
    });
  }, [intel?.serviceBreakdown, serviceFilter, searchQuery]);

  const filteredProviders = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return (intel?.providerBreakdown || []).filter((p) => {
      if (serviceFilter !== 'ALL' && p.serviceType !== serviceFilter) return false;
      if (providerFilter !== 'ALL' && p.providerId !== providerFilter) return false;
      if (q && !p.providerName.toLowerCase().includes(q) && !p.serviceType.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [intel?.providerBreakdown, serviceFilter, providerFilter, searchQuery]);

  const filteredAgents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return (intel?.agentBreakdown || []).filter((ag) => {
      if (agentFilter !== 'ALL' && ag.agentId !== agentFilter) return false;
      if (q && !ag.agentName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [intel?.agentBreakdown, agentFilter, searchQuery]);

  const filteredSuspended = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return (intel?.clientPortfolio?.suspendedRoster || []).filter((sc) => {
      if (suspensionFilter === 'PERMANENT' && sc.status !== ClientStatus.SUSPENDED_PERMANENT) {
        return false;
      }
      if (
        suspensionFilter === 'AUTO' &&
        (sc.status !== ClientStatus.SUSPENDED_TEMPORARY || !sc.scheduledUntil)
      ) {
        return false;
      }
      if (
        suspensionFilter === 'MANUAL' &&
        (sc.status !== ClientStatus.SUSPENDED_TEMPORARY || Boolean(sc.scheduledUntil))
      ) {
        return false;
      }
      if (
        q &&
        !sc.name.toLowerCase().includes(q) &&
        !sc.clientCode.toLowerCase().includes(q) &&
        !(sc.reason || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [intel?.clientPortfolio?.suspendedRoster, suspensionFilter, searchQuery]);

  const filteredCashDays = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return (cashBook?.days || []).filter((d) => {
      if (q && !d.date.includes(q)) return false;
      if (paymentMethodFilter !== 'ALL') {
        const amt = d.byMethod?.[paymentMethodFilter] || 0;
        if (amt <= 0) return false;
      }
      return true;
    });
  }, [cashBook?.days, searchQuery, paymentMethodFilter]);

  const filteredOverdueList = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return overdueList.filter((c) => {
      if (ageingBucketFilter === '0_30' && c.daysOverdue > 30) return false;
      if (ageingBucketFilter === '31_60' && (c.daysOverdue <= 30 || c.daysOverdue > 60)) return false;
      if (ageingBucketFilter === '61_90' && (c.daysOverdue <= 60 || c.daysOverdue > 90)) return false;
      if (ageingBucketFilter === '90_PLUS' && c.daysOverdue <= 90) return false;
      if (q) {
        const hay = `${c.name} ${c.clientCode} ${c.phone} ${c.address || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [overdueList, ageingBucketFilter, searchQuery]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (searchQuery.trim()) count++;
    if (serviceFilter !== 'ALL') count++;
    if (providerFilter !== 'ALL') count++;
    if (agentFilter !== 'ALL') count++;
    if (paymentMethodFilter !== 'ALL') count++;
    if (suspensionFilter !== 'ALL') count++;
    if (ageingBucketFilter !== 'ALL') count++;
    if (entryTypeFilter !== 'ALL') count++;
    if (walletDirectionFilter !== 'ALL') count++;
    return count;
  }, [
    searchQuery,
    serviceFilter,
    providerFilter,
    agentFilter,
    paymentMethodFilter,
    suspensionFilter,
    ageingBucketFilter,
    entryTypeFilter,
    walletDirectionFilter,
  ]);

  const triggerExport = async (
    reportType: 'clients' | 'collections' | 'dues',
    format: 'csv' | 'xlsx' | 'pdf'
  ) => {
    setIsExporting(true);
    setExportDropdownOpen(false);
    toast.loading(`Generating ${reportType} export (${format.toUpperCase()})...`, {
      id: 'export-toast',
    });

    try {
      const rawBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(
        /\/+$/,
        ''
      );
      const url = `${rawBase}/api/v1/reports/export/${reportType}?format=${format}`;
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${reportType}_report_${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);
      toast.success(`${reportType.toUpperCase()} exported successfully!`, { id: 'export-toast' });
    } catch {
      const rawBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(
        /\/+$/,
        ''
      );
      window.open(`${rawBase}/api/v1/reports/export/${reportType}?format=${format}`, '_blank');
      toast.info(`Opening ${reportType} download window...`, { id: 'export-toast' });
    } finally {
      setIsExporting(false);
    }
  };

  if (isAuthLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--canvas-bg)]">
        <div className="w-10 h-10 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const curr = intel?.currentPeriod;
  const prev = intel?.previousPeriod;
  const deltas = intel?.deltas;
  const pnl = intel?.profitLoss;
  const portfolio = intel?.clientPortfolio;
  const yearChoices = [
    now.getFullYear() + 1,
    now.getFullYear(),
    now.getFullYear() - 1,
    now.getFullYear() - 2,
  ];

  const totalLossAndConcessionMinor =
    (pnl?.waiversGrantedMinor || 0) +
    (pnl?.voidedReversalsMinor || 0) +
    (pnl?.billingStoppedAdjustmentsMinor || 0);

  return (
    <AppShell>
      <div className="max-w-[1550px] mx-auto space-y-6 pb-16">
        {/* ─── Top Header & Export Hub ─── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <Tooltip
                content="Main Financial Reports & Audit Module: Displays Daily, Monthly, and Yearly Revenue, P&L Gains vs Losses/Leakage, Period Comparisons, Client Portfolio Status, Agent Collections, 12-Month YoY Trends, General Ledger, Cash Book, Wallet Advances, and Ageing Risk."
                className={TOOLTIP_CLASS}
              >
                <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC] cursor-help">
                  Financial Reports &amp; Audit Intelligence
                </h1>
              </Tooltip>
              <Tooltip
                content="All metrics are computed from ACID MongoDB transactions, append-only Ledger entries, MonthlyDues, Payments, and Client Wallet balances in integer minor units."
                className={TOOLTIP_CLASS}
              >
                <span className="shrink-0 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25 cursor-help">
                  ACID Ledger Live
                </span>
              </Tooltip>
              <InfoBadge tip="Hover or click any (i) badge, section heading, card, tab, or column header to view what that module is for and what exact data it displays." />
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium leading-relaxed">
              Daily, monthly, and yearly P&amp;L statements, cross-period variance, client/agent audit, ledger, wallet, and ageing intelligence
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Tooltip
              content="Reload live revenue, P&L, client portfolio, ledger, cash book, wallet, and ageing reports for the active period."
              className={TOOLTIP_CLASS}
            >
              <button
                type="button"
                onClick={() => void fetchReports()}
                disabled={isLoading}
                className="p-2 sm:p-2.5 rounded-full glass-pill text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition cursor-pointer"
                aria-label="Refresh reports"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
              </button>
            </Tooltip>

            <div className="relative">
              <Tooltip
                content="Download structured Client Roster, Verified Collections, or Overdue Dues reports as CSV, Excel (.xlsx), or PDF."
                className={TOOLTIP_CLASS}
              >
                <button
                  type="button"
                  onClick={() => setExportDropdownOpen(!exportDropdownOpen)}
                  disabled={isExporting}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 transition-all cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  <span>Export Hub</span>
                  <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                </button>
              </Tooltip>

              {exportDropdownOpen && (
                <div className="absolute right-0 top-12 w-64 rounded-2xl glass-panel bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-white/15 p-2 shadow-2xl z-40 space-y-1 animate-in fade-in duration-150">
                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Export Collections
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
                      <Tooltip
                        key={`col-${fmt}`}
                        content={`Download Verified Collections report (receipts, method, client, collector, amount) in ${fmt.toUpperCase()} format.`}
                        className={TOOLTIP_CLASS}
                      >
                        <button
                          onClick={() => void triggerExport('collections', fmt)}
                          className={`p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer ${
                            fmt === 'xlsx'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : fmt === 'pdf'
                              ? 'text-rose-500'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {fmt === 'xlsx' ? 'Excel' : fmt.toUpperCase()}
                        </button>
                      </Tooltip>
                    ))}
                  </div>

                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 pt-2 border-t border-slate-200/80 dark:border-white/10">
                    Export Clients
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
                      <Tooltip
                        key={`cli-${fmt}`}
                        content={`Download full Client Directory (code, contact, address, service/plan, status, wallet & balance) in ${fmt.toUpperCase()} format.`}
                        className={TOOLTIP_CLASS}
                      >
                        <button
                          onClick={() => void triggerExport('clients', fmt)}
                          className={`p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer ${
                            fmt === 'xlsx'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : fmt === 'pdf'
                              ? 'text-rose-500'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {fmt === 'xlsx' ? 'Excel' : fmt.toUpperCase()}
                        </button>
                      </Tooltip>
                    ))}
                  </div>

                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 pt-2 border-t border-slate-200/80 dark:border-white/10">
                    Export Overdue Dues
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
                      <Tooltip
                        key={`due-${fmt}`}
                        content={`Download Overdue Dues Ageing report (unpaid client balances & days overdue) in ${fmt.toUpperCase()} format.`}
                        className={TOOLTIP_CLASS}
                      >
                        <button
                          onClick={() => void triggerExport('dues', fmt)}
                          className={`p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer ${
                            fmt === 'xlsx'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : fmt === 'pdf'
                              ? 'text-rose-500'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {fmt === 'xlsx' ? 'Excel' : fmt.toUpperCase()}
                        </button>
                      </Tooltip>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ─── Standard Advanced Audit Scope, Search & Multi-Dimension Filters Bar ─── */}
        <div className="rounded-3xl glass-panel p-4 space-y-3">
          {/* Row 1: Audit Scope + Quick Presets + Period Pickers */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-cyan-500" />
                <span>Audit Scope</span>
                <InfoBadge tip="Switch between Daily (single day vs yesterday), Monthly (selected month vs previous month), and Yearly (full FY vs previous FY) financial audits." />
              </span>

              <div className="inline-flex items-center rounded-full bg-slate-200/70 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 p-0.5">
                {(
                  [
                    {
                      id: 'DAILY',
                      label: 'Daily',
                      tip: 'Audits all charges, verified receipts, voids, and wallet flows on the selected calendar day compared against the previous day.',
                    },
                    {
                      id: 'MONTHLY',
                      label: 'Monthly',
                      tip: 'Audits monthly billed cycles, realized collections, waivers, suspensions, and recovery rate compared against the previous month.',
                    },
                    {
                      id: 'YEARLY',
                      label: 'Yearly',
                      tip: 'Audits the entire selected calendar year including all 12-month YoY cross-matching against the prior year.',
                    },
                  ] as const
                ).map((opt) => (
                  <Tooltip key={opt.id} content={opt.tip} className={TOOLTIP_CLASS}>
                    <button
                      type="button"
                      onClick={() => setPeriodType(opt.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                        periodType === opt.id
                          ? 'glass-pill-active'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  </Tooltip>
                ))}
              </div>

              {/* Quick Period Presets */}
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: 'today', label: 'Today' },
                    { id: 'yesterday', label: 'Yesterday' },
                    { id: 'this_month', label: 'This Month' },
                    { id: 'last_month', label: 'Last Month' },
                    { id: 'this_year', label: `FY ${now.getFullYear()}` },
                  ] as const
                ).map((preset) => (
                  <Tooltip
                    key={preset.id}
                    content={`Quickly jump audit scope & period to ${preset.label}.`}
                    className={TOOLTIP_CLASS}
                  >
                    <button
                      type="button"
                      onClick={() => applyQuickPreset(preset.id)}
                      className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/60 dark:bg-white/[0.04] hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-300 border border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  </Tooltip>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {periodType === 'DAILY' && (
                <Tooltip
                  content="Select the specific day to inspect daily receipts, cash/UPI breakdown, ledger entries, and compare against Yesterday."
                  className={TOOLTIP_CLASS}
                >
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                    className="px-3.5 py-1.5 rounded-full bg-white/85 dark:bg-white/[0.06] border border-slate-300/80 dark:border-white/15 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400/40 cursor-pointer backdrop-blur-xl"
                  />
                </Tooltip>
              )}

              {periodType === 'MONTHLY' && (
                <GlassSelect
                  value={selectedMonth}
                  onChange={(m) => setSelectedMonth(m)}
                  options={MONTH_OPTIONS.map((mName, idx) => ({
                    value: idx + 1,
                    label: mName,
                  }))}
                  icon={<Calendar className="w-3.5 h-3.5" />}
                  tooltip="Select billing month to inspect invoices, realizations, and month-over-month delta against the prior month."
                  className="w-40"
                />
              )}

              {(periodType === 'MONTHLY' || periodType === 'YEARLY') && (
                <GlassSelect
                  value={selectedYear}
                  onChange={(y) => setSelectedYear(y)}
                  options={yearChoices.map((y) => ({
                    value: y,
                    label: `FY ${y}`,
                  }))}
                  tooltip="Select calendar year for Monthly/Yearly audit and 12-Month YoY comparison."
                  className="w-32"
                  align="right"
                />
              )}

              {curr && prev && (
                <Tooltip
                  content={`Cross-matching "${curr.label}" against baseline "${prev.label}" (${intel?.timezone || 'Asia/Kolkata'}).`}
                  className={TOOLTIP_CLASS}
                >
                  <span
                    tabIndex={0}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 text-[11px] font-bold cursor-help"
                  >
                    <ArrowRightLeft className="w-3 h-3" />
                    <span>
                      {curr.label} vs {prev.label}
                    </span>
                  </span>
                </Tooltip>
              )}
            </div>
          </div>

          {/* Row 2: Global Search + Advanced Filters Drawer Toggle */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-slate-200/70 dark:border-white/10">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setLedgerPage(1);
                  setWalletPage(1);
                }}
                placeholder="Search client name, CL-code, receipt no, provider, or agent across reports..."
                className="w-full pl-10 pr-8 py-2 rounded-full bg-white/80 dark:bg-slate-950/70 border border-slate-300/80 dark:border-white/15 text-xs sm:text-sm text-slate-900 dark:text-[#F8FAFC] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setLedgerPage(1);
                    setWalletPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white transition cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Tooltip
                content="Open multi-dimension filters for Service Line, Provider / Carrier, Collection Agent, Payment Mode, Suspended Accounts, and Overdue Ageing Buckets."
                className={TOOLTIP_CLASS}
              >
                <button
                  type="button"
                  onClick={() => setIsFilterPanelOpen((prev) => !prev)}
                  className={`px-4 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer border whitespace-nowrap ${
                    isFilterPanelOpen || activeFiltersCount > 0
                      ? 'bg-gradient-to-r from-cyan-500/20 to-indigo-500/20 border-cyan-500/50 text-cyan-600 dark:text-cyan-300 shadow-sm shadow-cyan-500/10'
                      : 'bg-white/80 dark:bg-white/[0.05] border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:border-cyan-400/40'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5 text-cyan-500" />
                  <span>Advanced Filters</span>
                  {activeFiltersCount > 0 && (
                    <span className="w-4 h-4 rounded-full bg-cyan-500 text-slate-950 text-[10px] font-black flex items-center justify-center">
                      {activeFiltersCount}
                    </span>
                  )}
                </button>
              </Tooltip>

              {activeFiltersCount > 0 && (
                <Tooltip content="Clear all active report filters and restore full view." className={TOOLTIP_CLASS}>
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="px-3 py-2 rounded-full text-xs font-bold inline-flex items-center gap-1 bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 border border-rose-500/30 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                </Tooltip>
              )}
            </div>
          </div>

          {/* Expandable Multi-Dimension Filters Drawer */}
          {isFilterPanelOpen && (
            <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <GlassSelect
                value={serviceFilter}
                onChange={(v) => setServiceFilter(v)}
                options={[
                  { value: 'ALL', label: 'All Services', badge: intel?.serviceBreakdown?.length ?? 3 },
                  {
                    value: ServiceType.CABLE_TV,
                    label: 'Cable TV',
                    badge:
                      intel?.serviceBreakdown?.find((s) => s.serviceType === ServiceType.CABLE_TV)
                        ?.activeClientsCount ?? 0,
                  },
                  {
                    value: ServiceType.INTERNET,
                    label: 'Broadband Internet',
                    badge:
                      intel?.serviceBreakdown?.find((s) => s.serviceType === ServiceType.INTERNET)
                        ?.activeClientsCount ?? 0,
                  },
                  {
                    value: ServiceType.BOTH_BUNDLE,
                    label: 'Both Bundle',
                    badge:
                      intel?.serviceBreakdown?.find((s) => s.serviceType === ServiceType.BOTH_BUNDLE)
                        ?.activeClientsCount ?? 0,
                  },
                ]}
                icon={<Layers className="w-3.5 h-3.5" />}
                tooltip="Filter Service & Provider breakdowns by service line category."
              />

              <GlassSelect
                value={providerFilter}
                onChange={(v) => setProviderFilter(v)}
                options={[
                  {
                    value: 'ALL',
                    label: 'All Providers',
                    badge: intel?.providerBreakdown?.length ?? 0,
                  },
                  ...(intel?.providerBreakdown || []).map((p) => ({
                    value: p.providerId,
                    label: p.providerName,
                    badge: p.activeClientsCount,
                  })),
                ]}
                icon={<Building className="w-3.5 h-3.5" />}
                tooltip="Focus on a specific Cable MSO or Broadband ISP carrier."
              />

              <GlassSelect
                value={agentFilter}
                onChange={(v) => setAgentFilter(v)}
                options={[
                  {
                    value: 'ALL',
                    label: 'All Agents',
                    badge: intel?.agentBreakdown?.length ?? 0,
                  },
                  ...(intel?.agentBreakdown || []).map((ag) => ({
                    value: ag.agentId,
                    label: ag.agentName,
                    badge: ag.receiptsCount,
                  })),
                ]}
                icon={<UserCheck className="w-3.5 h-3.5" />}
                tooltip="Filter Field Collection Agent leaderboard & stats."
              />

              <GlassSelect
                value={paymentMethodFilter}
                onChange={(v) => {
                  setPaymentMethodFilter(v);
                  setLedgerPage(1);
                }}
                options={[
                  {
                    value: 'ALL',
                    label: 'All Payment Modes',
                    badge: curr?.receiptsCount ?? 0,
                  },
                  ...(intel?.paymentMethods || []).map((pm) => ({
                    value: pm.method,
                    label:
                      pm.method === PaymentMethod.BANK
                        ? 'Bank / NEFT'
                        : pm.method === PaymentMethod.CARD
                        ? 'POS / Card'
                        : pm.method,
                    badge: pm.currentCount,
                  })),
                ]}
                icon={<CreditCard className="w-3.5 h-3.5" />}
                tooltip="Filter Cash Book & Payment Ledger entries by collection channel."
              />

              <GlassSelect
                value={ageingBucketFilter}
                onChange={(v) => setAgeingBucketFilter(v)}
                options={[
                  { value: 'ALL', label: 'All Ageing Tiers', badge: overdueList.length },
                  { value: '0_30', label: '0–30 Days', badge: ageing?.current_0_30?.count ?? 0 },
                  { value: '31_60', label: '31–60 Days', badge: ageing?.days_31_60?.count ?? 0 },
                  { value: '61_90', label: '61–90 Days', badge: ageing?.days_61_90?.count ?? 0 },
                  { value: '90_PLUS', label: '90+ Critical', badge: ageing?.days_90_plus?.count ?? 0 },
                ]}
                icon={<AlertTriangle className="w-3.5 h-3.5" />}
                tooltip="Filter Overdue Accounts table by overdue severity bucket."
                align="right"
              />
            </div>
          )}

          {/* Active Filters Chips Strip */}
          {activeFiltersCount > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-white/10 text-[11px]">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-1">
                Active:
              </span>
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30 font-semibold cursor-pointer"
                >
                  <span>Search: &ldquo;{searchQuery.trim()}&rdquo;</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {serviceFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setServiceFilter('ALL')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 font-semibold cursor-pointer"
                >
                  <span>Service: {serviceFilter}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {providerFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setProviderFilter('ALL')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30 font-semibold cursor-pointer"
                >
                  <span>
                    Provider:{' '}
                    {intel?.providerBreakdown?.find((p) => p.providerId === providerFilter)
                      ?.providerName || providerFilter}
                  </span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {agentFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setAgentFilter('ALL')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 font-semibold cursor-pointer"
                >
                  <span>
                    Agent:{' '}
                    {intel?.agentBreakdown?.find((a) => a.agentId === agentFilter)?.agentName ||
                      agentFilter}
                  </span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {paymentMethodFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setPaymentMethodFilter('ALL')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-500/15 text-teal-600 dark:text-teal-300 border border-teal-500/30 font-semibold cursor-pointer"
                >
                  <span>Mode: {paymentMethodFilter}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {ageingBucketFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setAgeingBucketFilter('ALL')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 font-semibold cursor-pointer"
                >
                  <span>Ageing: {ageingBucketFilter.replace('_', '–')}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {entryTypeFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setEntryTypeFilter('ALL')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30 font-semibold cursor-pointer"
                >
                  <span>Ledger: {entryTypeFilter}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {walletDirectionFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setWalletDirectionFilter('ALL')}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30 font-semibold cursor-pointer"
                >
                  <span>Wallet: {walletDirectionFilter}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* ─── 5 Executive KPI Cards with Distinct Semantic Coloring & Icon Wells ─── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          {/* Card 1: Total Billed */}
          <div className="p-4 sm:p-5 rounded-3xl glass-card border-t-2 border-t-cyan-500/60 bg-gradient-to-br from-cyan-500/[0.06] via-transparent to-transparent flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Tooltip
                  content="Total Billed Module: Shows total subscription invoice charges generated in the selected period (MonthlyDues in Monthly/Yearly scope, Ledger CHARGE debits in Daily scope)."
                  className={TOOLTIP_CLASS}
                >
                  <span className="text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 truncate cursor-help">
                    Total Billed
                  </span>
                </Tooltip>
                <InfoBadge tip="Total subscription invoice charges generated in the selected period (MonthlyDues in Monthly/Yearly view, Ledger CHARGE debits in Daily view). Includes comparison vs prior period." />
              </div>
              <div className="w-7 h-7 rounded-xl glass-icon-circle flex items-center justify-center text-cyan-500 shrink-0">
                <BarChart3 className="w-3.5 h-3.5" />
              </div>
            </div>
            <div>
              <Tooltip
                content="Gross subscription amount invoiced during the active audit period before waivers or adjustments."
                className={TOOLTIP_CLASS}
              >
                <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-[#F8FAFC] cursor-help inline-block font-mono">
                  <Money amountMinor={curr?.billedMinor ?? 0} />
                </div>
              </Tooltip>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                {deltas && (
                  <DeltaPill
                    deltaMinor={deltas.billedDeltaMinor}
                    deltaPercent={deltas.billedDeltaPercent}
                    tooltip={`Change in billed revenue vs ${prev?.label || 'previous period'} (${formatMinor(prev?.billedMinor ?? 0)}).`}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Card 2: Realized Revenue */}
          <div className="p-4 sm:p-5 rounded-3xl glass-card border-t-2 border-t-emerald-500/60 bg-gradient-to-br from-emerald-500/[0.06] via-transparent to-transparent flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Tooltip
                  content="Realized Collections Module: Shows actual verified cash, UPI, bank, and card payments collected (status = POSTED) in this period plus billing recovery %."
                  className={TOOLTIP_CLASS}
                >
                  <span className="text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 truncate cursor-help">
                    Realized Collections
                  </span>
                </Tooltip>
                <InfoBadge tip="Actual verified cash, UPI, bank, and card payments collected (status = POSTED) within the selected period, along with Recovery % vs billed revenue." />
              </div>
              <div className="w-7 h-7 rounded-xl glass-icon-circle flex items-center justify-center text-emerald-500 shrink-0">
                <TrendingUp className="w-3.5 h-3.5" />
              </div>
            </div>
            <div>
              <Tooltip
                content="Confirmed cash and digital collections received inside this period, compared against the previous period."
                className={TOOLTIP_CLASS}
              >
                <div className="text-lg sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 cursor-help inline-block font-mono">
                  <Money amountMinor={curr?.collectedMinor ?? 0} />
                </div>
              </Tooltip>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  {curr?.collectionRatePercentage ?? 0}% Recovery • {curr?.receiptsCount ?? 0} receipts
                </span>
                {deltas && (
                  <DeltaPill
                    deltaMinor={deltas.collectedDeltaMinor}
                    deltaPercent={deltas.collectedDeltaPercent}
                    tooltip={`Collection gain/drop compared to ${prev?.label || 'previous period'} (${formatMinor(prev?.collectedMinor ?? 0)}).`}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Card 3: Net Cash Gain & Advance Wallet Float */}
          <div className="p-4 sm:p-5 rounded-3xl glass-card border-t-2 border-t-indigo-500/60 bg-gradient-to-br from-indigo-500/[0.06] via-transparent to-transparent flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Tooltip
                  content="Net Realized & Wallet Float Module: Shows net verified cash after subtracting voided reversals, plus total prepaid advance credit currently held in client wallets."
                  className={TOOLTIP_CLASS}
                >
                  <span className="text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 truncate cursor-help">
                    Net Realized &amp; Wallet
                  </span>
                </Tooltip>
                <InfoBadge tip="Net Realized Cash = Verified Collections minus Voided Payment Reversals in this period. Advance Float shows total prepaid wallet credit currently held across all client accounts." />
              </div>
              <div className="w-7 h-7 rounded-xl glass-icon-circle flex items-center justify-center text-indigo-400 shrink-0">
                <Wallet className="w-3.5 h-3.5" />
              </div>
            </div>
            <Tooltip
              content="Primary value = Verified Collections minus Voided Receipts. Subtext = Prepaid client wallet float stored for upcoming bills."
              className={TOOLTIP_CLASS}
            >
              <div className="cursor-help">
                <div className="text-lg sm:text-2xl font-black text-cyan-600 dark:text-cyan-400 font-mono">
                  <Money amountMinor={pnl?.netCashRealizedMinor ?? 0} />
                </div>
                <p className="text-[10px] sm:text-[11px] text-indigo-500 dark:text-indigo-300 font-semibold mt-1 truncate">
                  Wallet Float: {formatMinor(pnl?.walletAdvanceFloatMinor ?? 0)} ({portfolio?.walletClientsCount ?? 0} clients)
                </p>
              </div>
            </Tooltip>
          </div>

          {/* Card 4: Waivers, Voids & Paused Loss */}
          <div className="p-4 sm:p-5 rounded-3xl glass-card border-t-2 border-t-rose-500/60 bg-gradient-to-br from-rose-500/[0.06] via-transparent to-transparent flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Tooltip
                  content="Waivers, Voids & Paused Loss Module: Tracks revenue conceded or reversed (Waivers + Voided Receipts + Suspension adjustments) and paused monthly tariff on suspended lines."
                  className={TOOLTIP_CLASS}
                >
                  <span className="text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 truncate cursor-help">
                    Waivers, Voids &amp; Paused
                  </span>
                </Tooltip>
                <InfoBadge tip="Total revenue conceded or reversed in this period: Fee Waivers granted + Voided/Reversed receipts + Suspension billing-stopped adjustments. Subtext shows monthly MRR currently paused on suspended lines." />
              </div>
              <div className="w-7 h-7 rounded-xl glass-icon-circle flex items-center justify-center text-rose-500 shrink-0">
                <PauseCircle className="w-3.5 h-3.5" />
              </div>
            </div>
            <Tooltip
              content="Primary value = Total concessions, reversals, and billing adjustments in period. Subtext = Monthly subscription value currently paused on suspended clients."
              className={TOOLTIP_CLASS}
            >
              <div className="cursor-help">
                <div className="text-lg sm:text-2xl font-black text-rose-500 font-mono">
                  <Money amountMinor={totalLossAndConcessionMinor} />
                </div>
                <p className="text-[10px] sm:text-[11px] text-rose-400/90 dark:text-rose-300/80 font-semibold mt-1 truncate">
                  Paused MRR: {formatMinor(pnl?.suspensionPausedMonthlyMinor ?? 0)} ({pnl?.suspendedAccountsCount ?? 0} suspended)
                </p>
              </div>
            </Tooltip>
          </div>

          {/* Card 5: Pending Receivables */}
          <div className="p-4 sm:p-5 rounded-3xl glass-card border-t-2 border-t-amber-500/60 bg-gradient-to-br from-amber-500/[0.06] via-transparent to-transparent flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Tooltip
                  content="Outstanding Pending Module: Shows live unpaid dues across all client accounts right now, plus uncollected dues belonging specifically to the selected period."
                  className={TOOLTIP_CLASS}
                >
                  <span className="text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 truncate cursor-help">
                    Outstanding Pending
                  </span>
                </Tooltip>
                <InfoBadge tip="Total unpaid dues across all client accounts right now (live portfolio balance), plus period-specific pending amount and number of pending accounts." />
              </div>
              <div className="w-7 h-7 rounded-xl glass-icon-circle flex items-center justify-center text-amber-500 shrink-0">
                <AlertTriangle className="w-3.5 h-3.5" />
              </div>
            </div>
            <Tooltip
              content="Primary value = Total unpaid balance across the entire client database. Subtext = Pending accounts count and uncollected dues within this period."
              className={TOOLTIP_CLASS}
            >
              <div className="cursor-help">
                <div className="text-lg sm:text-2xl font-black text-amber-600 dark:text-amber-300 font-mono">
                  <Money amountMinor={pnl?.pendingReceivablesMinor ?? 0} />
                </div>
                <p className="text-[10px] sm:text-[11px] text-amber-600 dark:text-amber-300 font-semibold mt-1 truncate">
                  {portfolio?.pendingClientsCount ?? ageing?.totalOverdueClients ?? 0} pending •{' '}
                  {formatMinor(curr?.outstandingPendingMinor ?? 0)} this period
                </p>
              </div>
            </Tooltip>
          </div>
        </div>

        {/* ─── Report Section Tabs ─── */}
        <div className="rounded-3xl glass-panel p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-slate-200/80 dark:border-white/10 pb-3">
            {(
              [
                {
                  id: 'OVERVIEW',
                  label: 'Overview & P&L Audit',
                  count: undefined,
                  badgeClass: 'bg-cyan-500/20 text-cyan-400',
                  tip: 'Full Revenue, Net Gain, Loss/Waiver/Void/Suspension Leakage statement, Period vs Previous Period comparison table, and Service/Provider breakdowns.',
                },
                {
                  id: 'CLIENTS_AGENTS',
                  label: 'Clients & Agents',
                  count: portfolio?.totalClients ?? 0,
                  badgeClass: 'bg-emerald-500/20 text-emerald-400',
                  tip: 'Complete Client status portfolio (Active, Temp/Perm Suspended, Auto-Schedule vs Manual, Agent vs Online, Settled/Pending/Wallet), Suspended impact list, and Agent performance.',
                },
                {
                  id: 'YOY_TREND',
                  label: `12-Month YoY (${selectedYear})`,
                  count: undefined,
                  badgeClass: 'bg-indigo-500/20 text-indigo-300',
                  tip: `Month-by-month billing, collections, waivers, pending dues, and recovery % for ${selectedYear} cross-matched side-by-side with ${selectedYear - 1}.`,
                },
                {
                  id: 'LEDGER',
                  label: 'General Ledger',
                  count: filteredLedger.length,
                  badgeClass: 'bg-cyan-500/20 text-cyan-300',
                  tip: 'Append-only double-entry financial ledger showing every CHARGE, PAYMENT, WALLET_IN/OUT, WAIVER, ADJUSTMENT, and REVERSAL in the period.',
                },
                {
                  id: 'CASHBOOK',
                  label: 'Cash Book & Modes',
                  count: curr?.receiptsCount ?? cashBook?.totalReceiptsCount ?? 0,
                  badgeClass: 'bg-teal-500/20 text-teal-300',
                  tip: 'Cash, UPI, Bank Transfer, Card, and Other totals compared against the prior period plus daily receipts breakdown.',
                },
                {
                  id: 'WALLET',
                  label: 'Wallet & Advances',
                  count: filteredWallet.length,
                  badgeClass: 'bg-purple-500/20 text-purple-300',
                  tip: 'Advance credit top-ups (IN), excess overpayment credits, and automatic bill deductions (OUT) across client wallets.',
                },
                {
                  id: 'AGEING',
                  label: 'Ageing Risk',
                  count: filteredOverdueList.length,
                  badgeClass: 'bg-amber-500/20 text-amber-300',
                  tip: 'Overdue receivables segmented into 0-30, 31-60, 61-90, and 90+ days risk buckets with instant WhatsApp follow-up.',
                },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <Tooltip key={tab.id} content={tab.tip} className={TOOLTIP_CLASS}>
                  <button
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`shrink-0 px-3.5 py-2 text-xs font-bold rounded-full transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                      isActive
                        ? 'glass-pill-active'
                        : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/[0.05] border border-transparent hover:border-white/10'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-black ${
                          isActive
                            ? 'bg-slate-950/25 text-white'
                            : tab.badgeClass
                        }`}
                      >
                        {tab.count}
                      </span>
                    )}
                  </button>
                </Tooltip>
              );
            })}
          </div>

          {activeTab === 'LEDGER' && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {[
                {
                  key: 'ALL',
                  activeClass: 'bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border-cyan-500/40',
                  tip: 'Show all ledger transaction types',
                },
                {
                  key: 'CHARGE',
                  activeClass: 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border-indigo-500/40',
                  tip: 'Monthly subscription billing charges debited to client accounts',
                },
                {
                  key: 'PAYMENT',
                  activeClass: 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border-emerald-500/40',
                  tip: 'Verified Cash/UPI/Bank/Card payments credited',
                },
                {
                  key: 'WALLET_IN',
                  activeClass: 'bg-teal-500/20 text-teal-600 dark:text-teal-300 border-teal-500/40',
                  tip: 'Advance top-ups or excess payment amounts added to client wallet',
                },
                {
                  key: 'WALLET_OUT',
                  activeClass: 'bg-sky-500/20 text-sky-600 dark:text-sky-300 border-sky-500/40',
                  tip: 'Stored wallet credits automatically applied toward bills',
                },
                {
                  key: 'WAIVER',
                  activeClass: 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border-amber-500/40',
                  tip: 'Fee discounts or overdue amounts waived by Super Admin',
                },
                {
                  key: 'ADJUSTMENT',
                  activeClass: 'bg-purple-500/20 text-purple-600 dark:text-purple-300 border-purple-500/40',
                  tip: 'Billing adjustments such as stopped dues upon suspension',
                },
                {
                  key: 'REVERSAL',
                  activeClass: 'bg-rose-500/20 text-rose-500 border-rose-500/40',
                  tip: 'Reversed or voided payment entries',
                },
              ].map((t) => (
                <Tooltip key={t.key} content={t.tip} className={TOOLTIP_CLASS}>
                  <button
                    type="button"
                    onClick={() => {
                      setEntryTypeFilter(t.key);
                      setLedgerPage(1);
                    }}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold transition cursor-pointer border inline-flex items-center gap-1.5 ${
                      entryTypeFilter === t.key
                        ? t.activeClass
                        : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>{t.key}</span>
                    <span className="text-[10px] font-mono opacity-80">
                      ({ledgerTypeCounts[t.key] ?? 0})
                    </span>
                  </button>
                </Tooltip>
              ))}
            </div>
          )}

          {activeTab === 'WALLET' && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {(
                [
                  {
                    id: 'ALL',
                    label: `All Movements (${walletCounts.all})`,
                    activeClass: 'bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border-cyan-500/40',
                    tip: 'Show all wallet credit and debit transactions',
                  },
                  {
                    id: 'IN',
                    label: `Credits In (+) (${walletCounts.inCount})`,
                    activeClass: 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/40',
                    tip: 'Advance deposits and excess collection overpayments added to wallets',
                  },
                  {
                    id: 'OUT',
                    label: `Applied Out (-) (${walletCounts.outCount})`,
                    activeClass: 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border-indigo-500/40',
                    tip: 'Wallet credits deducted to pay monthly subscription bills',
                  },
                ] as const
              ).map((opt) => (
                <Tooltip key={opt.id} content={opt.tip} className={TOOLTIP_CLASS}>
                  <button
                    type="button"
                    onClick={() => {
                      setWalletDirectionFilter(opt.id);
                      setWalletPage(1);
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer border ${
                      walletDirectionFilter === opt.id
                        ? opt.activeClass
                        : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                </Tooltip>
              ))}
            </div>
          )}
        </div>

        {/* ─── TAB 1: OVERVIEW, P&L STATEMENT & PERIOD CROSS-MATCH ─── */}
        {activeTab === 'OVERVIEW' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Card A: Revenue, Gain, Loss & Risk P&L Statement */}
              <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-white/10">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl glass-icon-circle flex items-center justify-center text-emerald-500">
                      <Scale className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Tooltip
                          content="Revenue, Gain & Leakage Statement Section: Explains exact cash gains, advance wallet liabilities, fee waivers, voided reversals, suspended billing pause impact, and 61+/90+ days bad-debt risk."
                          className={TOOLTIP_CLASS}
                        >
                          <span className="cursor-help">Revenue, Gain &amp; Leakage Statement</span>
                        </Tooltip>
                        <InfoBadge tip="Complete financial breakdown for the active period separating Gains (realized collections, advance float, period growth) from Losses/Leakage (waivers, voided receipts, paused suspension MRR, and bad-debt risk)." />
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {curr?.label || 'Current Period'} financial position &amp; leakage audit
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  {/* Gains & Realized Revenue */}
                  <div className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 pt-1">
                    Revenue &amp; Realized Gains
                  </div>
                  {[
                    {
                      label: 'Gross Subscription Billed',
                      val: pnl?.grossBilledMinor ?? 0,
                      tone: 'text-slate-900 dark:text-white',
                      tip: 'Total subscription invoices generated during this period.',
                    },
                    {
                      label: 'Realized Cash & Digital Receipts',
                      val: pnl?.realizedCollectionsMinor ?? 0,
                      tone: 'text-emerald-600 dark:text-emerald-400',
                      tip: 'Total POSTED cash, UPI, bank, and card collections verified in this period.',
                    },
                    {
                      label: 'Net Realized Cash (After Voids)',
                      val: pnl?.netCashRealizedMinor ?? 0,
                      tone: 'text-cyan-600 dark:text-cyan-400',
                      tip: 'Verified collections minus any voided/reversed receipts inside this period.',
                    },
                    {
                      label: 'Prepaid Client Wallet Float Held',
                      val: pnl?.walletAdvanceFloatMinor ?? 0,
                      tone: 'text-indigo-500 dark:text-indigo-300',
                      tip: 'Live cumulative advance balance currently stored in client wallets (automatically settles upcoming bills).',
                    },
                  ].map((row) => (
                    <Tooltip key={row.label} content={row.tip} className={TOOLTIP_CLASS}>
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-100/60 dark:bg-white/[0.03] hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition cursor-help">
                        <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
                          <span>{row.label}</span>
                        </span>
                        <span className={`font-mono font-bold ${row.tone}`}>{formatMinor(row.val)}</span>
                      </div>
                    </Tooltip>
                  ))}

                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-100/60 dark:bg-white/[0.03]">
                    <Tooltip
                      content={`Period Collection Gain / Variance: Net increase or decrease in collected receipts compared to ${prev?.label || 'previous period'}.`}
                      className={TOOLTIP_CLASS}
                    >
                      <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold cursor-help">
                        <span>Period Collection Gain / Variance</span>
                      </span>
                    </Tooltip>
                    <DeltaPill
                      deltaMinor={pnl?.collectionSurplusVsPrevPeriodMinor ?? 0}
                      deltaPercent={pnl?.collectionSurplusVsPrevPeriodPercent ?? 0}
                      tooltip={`Compared to ${prev?.label || 'prior period'}: ${formatMinor(prev?.collectedMinor ?? 0)}`}
                    />
                  </div>

                  {/* Losses, Concessions, Paused & Pending Risk */}
                  <div className="text-[10px] font-black uppercase tracking-wider text-rose-500 pt-3">
                    Concessions, Reversals &amp; Revenue Exposure
                  </div>
                  {[
                    {
                      label: 'Waivers & Discounts Granted',
                      val: pnl?.waiversGrantedMinor ?? 0,
                      tone: 'text-amber-600 dark:text-amber-300',
                      tip: 'Subscription amounts waived/written off by Super Admin during this period.',
                    },
                    {
                      label: `Voided / Reversed Receipts (${pnl?.voidedReceiptsCount ?? 0})`,
                      val: pnl?.voidedReversalsMinor ?? 0,
                      tone: 'text-rose-500',
                      tip: 'Previously posted receipts that were voided or reversed for correction.',
                    },
                    {
                      label: `Billing Paused on Suspensions (${pnl?.suspendedAccountsCount ?? 0} clients)`,
                      val: pnl?.suspensionPausedMonthlyMinor ?? 0,
                      tone: 'text-amber-500',
                      tip: 'Monthly recurring tariff currently unbilled because accounts are temporarily or permanently suspended. Ledger adjustments reversed in period: ' + formatMinor(pnl?.billingStoppedAdjustmentsMinor ?? 0),
                    },
                    {
                      label: '61+ Days Overdue Exposure (90+d Risk)',
                      val: pnl?.overdue61PlusExposureMinor ?? 0,
                      tone: 'text-rose-500',
                      tip: `Total unpaid dues aged 61+ days across accounts. High-risk 90+ days bucket alone accounts for ${formatMinor(pnl?.critical90PlusExposureMinor ?? 0)}.`,
                    },
                    {
                      label: 'Total Live Pending Receivables',
                      val: pnl?.pendingReceivablesMinor ?? 0,
                      tone: 'text-amber-600 dark:text-amber-300',
                      tip: 'Total unpaid balance across all active & temporarily suspended client accounts.',
                    },
                  ].map((row) => (
                    <Tooltip key={row.label} content={row.tip} className={TOOLTIP_CLASS}>
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-100/60 dark:bg-white/[0.03] hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition cursor-help">
                        <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
                          <span>{row.label}</span>
                        </span>
                        <span className={`font-mono font-bold ${row.tone}`}>{formatMinor(row.val)}</span>
                      </div>
                    </Tooltip>
                  ))}
                </div>
              </div>

              {/* Card B: Cross-Matched Period vs Previous Period Comparison */}
              <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-white/10">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl glass-icon-circle flex items-center justify-center text-indigo-500">
                      <ArrowRightLeft className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Tooltip
                          content="Cross-Period Performance Match Section: Side-by-side comparison of Billed Revenue, Collections, Waivers, Voids, Wallet Deposits, Recovery %, and Receipt Volume against the immediately preceding period."
                          className={TOOLTIP_CLASS}
                        >
                          <span className="cursor-help">Cross-Period Performance Match</span>
                        </Tooltip>
                        <InfoBadge tip="Side-by-side comparison of every financial metric between the selected period and its immediate predecessor (Today vs Yesterday, This Month vs Last Month, or FY vs Prior FY)." />
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {curr?.label || 'Current'} vs {prev?.label || 'Previous'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-slate-200/80 dark:border-white/10 text-[10px] uppercase text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2.5 pr-2">
                          <Tooltip content="Financial audit dimension being compared across consecutive time periods.">
                            <span className="cursor-help">Metric</span>
                          </Tooltip>
                        </th>
                        <th className="py-2.5 px-2 text-right">
                          <Tooltip content={`Recorded value during active period (${curr?.label || 'Current'}).`}>
                            <span className="cursor-help">{curr?.label || 'Current'}</span>
                          </Tooltip>
                        </th>
                        <th className="py-2.5 px-2 text-right">
                          <Tooltip content={`Baseline value from immediately preceding period (${prev?.label || 'Previous'}).`}>
                            <span className="cursor-help">{prev?.label || 'Previous'}</span>
                          </Tooltip>
                        </th>
                        <th className="py-2.5 pl-2 text-right">
                          <Tooltip content="Absolute INR and percentage change from Previous to Current period.">
                            <span className="cursor-help">Variance</span>
                          </Tooltip>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5">
                      {[
                        {
                          name: 'Billed Revenue',
                          tip: 'Total subscription billing charges raised.',
                          c: formatMinor(curr?.billedMinor ?? 0),
                          p: formatMinor(prev?.billedMinor ?? 0),
                          delta: deltas?.billedDeltaMinor ?? 0,
                          pct: deltas?.billedDeltaPercent ?? 0,
                          goodUp: true,
                        },
                        {
                          name: 'Collected Receipts',
                          tip: 'Confirmed POSTED payments collected.',
                          c: formatMinor(curr?.collectedMinor ?? 0),
                          p: formatMinor(prev?.collectedMinor ?? 0),
                          delta: deltas?.collectedDeltaMinor ?? 0,
                          pct: deltas?.collectedDeltaPercent ?? 0,
                          goodUp: true,
                        },
                        {
                          name: 'Fee Waivers',
                          tip: 'Total concessions/waivers granted.',
                          c: formatMinor(curr?.waivedMinor ?? 0),
                          p: formatMinor(prev?.waivedMinor ?? 0),
                          delta: deltas?.waivedDeltaMinor ?? 0,
                          pct: null,
                          goodUp: false,
                        },
                        {
                          name: 'Voided Payments',
                          tip: 'Reversed or cancelled receipt value.',
                          c: formatMinor(curr?.voidedMinor ?? 0),
                          p: formatMinor(prev?.voidedMinor ?? 0),
                          delta: deltas?.voidedDeltaMinor ?? 0,
                          pct: null,
                          goodUp: false,
                        },
                        {
                          name: 'Wallet Credits In',
                          tip: 'Advance deposits and excess payments stored to wallet.',
                          c: formatMinor(curr?.walletInflowMinor ?? 0),
                          p: formatMinor(prev?.walletInflowMinor ?? 0),
                          delta: deltas?.walletInflowDeltaMinor ?? 0,
                          pct: null,
                          goodUp: true,
                        },
                      ].map((row) => (
                        <tr key={row.name} className="hover:bg-slate-200/30 dark:hover:bg-white/[0.03]">
                          <td className="py-2.5 pr-2 font-semibold text-slate-700 dark:text-slate-200">
                            <Tooltip content={row.tip} className={TOOLTIP_CLASS}>
                              <span className="inline-flex items-center gap-1 cursor-help">
                                <span>{row.name}</span>
                              </span>
                            </Tooltip>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono font-bold text-slate-900 dark:text-white">
                            {row.c}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-slate-500">
                            {row.p}
                          </td>
                          <td className="py-2.5 pl-2 text-right">
                            <DeltaPill
                              deltaMinor={row.delta}
                              deltaPercent={row.pct}
                              positiveIsGood={row.goodUp}
                              tooltip={`Exact change between ${curr?.label} and ${prev?.label}.`}
                            />
                          </td>
                        </tr>
                      ))}

                      <tr className="hover:bg-slate-200/30 dark:hover:bg-white/[0.03]">
                        <td className="py-2.5 pr-2 font-semibold text-slate-700 dark:text-slate-200">
                          <Tooltip
                            content="Percentage of billed dues settled via payments + waivers in the period."
                            className={TOOLTIP_CLASS}
                          >
                            <span className="inline-flex items-center gap-1 cursor-help">
                              <span>Recovery Rate %</span>
                            </span>
                          </Tooltip>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-500">
                          {curr?.collectionRatePercentage ?? 0}%
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-slate-500">
                          {prev?.collectionRatePercentage ?? 0}%
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-xs font-bold">
                          <Tooltip
                            content="Change in recovery percentage points between Current and Previous period."
                            className={TOOLTIP_CLASS}
                          >
                            <span
                              className={`cursor-help ${
                                (deltas?.rateDeltaPoints ?? 0) >= 0
                                  ? 'text-emerald-500'
                                  : 'text-rose-500'
                              }`}
                            >
                              {(deltas?.rateDeltaPoints ?? 0) > 0 ? '+' : ''}
                              {deltas?.rateDeltaPoints ?? 0} pts
                            </span>
                          </Tooltip>
                        </td>
                      </tr>

                      <tr className="hover:bg-slate-200/30 dark:hover:bg-white/[0.03]">
                        <td className="py-2.5 pr-2 font-semibold text-slate-700 dark:text-slate-200">
                          <Tooltip
                            content="Total count of POSTED receipt transactions collected in the period."
                            className={TOOLTIP_CLASS}
                          >
                            <span className="inline-flex items-center gap-1 cursor-help">
                              <span>Verified Receipts</span>
                            </span>
                          </Tooltip>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-cyan-500">
                          {curr?.receiptsCount ?? 0}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-slate-500">
                          {prev?.receiptsCount ?? 0}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-xs font-bold text-slate-400">
                          <Tooltip
                            content="Change in verified payment transaction volume vs previous period."
                            className={TOOLTIP_CLASS}
                          >
                            <span className="cursor-help">
                              {(deltas?.receiptsDeltaCount ?? 0) > 0 ? '+' : ''}
                              {deltas?.receiptsDeltaCount ?? 0} tx
                            </span>
                          </Tooltip>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Service & Provider Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Tooltip
                      content="Revenue by Service Line Section: Displays subscriber counts (active vs paused), Monthly Recurring Revenue (MRR), and period billed charges segmented across Cable TV, Broadband Internet, and Both Bundles."
                      className={TOOLTIP_CLASS}
                    >
                      <span className="inline-flex items-center gap-1.5 cursor-help">
                        <Layers className="w-4 h-4 text-cyan-500" />
                        <span>Revenue by Service Line</span>
                      </span>
                    </Tooltip>
                    <InfoBadge tip="Breakdown of active vs suspended subscribers, monthly recurring value (MRR), and billed dues across Cable TV, Broadband Internet, and Combo Bundles." />
                  </h3>
                </div>
                <div className="space-y-3">
                  {filteredServices.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No service lines match the active filter criteria.
                    </div>
                  ) : (
                    filteredServices.map((svc) => (
                      <Tooltip
                        key={svc.serviceType}
                        content={`${svc.label}: ${svc.activeClientsCount} active lines and ${svc.suspendedClientsCount} suspended lines. Monthly Recurring Potential: ${formatMinor(svc.monthlyPotentialMinor)}, Billed in selected period: ${formatMinor(svc.billedMinor)}. Click to filter by this service.`}
                        className={TOOLTIP_CLASS}
                      >
                        <div
                          onClick={() =>
                            setServiceFilter((prevS) =>
                              prevS === svc.serviceType ? 'ALL' : svc.serviceType
                            )
                          }
                          className={`p-3.5 rounded-2xl glass-card flex items-center justify-between gap-3 cursor-pointer transition ${
                            serviceFilter === svc.serviceType
                              ? 'ring-2 ring-cyan-400/60 bg-cyan-500/10'
                              : ''
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl glass-icon-circle flex items-center justify-center text-cyan-500 shrink-0">
                              {svc.serviceType === ServiceType.CABLE_TV ? (
                                <Tv className="w-4 h-4" />
                              ) : svc.serviceType === ServiceType.INTERNET ? (
                                <Wifi className="w-4 h-4" />
                              ) : (
                                <Zap className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-xs text-slate-900 dark:text-white truncate">
                                {svc.label}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {svc.activeClientsCount} active • {svc.suspendedClientsCount} suspended
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-black text-slate-900 dark:text-white">
                              {formatMinor(svc.monthlyPotentialMinor)}
                              <span className="text-[10px] font-medium text-slate-400"> /mo MRR</span>
                            </div>
                            <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-semibold">
                              Billed: {formatMinor(svc.billedMinor)}
                            </div>
                          </div>
                        </div>
                      </Tooltip>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Tooltip
                      content="Revenue by Provider / Carrier Section: Groups subscriptions by MSO / Broadband ISP provider (e.g., Asianet, KFON, RailWire) showing active vs paused lines and monthly tariff share."
                      className={TOOLTIP_CLASS}
                    >
                      <span className="inline-flex items-center gap-1.5 cursor-help">
                        <Building className="w-4 h-4 text-indigo-500" />
                        <span>Revenue by Provider / Carrier</span>
                      </span>
                    </Tooltip>
                    <InfoBadge tip="Active vs suspended subscription counts and monthly tariff contribution grouped by each MSO / Broadband ISP provider." />
                  </h3>
                </div>
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {filteredProviders.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      No provider subscriptions match the active filter criteria.
                    </div>
                  ) : (
                    filteredProviders.map((p) => (
                      <Tooltip
                        key={p.providerId}
                        content={`${p.providerName} (${p.serviceType}): ${p.activeClientsCount} active subscriptions, ${p.suspendedClientsCount} paused. Monthly tariff contribution: ${formatMinor(p.monthlyValueMinor)}. Click to filter by this provider.`}
                        className={TOOLTIP_CLASS}
                      >
                        <div
                          onClick={() =>
                            setProviderFilter((prevP) =>
                              prevP === p.providerId ? 'ALL' : p.providerId
                            )
                          }
                          className={`p-3 rounded-2xl flex items-center justify-between text-xs gap-2 transition cursor-pointer ${
                            providerFilter === p.providerId
                              ? 'bg-indigo-500/15 border border-indigo-400/50'
                              : 'bg-slate-100/60 dark:bg-white/[0.03] hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate">
                              {p.providerName}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {p.serviceType} • {p.activeClientsCount} active • {p.suspendedClientsCount} paused
                            </div>
                          </div>
                          <div className="font-mono font-bold text-cyan-600 dark:text-cyan-300 shrink-0">
                            {formatMinor(p.monthlyValueMinor)}/mo
                          </div>
                        </div>
                      </Tooltip>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── TAB 2: CLIENTS, SUSPENSIONS & FIELD AGENT ANALYTICS ─── */}
        {activeTab === 'CLIENTS_AGENTS' && (
          <div className="space-y-6">
            {/* Client Portfolio Status Matrix */}
            <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-white/10">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Tooltip
                    content="Client Portfolio Status Section: Shows exact subscriber counts across Active lines, Temporary Suspensions (Auto-Scheduled vs Manual), Permanently Barred lines, Collection Mode split, Settled vs Pending accounts, and Wallet holders."
                    className={TOOLTIP_CLASS}
                  >
                    <span className="inline-flex items-center gap-1.5 cursor-help">
                      <Users className="w-4 h-4 text-cyan-500" />
                      <span>Client Portfolio Status &amp; Billing Coverage</span>
                    </span>
                  </Tooltip>
                  <InfoBadge tip="Live breakdown of every registered client account across Active, Temporary Suspended (Auto-Scheduled vs Manual), Permanently Barred, Online vs Agent mode, Settled vs Pending, and Wallet holders." />
                </h3>
                <Tooltip
                  content="Total Monthly Recurring Revenue generated by currently active (non-suspended) subscribers."
                  className={TOOLTIP_CLASS}
                >
                  <span className="text-xs font-bold text-cyan-600 dark:text-cyan-300 cursor-help">
                    Active MRR: {formatMinor(portfolio?.activeMonthlyRecurringMinor ?? 0)}
                  </span>
                </Tooltip>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                {[
                  {
                    label: 'Total Registered',
                    val: portfolio?.totalClients ?? 0,
                    sub: `${portfolio?.payingClientsInPeriodCount ?? 0} paid in period`,
                    tone: 'text-slate-900 dark:text-white',
                    tip: 'All non-deleted clients currently in the CRM database.',
                  },
                  {
                    label: 'Active Lines',
                    val: portfolio?.activeClients ?? 0,
                    sub: `${formatMinor(portfolio?.activeMonthlyRecurringMinor ?? 0)}/mo MRR`,
                    tone: 'text-emerald-600 dark:text-emerald-400',
                    tip: 'Active billing subscribers included in automated monthly billing.',
                  },
                  {
                    label: 'Temp Suspended',
                    val: portfolio?.suspendedTempClients ?? 0,
                    sub: `${portfolio?.suspendedScheduledAutoCount ?? 0} auto • ${portfolio?.suspendedManualCount ?? 0} manual`,
                    tone: 'text-amber-600 dark:text-amber-300',
                    tip: 'Temporarily paused clients with monthly billing stopped. Auto count shows accounts with a scheduled reactivation date.',
                  },
                  {
                    label: 'Perm Barred',
                    val: portfolio?.suspendedPermClients ?? 0,
                    sub: `${formatMinor(portfolio?.pausedMonthlyRecurringMinor ?? 0)}/mo total paused`,
                    tone: 'text-rose-500',
                    tip: 'Permanently disconnected accounts excluded from billing and overdue reminders.',
                  },
                  {
                    label: 'Pending Dues',
                    val: portfolio?.pendingClientsCount ?? 0,
                    sub: `${portfolio?.settledClientsCount ?? 0} settled accounts`,
                    tone: 'text-amber-600 dark:text-amber-300',
                    tip: 'Accounts currently carrying an unpaid balance > ₹0.00.',
                  },
                  {
                    label: 'Agent / Online Mode',
                    val: `${portfolio?.agentCollectionClients ?? 0} / ${portfolio?.onlineCollectionClients ?? 0}`,
                    sub: `${portfolio?.walletClientsCount ?? 0} holding wallet balance`,
                    tone: 'text-indigo-500 dark:text-indigo-300',
                    tip: 'Split between doorstep Field Agent assigned clients vs Online direct-pay clients.',
                  },
                ].map((c) => (
                  <Tooltip key={c.label} content={c.tip} className={TOOLTIP_CLASS}>
                    <div
                      tabIndex={0}
                      className="p-3.5 rounded-2xl glass-card space-y-1 cursor-help"
                    >
                      <span className="text-[10px] font-bold uppercase text-slate-400 block truncate">
                        {c.label}
                      </span>
                      <div className={`text-lg font-black ${c.tone}`}>{c.val}</div>
                      <span className="text-[10px] text-slate-500 block truncate">{c.sub}</span>
                    </div>
                  </Tooltip>
                ))}
              </div>
            </div>

            {/* Agent Collection Performance & Suspended Roster Impact */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Tooltip
                    content="Field Collection Agent Performance Section: Shows each collector's assigned clients, physical Cash vs Digital receipts gathered in the active period, comparison vs prior period, and pending dues on their roster."
                    className={TOOLTIP_CLASS}
                  >
                    <span className="inline-flex items-center gap-1.5 cursor-help">
                      <UserCheck className="w-4 h-4 text-emerald-500" />
                      <span>Field Collection Agent Performance ({curr?.label})</span>
                    </span>
                  </Tooltip>
                  <InfoBadge tip="Shows each active Collection Agent's assigned portfolio, cash vs digital receipts collected in the selected period, comparison vs the previous period, and pending dues on their roster." />
                </h3>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-slate-200/80 dark:border-white/10 text-[10px] uppercase text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-2.5 pr-2">
                          <Tooltip content="Active field collection agent name.">
                            <span className="cursor-help">Agent</span>
                          </Tooltip>
                        </th>
                        <th className="py-2.5 px-2 text-center">
                          <Tooltip content="Count of active vs suspended client accounts assigned to this collector.">
                            <span className="cursor-help">Assigned</span>
                          </Tooltip>
                        </th>
                        <th className="py-2.5 px-2 text-right">
                          <Tooltip content="Physical Cash vs Digital (UPI, Bank, Card) receipts recorded by this agent in the selected period.">
                            <span className="cursor-help">Cash / Digital</span>
                          </Tooltip>
                        </th>
                        <th className="py-2.5 px-2 text-right">
                          <Tooltip content="Total verified receipts collected in the selected period and comparison vs previous period.">
                            <span className="cursor-help">Collected</span>
                          </Tooltip>
                        </th>
                        <th className="py-2.5 pl-2 text-right">
                          <Tooltip content="Current live unpaid balance across all clients assigned to this agent.">
                            <span className="cursor-help">Portfolio Due</span>
                          </Tooltip>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5">
                      {filteredAgents.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-slate-400">
                            No collection agents match the active filter criteria.
                          </td>
                        </tr>
                      ) : (
                        filteredAgents.map((ag) => (
                          <tr
                            key={ag.agentId}
                            onClick={() =>
                              setAgentFilter((prevA) => (prevA === ag.agentId ? 'ALL' : ag.agentId))
                            }
                            className={`cursor-pointer transition ${
                              agentFilter === ag.agentId
                                ? 'bg-emerald-500/10'
                                : 'hover:bg-slate-200/30 dark:hover:bg-white/[0.03]'
                            }`}
                          >
                            <td className="py-2.5 pr-2">
                              <Tooltip
                                content={`${ag.agentName}: Collected ${formatMinor(ag.collectedMinor)} across ${ag.receiptsCount} receipts (${formatMinor(ag.cashCollectedMinor)} Cash, ${formatMinor(ag.digitalCollectedMinor)} Digital). Previous period: ${formatMinor(ag.prevCollectedMinor)}. Click row to toggle agent filter.`}
                                className={TOOLTIP_CLASS}
                              >
                                <div className="cursor-help">
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {ag.agentName}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    {ag.receiptsCount} receipts • Prev: {formatMinor(ag.prevCollectedMinor)}
                                  </div>
                                </div>
                              </Tooltip>
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono">
                              <span className="text-emerald-500 font-bold">{ag.assignedActiveCount}</span>
                              {ag.assignedSuspendedCount > 0 && (
                                <span className="text-amber-500 ml-1">
                                  (+{ag.assignedSuspendedCount} paused)
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-[11px] text-slate-500">
                              {formatMinor(ag.cashCollectedMinor)} / {formatMinor(ag.digitalCollectedMinor)}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {formatMinor(ag.collectedMinor)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono font-bold text-amber-600 dark:text-amber-300">
                              {formatMinor(ag.assignedPendingMinor)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Tooltip
                      content="Suspended Accounts & Auto-Schedule Watch Section: Lists temporarily and permanently suspended clients whose monthly billing is currently stopped, showing paused monthly tariff and scheduled reactivation deadlines."
                      className={TOOLTIP_CLASS}
                    >
                      <span className="inline-flex items-center gap-1.5 cursor-help">
                        <PauseCircle className="w-4 h-4 text-amber-500" />
                        <span>Suspended Accounts &amp; Auto-Schedule Watch</span>
                      </span>
                    </Tooltip>
                    <InfoBadge tip="Lists all temporarily and permanently suspended clients whose monthly billing is currently stopped, showing their paused monthly tariff and scheduled auto-activation date if configured." />
                  </h3>

                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'ALL', label: 'All' },
                        { id: 'AUTO', label: 'Auto' },
                        { id: 'MANUAL', label: 'Manual' },
                        { id: 'PERMANENT', label: 'Barred' },
                      ] as const
                    ).map((sOpt) => (
                      <button
                        key={sOpt.id}
                        type="button"
                        onClick={() => setSuspensionFilter(sOpt.id)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition cursor-pointer border ${
                          suspensionFilter === sOpt.id
                            ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border-amber-500/40'
                            : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/70 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {sOpt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {filteredSuspended.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      {(portfolio?.suspendedRoster?.length ?? 0) === 0
                        ? 'Zero suspended accounts — 100% of registered lines are active.'
                        : 'No suspended accounts match the selected filter.'}
                    </div>
                  ) : (
                    filteredSuspended.map((sc) => (
                      <Tooltip
                        key={sc.clientId}
                        content={`${sc.name} (${sc.clientCode}): Status = ${sc.status}. Monthly tariff paused: ${formatMinor(sc.monthlyAmountMinor)}/mo.${sc.scheduledUntil ? ` Scheduled auto-activation: ${new Date(sc.scheduledUntil).toLocaleString('en-IN')}.` : ''}${sc.reason ? ` Reason: ${sc.reason}` : ''}`}
                        className={TOOLTIP_CLASS}
                      >
                        <div className="p-3 rounded-2xl bg-amber-500/[0.06] border border-amber-500/20 flex items-center justify-between gap-3 text-xs cursor-help">
                          <div className="min-w-0">
                            <Link
                              href={`/clients/${sc.clientId}`}
                              className="font-bold text-slate-900 dark:text-white hover:text-cyan-400 truncate block"
                            >
                              {sc.name}{' '}
                              <span className="font-mono text-[10px] text-cyan-500">
                                ({sc.clientCode})
                              </span>
                            </Link>
                            <p className="text-[10px] text-slate-500 truncate mt-0.5">
                              {sc.status === ClientStatus.SUSPENDED_PERMANENT
                                ? 'Permanent'
                                : sc.scheduledUntil
                                ? `Auto-Activates ${new Date(sc.scheduledUntil).toLocaleString('en-IN', {
                                    day: '2-digit',
                                    month: 'short',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}`
                                : 'Manual Temporary'}{' '}
                              {sc.reason ? `• ${sc.reason}` : ''}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono font-bold text-amber-600 dark:text-amber-300">
                              {formatMinor(sc.monthlyAmountMinor)}/mo
                            </div>
                            {sc.outstandingBalanceMinor > 0 && (
                              <div className="text-[10px] text-rose-500 font-semibold">
                                Prior Due: {formatMinor(sc.outstandingBalanceMinor)}
                              </div>
                            )}
                          </div>
                        </div>
                      </Tooltip>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── TAB 3: 12-MONTH YEAR-OVER-YEAR CROSS-MATCH ─── */}
        {activeTab === 'YOY_TREND' && (
          <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-white/10">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Tooltip
                    content={`12-Month YoY Cross-Match Section: Compares every calendar month of FY ${selectedYear} (Billed, Collected, Waived, Pending, Recovery %) directly against FY ${selectedYear - 1} collections.`}
                    className={TOOLTIP_CLASS}
                  >
                    <span className="inline-flex items-center gap-1.5 cursor-help">
                      <BarChart3 className="w-4 h-4 text-cyan-500" />
                      <span>
                        12-Month Billing &amp; Collection Cross-Match (FY {selectedYear} vs FY{' '}
                        {selectedYear - 1})
                      </span>
                    </span>
                  </Tooltip>
                  <InfoBadge tip={`Month-by-month audit comparing FY ${selectedYear} billed, collected, waived, and pending dues directly against FY ${selectedYear - 1} collections to spot seasonal growth or leakage.`} />
                </h3>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200/80 dark:border-white/10 text-[10px] uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-3 px-3">
                      <Tooltip content="Calendar billing month (Jan to Dec) for side-by-side Year-over-Year comparison.">
                        <span className="cursor-help">Month</span>
                      </Tooltip>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <Tooltip content={`Total MonthlyDues invoice charges generated in ${selectedYear}.`}>
                        <span className="cursor-help">Billed ({selectedYear})</span>
                      </Tooltip>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <Tooltip content={`Total verified payments collected within that calendar month in ${selectedYear}.`}>
                        <span className="cursor-help">Collected ({selectedYear})</span>
                      </Tooltip>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <Tooltip content={`Total fee waivers/discounts granted on ${selectedYear} monthly dues.`}>
                        <span className="cursor-help">Waived</span>
                      </Tooltip>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <Tooltip content="Remaining uncollected balance for that billing month (Billed - Paid - Waived).">
                        <span className="cursor-help">Pending</span>
                      </Tooltip>
                    </th>
                    <th className="py-3 px-3 text-center">
                      <Tooltip content="Percentage of billed month dues settled via cash/digital payments + waivers.">
                        <span className="cursor-help">Recovery %</span>
                      </Tooltip>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <Tooltip content={`Same calendar month collections from prior year (${selectedYear - 1}) for seasonal benchmarking.`}>
                        <span className="cursor-help">Collected ({selectedYear - 1})</span>
                      </Tooltip>
                    </th>
                    <th className="py-3 px-3 text-right">
                      <Tooltip content={`Net rupee and % change between ${selectedYear} and ${selectedYear - 1} collections for that month.`}>
                        <span className="cursor-help">YoY Variance</span>
                      </Tooltip>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/5">
                  {(intel?.monthlyCrossMatch || []).map((row) => (
                    <tr
                      key={row.month}
                      className="hover:bg-slate-200/40 dark:hover:bg-white/[0.04] transition"
                    >
                      <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                        {row.monthName}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {formatMinor(row.billedMinor)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatMinor(row.collectedMinor)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-purple-500">
                        {row.waivedMinor > 0 ? formatMinor(row.waivedMinor) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-600 dark:text-amber-300">
                        {row.pendingMinor > 0 ? formatMinor(row.pendingMinor) : '₹0.00'}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            row.recoveryPercent >= 90
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : row.billedMinor === 0
                              ? 'bg-slate-200/60 dark:bg-white/10 text-slate-400'
                              : 'bg-amber-500/15 text-amber-500'
                          }`}
                        >
                          {row.recoveryPercent}%
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-500">
                        {formatMinor(row.prevYearCollectedMinor)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <DeltaPill
                          deltaMinor={row.yoyCollectedDeltaMinor}
                          deltaPercent={row.yoyCollectedDeltaPercent}
                          tooltip={`Collections in ${row.monthName} ${selectedYear} vs ${row.monthName} ${selectedYear - 1}.`}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ─── TAB 4: GENERAL LEDGER STATEMENT ─── */}
        {activeTab === 'LEDGER' && (
          <div className="rounded-3xl glass-panel p-5 overflow-hidden space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-white/10">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Tooltip
                  content="General Ledger Section: Immutable append-only financial journal displaying every billing CHARGE, verified PAYMENT, WALLET_IN/OUT deposit/usage, WAIVER, ADJUSTMENT, and REVERSAL in the selected period."
                  className={TOOLTIP_CLASS}
                >
                  <span className="cursor-help">Immutable General Ledger Statement ({curr?.label})</span>
                </Tooltip>
                <InfoBadge tip="Double-entry append-only ledger log showing debits (invoice charges & reversals) vs credits (payments, waivers & wallet adjustments) recorded within the selected period." />
              </h3>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4 rounded-2xl bg-slate-100/60 dark:bg-white/[0.02] border border-slate-200/70 dark:border-white/5">
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                  <Tooltip content="Sum of all invoice charges debited to client accounts in the selected date scope.">
                    <span className="cursor-help">Total Debits (Charges)</span>
                  </Tooltip>
                  <InfoBadge tip="Sum of all invoice charges debited to client accounts in the selected date scope." />
                </div>
                <div className="text-base font-black text-slate-900 dark:text-white mt-0.5 font-mono">
                  {formatMinor(ledgerSummary.totalDebitMinor)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                  <Tooltip content="Sum of all payments, waivers, adjustments, and wallet credits recorded in the selected scope.">
                    <span className="cursor-help">Total Credits &amp; Advances</span>
                  </Tooltip>
                  <InfoBadge tip="Sum of all payments, waivers, adjustments, and wallet credits recorded in the selected scope." />
                </div>
                <div className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
                  {formatMinor(ledgerSummary.totalCreditMinor)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                  <Tooltip content="Debits minus Credits in this ledger slice (positive = net receivable billed; ₹0.00 = fully covered).">
                    <span className="cursor-help">Net Period Balance</span>
                  </Tooltip>
                  <InfoBadge tip="Debits minus Credits in this ledger slice (positive = net receivable billed; ₹0.00 = fully covered)." />
                </div>
                <div className="text-base font-black text-amber-600 dark:text-amber-300 mt-0.5 font-mono">
                  {formatMinor(
                    Math.max(0, ledgerSummary.totalDebitMinor - ledgerSummary.totalCreditMinor)
                  )}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                  <Tooltip content="Count of immutable append-only ledger rows matching the current period filter.">
                    <span className="cursor-help">Entries Loaded</span>
                  </Tooltip>
                  <InfoBadge tip="Count of immutable append-only ledger rows matching the current period filter." />
                </div>
                <div className="text-base font-black text-cyan-600 dark:text-cyan-400 mt-0.5 font-mono">
                  {ledgerEntries.length} verified records
                </div>
              </div>
            </div>

            {isLoading ? (
              <div className="p-16 flex flex-col items-center justify-center gap-3">
                <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
                <p className="text-xs text-slate-500">Loading ledger records...</p>
              </div>
            ) : filteredLedger.length === 0 ? (
              <div className="p-16 text-center text-slate-400">
                No ledger entries in {curr?.label || 'this period'} matching criteria.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-3 px-4">
                          <Tooltip content="Timestamp when the transaction occurred in local timezone.">
                            <span className="cursor-help">Date</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4">
                          <Tooltip content="Client account name and unique CL-XXXXXX code.">
                            <span className="cursor-help">Client</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4">
                          <Tooltip content="Ledger classification: CHARGE, PAYMENT, WAIVER, WALLET_IN/OUT, ADJUSTMENT, or REVERSAL.">
                            <span className="cursor-help">Type</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4">
                          <Tooltip content="Audit narrative and linked receipt number if applicable.">
                            <span className="cursor-help">Description</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4 text-right">
                          <Tooltip content="Receivable charges or reversals debited to the client account.">
                            <span className="cursor-help">Debit (₹)</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4 text-right">
                          <Tooltip content="Payments, waivers, or wallet settlements credited against dues.">
                            <span className="cursor-help">Credit (₹)</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4">
                          <Tooltip content="Staff user account that posted this entry.">
                            <span className="cursor-help">Recorded By</span>
                          </Tooltip>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-medium">
                      {paginatedLedger.map((item) => (
                        <tr
                          key={item._id}
                          className="hover:bg-slate-200/40 dark:hover:bg-white/[0.04] transition"
                        >
                          <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 text-[11px] whitespace-nowrap">
                            {new Date(item.occurredAt || Date.now()).toLocaleDateString('en-IN', {
                              month: 'short',
                              day: '2-digit',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                              {item.clientId?.name || 'System Account'}
                            </div>
                            <div className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400">
                              {item.clientId?.clientCode || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${getLedgerTypeBadgeClass(
                                item.entryType
                              )}`}
                            >
                              {item.entryType}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-700 dark:text-slate-300 max-w-xs truncate" title={item.description}>
                            {item.description}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-slate-200">
                            {item.debitMinor > 0 ? formatMinor(item.debitMinor) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {item.creditMinor > 0 ? formatMinor(item.creditMinor) : '—'}
                          </td>
                          <td className="py-3 px-4 text-slate-500 dark:text-slate-400 text-[11px]">
                            {item.createdBy?.name || 'Super Admin'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  currentPage={ledgerPage}
                  totalItems={filteredLedger.length}
                  pageSize={ledgerPageSize}
                  onPageChange={setLedgerPage}
                  onPageSizeChange={setLedgerPageSize}
                  pageSizeOptions={[10, 25, 50]}
                  itemLabel="ledger entries"
                />
              </>
            )}
          </div>
        )}

        {/* ─── TAB 5: CASH BOOK & PAYMENT MODES AUDIT ─── */}
        {activeTab === 'CASHBOOK' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  method: PaymentMethod.CASH,
                  label: 'Cash Collections',
                  sub: 'Physical currency verified',
                  accent: 'border-t-2 border-t-emerald-500/60',
                  icon: <Banknote className="w-5 h-5 text-emerald-500" />,
                  tip: 'Doorstep and counter cash receipts collected during the selected period vs previous period. Click to filter by Cash.',
                },
                {
                  method: PaymentMethod.UPI,
                  label: 'UPI Payments',
                  sub: 'Instant bank settle via VPA',
                  accent: 'border-t-2 border-t-cyan-500/60',
                  icon: <QrCode className="w-5 h-5 text-cyan-500" />,
                  tip: 'Digital UPI/QR payments reconciled with bank receipts. Click to filter by UPI.',
                },
                {
                  method: PaymentMethod.BANK,
                  label: 'Bank Transfer / NEFT',
                  sub: 'Direct operator settlement',
                  accent: 'border-t-2 border-t-indigo-500/60',
                  icon: <Building className="w-5 h-5 text-indigo-500" />,
                  tip: 'Direct NEFT/IMPS/RTGS transfers posted into client ledgers. Click to filter by Bank.',
                },
                {
                  method: PaymentMethod.CARD,
                  label: 'POS / Card',
                  sub: 'Terminal swipe collections',
                  accent: 'border-t-2 border-t-purple-500/60',
                  icon: <CreditCard className="w-5 h-5 text-purple-500" />,
                  tip: 'Debit/credit card terminal settlements recorded in period. Click to filter by Card.',
                },
              ].map((card) => {
                const mStat = intel?.paymentMethods?.find((m) => m.method === card.method);
                const amount =
                  mStat?.currentMinor ?? cashBook?.methodTotals?.[card.method] ?? 0;
                const isSelected = paymentMethodFilter === card.method;
                return (
                  <Tooltip key={card.method} content={card.tip} className={TOOLTIP_CLASS}>
                    <div
                      tabIndex={0}
                      onClick={() =>
                        setPaymentMethodFilter((prevM) =>
                          prevM === card.method ? 'ALL' : card.method
                        )
                      }
                      className={`p-5 rounded-3xl glass-card ${card.accent} space-y-2 cursor-pointer transition ${
                        isSelected ? 'ring-2 ring-cyan-400/70 bg-cyan-500/[0.08]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {card.icon}
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            {card.label}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400">
                          {mStat?.currentCount ?? 0} tx
                        </span>
                      </div>
                      <div className="text-xl font-black text-slate-900 dark:text-[#F8FAFC] font-mono">
                        <Money amountMinor={amount} />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 font-mono">
                        <span>{card.sub}</span>
                        {mStat && (
                          <span>
                            Prev: {formatMinor(mStat.previousMinor)}
                          </span>
                        )}
                      </div>
                    </div>
                  </Tooltip>
                );
              })}
            </div>

            <div className="rounded-3xl glass-panel p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5">
                  <Tooltip
                    content="Daily Receipts Flow Statement Section: Lists each calendar day with recorded collections, showing transaction counts, Cash vs UPI split, and daily verified inflow."
                    className={TOOLTIP_CLASS}
                  >
                    <span className="cursor-help">Daily Receipts Flow Statement ({curr?.label})</span>
                  </Tooltip>
                  <InfoBadge tip="Day-by-day summary of verified collections, payment method split, and total cash/digital inflow within the selected period." />
                </h3>
                {paymentMethodFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethodFilter('ALL')}
                    className="px-3 py-1 rounded-full text-[11px] font-bold bg-cyan-500/15 text-cyan-500 border border-cyan-500/30 cursor-pointer"
                  >
                    Mode Filter: {paymentMethodFilter} ✕
                  </button>
                )}
              </div>
              <div className="space-y-3">
                {filteredCashDays.length === 0 ? (
                  <div className="p-10 text-center text-slate-400">
                    No collections recorded in {curr?.label || 'this period'} matching active filter.
                  </div>
                ) : (
                  filteredCashDays.map((d) => (
                    <Tooltip
                      key={d.date}
                      content={`${d.date}: ${d.collectionsCount} verified payment receipt(s) totaling ${formatMinor(d.totalCollectedMinor)}.${d.byMethod ? ` Cash: ${formatMinor(d.byMethod.CASH || 0)}, UPI: ${formatMinor(d.byMethod.UPI || 0)}, Bank: ${formatMinor(d.byMethod.BANK || 0)}, Card: ${formatMinor(d.byMethod.CARD || 0)}.` : ''}`}
                      className={TOOLTIP_CLASS}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl glass-card gap-3 cursor-help">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl glass-icon-circle flex items-center justify-center text-cyan-500 shrink-0">
                            <Calendar className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 dark:text-[#F8FAFC] text-sm">
                              {d.date}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              {d.collectionsCount} verified collection transaction
                              {d.collectionsCount > 1 ? 's' : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          {d.byMethod && (
                            <div className="flex items-center gap-2 text-xs">
                              {(d.byMethod.CASH || 0) > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-bold">
                                  Cash: {formatMinor(d.byMethod.CASH)}
                                </span>
                              )}
                              {(d.byMethod.UPI || 0) > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20 text-[10px] font-bold">
                                  UPI: {formatMinor(d.byMethod.UPI)}
                                </span>
                              )}
                            </div>
                          )}
                          <div className="text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 text-base shrink-0">
                            {formatMinor(d.totalCollectedMinor)}
                          </div>
                        </div>
                      </div>
                    </Tooltip>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ─── TAB 6: WALLET & ADVANCE CREDITS AUDIT ─── */}
        {activeTab === 'WALLET' && (
          <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-white/10">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Tooltip
                  content="Wallet & Advance Credits Section: Tracks prepaid deposits and payment overpayments credited to client wallets (IN) vs wallet balances automatically deducted to pay monthly bills (OUT)."
                  className={TOOLTIP_CLASS}
                >
                  <span className="inline-flex items-center gap-1.5 cursor-help">
                    <Wallet className="w-4 h-4 text-indigo-500" />
                    <span>Wallet &amp; Advance Float Statement ({curr?.label})</span>
                  </span>
                </Tooltip>
                <InfoBadge tip="Tracks every prepaid wallet top-up, overpayment credit (IN), and automatic monthly bill deduction (OUT), plus total unspent customer advance float." />
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-100/60 dark:bg-white/[0.02] border border-slate-200/70 dark:border-white/5">
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                  <Tooltip content="Excess payment overages and manual wallet top-ups credited to clients during this period.">
                    <span className="cursor-help">Wallet Credits Added (IN)</span>
                  </Tooltip>
                  <InfoBadge tip="Excess payment overages and manual wallet top-ups credited to clients during this period." />
                </div>
                <div className="text-base font-black text-emerald-500 mt-0.5 font-mono">
                  {formatMinor(walletSummary.totalInMinor)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                  <Tooltip content="Wallet balances consumed to automatically settle monthly bills in this period.">
                    <span className="cursor-help">Auto-Applied to Dues (OUT)</span>
                  </Tooltip>
                  <InfoBadge tip="Wallet balances consumed to automatically settle monthly bills in this period." />
                </div>
                <div className="text-base font-black text-cyan-500 mt-0.5 font-mono">
                  {formatMinor(walletSummary.totalOutMinor)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-400 flex items-center gap-1">
                  <Tooltip content="Current unspent prepaid credit held across all client accounts right now.">
                    <span className="cursor-help">Live Total Wallet Float</span>
                  </Tooltip>
                  <InfoBadge tip="Current unspent prepaid credit held across all client accounts right now." />
                </div>
                <div className="text-base font-black text-indigo-500 mt-0.5 font-mono">
                  {formatMinor(portfolio?.totalPortfolioWalletMinor ?? 0)}
                </div>
              </div>
            </div>

            {filteredWallet.length === 0 ? (
              <div className="p-12 text-center text-slate-400 text-xs">
                No wallet transactions recorded in {curr?.label || 'this period'}.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-slate-200/80 dark:border-white/10 text-[10px] uppercase text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-3 px-4">
                          <Tooltip content="Date and time the wallet transaction was posted.">
                            <span className="cursor-help">Date</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4">
                          <Tooltip content="Client holding the advance wallet ledger.">
                            <span className="cursor-help">Client</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4">
                          <Tooltip content="Transaction direction: CREDIT IN (top-up/excess payment) or DEBIT OUT (applied to due/refund).">
                            <span className="cursor-help">Type</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4">
                          <Tooltip content="System or staff remark describing the wallet movement.">
                            <span className="cursor-help">Note</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4 text-right">
                          <Tooltip content="Exact minor-unit currency movement (+ inflow / - outflow).">
                            <span className="cursor-help">Amount</span>
                          </Tooltip>
                        </th>
                        <th className="py-3 px-4 text-right">
                          <Tooltip content="Running advance wallet balance immediately after this transaction.">
                            <span className="cursor-help">Balance After</span>
                          </Tooltip>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5">
                      {paginatedWallet.map((tx) => (
                        <tr key={tx._id} className="hover:bg-slate-200/40 dark:hover:bg-white/[0.04]">
                          <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                            {new Date(tx.createdAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {tx.clientId?.name || 'Client'}
                            </div>
                            <div className="text-[10px] font-mono text-cyan-500">
                              {tx.clientId?.clientCode || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                tx.direction === 'IN'
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : 'bg-indigo-500/15 text-indigo-400'
                              }`}
                            >
                              {tx.direction} • {tx.type}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                            {tx.note || '—'}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-bold ${
                              tx.direction === 'IN' ? 'text-emerald-500' : 'text-cyan-400'
                            }`}
                          >
                            {tx.direction === 'IN' ? '+' : '-'}
                            {formatMinor(tx.amountMinor)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-slate-700 dark:text-slate-200">
                            {formatMinor(tx.balanceAfterMinor)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  currentPage={walletPage}
                  totalItems={filteredWallet.length}
                  pageSize={walletPageSize}
                  onPageChange={setWalletPage}
                  onPageSizeChange={setWalletPageSize}
                  pageSizeOptions={[10, 25, 50]}
                  itemLabel="wallet transactions"
                />
              </>
            )}
          </div>
        )}

        {/* ─── TAB 7: AGEING DUES BUCKETS & OVERDUE RISK ─── */}
        {activeTab === 'AGEING' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  key: '0_30' as const,
                  title: '0 – 30 Days (Current Cycle)',
                  bucket: ageing?.current_0_30,
                  border: 'border-l-emerald-500',
                  tone: 'text-slate-900 dark:text-[#F8FAFC]',
                  sub: 'accounts in grace',
                  tip: 'Unpaid invoices within 30 days of their billing due date. Click to filter table.',
                },
                {
                  key: '31_60' as const,
                  title: '31 – 60 Days (1 Cycle Overdue)',
                  bucket: ageing?.days_31_60,
                  border: 'border-l-amber-500',
                  tone: 'text-slate-900 dark:text-[#F8FAFC]',
                  sub: 'accounts',
                  tip: 'Invoices overdue by 31–60 days requiring follow-up reminders. Click to filter table.',
                },
                {
                  key: '61_90' as const,
                  title: '61 – 90 Days (Critical)',
                  bucket: ageing?.days_61_90,
                  border: 'border-l-rose-400',
                  tone: 'text-slate-900 dark:text-[#F8FAFC]',
                  sub: 'accounts',
                  tip: 'Two+ months overdue exposure needing urgent recovery. Click to filter table.',
                },
                {
                  key: '90_PLUS' as const,
                  title: '90+ Days (Suspension Risk)',
                  bucket: ageing?.days_90_plus,
                  border: 'border-l-rose-600',
                  tone: 'text-rose-500',
                  sub: 'accounts',
                  tip: 'Severe bad-debt risk aged beyond 90 days; eligible for suspension or escalation. Click to filter table.',
                },
              ].map((b) => {
                const isSelected = ageingBucketFilter === b.key;
                return (
                  <Tooltip key={b.title} content={b.tip} className={TOOLTIP_CLASS}>
                    <div
                      tabIndex={0}
                      onClick={() =>
                        setAgeingBucketFilter((prevB) => (prevB === b.key ? 'ALL' : b.key))
                      }
                      className={`p-5 rounded-3xl glass-card border-l-4 ${b.border} cursor-pointer transition ${
                        isSelected ? 'ring-2 ring-cyan-400/70 bg-cyan-500/[0.08]' : ''
                      }`}
                    >
                      <span className="text-xs font-bold text-slate-500">{b.title}</span>
                      <div className={`text-xl font-black mt-1 font-mono ${b.tone}`}>
                        <Money amountMinor={b.bucket?.amountMinor ?? 0} />
                      </div>
                      <span className="text-[11px] text-slate-400 mt-1 block">
                        {b.bucket?.count ?? 0} {b.sub}
                      </span>
                    </div>
                  </Tooltip>
                );
              })}
            </div>

            <div className="rounded-3xl glass-panel p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] flex items-center gap-1.5">
                    <Tooltip
                      content="Overdue Accounts Ageing Inspection Section: Lists active and temporarily suspended subscribers with unpaid balances, sorted to prioritize the highest/oldest overdue amounts and trigger instant WhatsApp payment reminders."
                      className={TOOLTIP_CLASS}
                    >
                      <span className="cursor-help">Overdue Accounts Ageing Inspection</span>
                    </Tooltip>
                    <InfoBadge tip="Live sorted list of active/temporarily suspended clients holding unpaid balances across all billing cycles." />
                  </h4>
                  <p className="text-xs text-slate-500">
                    Showing {filteredOverdueList.length} of {overdueList.length} clients with outstanding balances across billing cycles
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {ageingBucketFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setAgeingBucketFilter('ALL')}
                      className="text-xs font-bold px-3 py-1 rounded-full bg-cyan-500/15 text-cyan-500 border border-cyan-500/30 cursor-pointer"
                    >
                      Bucket: {ageingBucketFilter.replace('_', '–')} ✕
                    </button>
                  )}
                  <Tooltip
                    content="Aggregate unpaid balance owed by all clients currently segmented across the four ageing buckets."
                    className={TOOLTIP_CLASS}
                  >
                    <span className="text-xs font-semibold px-3 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-300 border border-amber-500/20 cursor-help">
                      Total Outstanding: {formatMinor(ageing?.totalOverdueMinor ?? 0)}
                    </span>
                  </Tooltip>
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-white/10">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100/70 dark:bg-white/[0.03] border-b border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">
                        <Tooltip content="Subscriber name and CL-XXXXXX account identifier.">
                          <span className="cursor-help">Client</span>
                        </Tooltip>
                      </th>
                      <th className="py-3 px-4">
                        <Tooltip content="Registered mobile / WhatsApp contact number.">
                          <span className="cursor-help">Contact</span>
                        </Tooltip>
                      </th>
                      <th className="py-3 px-4">
                        <Tooltip content="Service installation address for field follow-up.">
                          <span className="cursor-help">Address</span>
                        </Tooltip>
                      </th>
                      <th className="py-3 px-4">
                        <Tooltip content="Total unpaid receivable balance across all overdue billing cycles.">
                          <span className="cursor-help">Outstanding Due</span>
                        </Tooltip>
                      </th>
                      <th className="py-3 px-4">
                        <Tooltip content="Age in days calculated from the client's oldest unpaid invoice due date.">
                          <span className="cursor-help">Days Overdue</span>
                        </Tooltip>
                      </th>
                      <th className="py-3 px-4 text-right">
                        <Tooltip content="Direct WhatsApp payment reminder or jump to client billing profile.">
                          <span className="cursor-help">Instant Follow-up</span>
                        </Tooltip>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-medium">
                    {filteredOverdueList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400">
                          {overdueList.length === 0
                            ? 'All client dues are settled! Zero overdue accounts.'
                            : 'No overdue accounts match the selected filter criteria.'}
                        </td>
                      </tr>
                    ) : (
                      filteredOverdueList.slice(0, 25).map((c) => (
                        <tr
                          key={c.clientId || c.clientCode}
                          className="hover:bg-slate-200/40 dark:hover:bg-white/[0.04] transition"
                        >
                          <td className="py-3 px-4">
                            <Link
                              href={`/clients/${c.clientId}`}
                              className="font-bold text-slate-900 dark:text-[#F8FAFC] hover:text-cyan-500 transition"
                            >
                              {c.name}
                            </Link>
                            <div className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400">
                              {c.clientCode}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                            {c.phone}
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                            {c.address || '—'}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-amber-600 dark:text-amber-300">
                            {formatMinor(c.totalDueMinor)}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-200 dark:bg-white/10 font-mono text-slate-700 dark:text-slate-300">
                              {c.daysOverdue} days
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            {isSuperAdmin ? (
                              <a
                                href={c.whatsAppReminderUrl || `https://wa.me/${c.phone}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition cursor-pointer"
                              >
                                <Send className="w-3 h-3" />
                                <span>WhatsApp</span>
                                <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                              </a>
                            ) : (
                              <Link
                                href={`/clients/${c.clientId}`}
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
          </div>
        )}
      </div>
    </AppShell>
  );
}
