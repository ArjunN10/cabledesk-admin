'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';
import { AppShell } from '@/components/AppShell';
import { Money, formatMinor } from '@/components/Money';
import { UserRole } from '@cabledesk/shared';
import { Pagination } from '@/components/Pagination';
import { Tooltip } from '@/components/Tooltip';
import { toast } from 'sonner';
import {
  FileText,
  Download,
  Calendar,
  Search,
  RefreshCw,
  TrendingUp,
  CreditCard,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  ChevronDown,
  Building,
  Banknote,
  QrCode,
  Send,
  ExternalLink,
} from 'lucide-react';
import Link from 'next/link';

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

interface CollectionVsBilledData {
  period: string;
  totalBilledMinor: number;
  totalCollectedMinor: number;
  totalWaivedMinor: number;
  outstandingBalanceMinor: number;
  collectionRatePercentage: number;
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

export default function ReportsPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();
  const isSuperAdmin = user?.role === UserRole.SUPER_ADMIN;

  const [activeTab, setActiveTab] = useState<'LEDGER' | 'CASHBOOK' | 'COL_BILLED' | 'AGEING'>('LEDGER');
  const [ledgerEntries, setLedgerEntries] = useState<LedgerItem[]>([]);
  const [ledgerSummary, setLedgerSummary] = useState<{ totalDebitMinor: number; totalCreditMinor: number }>({
    totalDebitMinor: 0,
    totalCreditMinor: 0,
  });
  const [cashBook, setCashBook] = useState<CashBookData | null>(null);
  const [colBilled, setColBilled] = useState<CollectionVsBilledData | null>(null);
  const [ageing, setAgeing] = useState<AgeingData | null>(null);
  const [overdueList, setOverdueList] = useState<OverdueClientItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [entryTypeFilter, setEntryTypeFilter] = useState<string>('ALL');
  const [exportDropdownOpen, setExportDropdownOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Pagination for General Ledger
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(10);

  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.replace('/auth/login');
    }
  }, [user, isAuthLoading, router]);

  const fetchReports = async () => {
    setIsLoading(true);
    try {
      const [ledgerRes, cashRes, colRes, ageRes, duesRes] = await Promise.allSettled([
        apiClient<LedgerItem[]>('/api/v1/accounts/ledger?limit=100'),
        apiClient<CashBookData>('/api/v1/accounts/cash-book'),
        apiClient<CollectionVsBilledData>('/api/v1/accounts/collection-vs-billed'),
        apiClient<AgeingData>('/api/v1/dues/ageing'),
        apiClient<OverdueClientItem[]>('/api/v1/dues/overdue'),
      ]);

      if (ledgerRes.status === 'fulfilled' && ledgerRes.value.data) {
        setLedgerEntries(Array.isArray(ledgerRes.value.data) ? ledgerRes.value.data : []);
        if (ledgerRes.value.summary) {
          setLedgerSummary({
            totalDebitMinor: ledgerRes.value.summary.totalDebitMinor || 0,
            totalCreditMinor: ledgerRes.value.summary.totalCreditMinor || 0,
          });
        }
      }
      if (cashRes.status === 'fulfilled' && cashRes.value.data) {
        setCashBook(cashRes.value.data);
      }
      if (colRes.status === 'fulfilled' && colRes.value.data) {
        setColBilled(colRes.value.data);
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
  };

  useEffect(() => {
    if (user) {
      void fetchReports();
    }
  }, [user]);

  // Filter ledger entries
  const filteredLedger = useMemo(() => {
    return ledgerEntries.filter((item) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const clientName = item.clientId?.name?.toLowerCase() || '';
        const clientCode = item.clientId?.clientCode?.toLowerCase() || '';
        const desc = item.description?.toLowerCase() || '';
        const receipt = item.refPaymentId?.receiptNo?.toLowerCase() || '';
        if (!clientName.includes(q) && !clientCode.includes(q) && !desc.includes(q) && !receipt.includes(q)) {
          return false;
        }
      }
      if (entryTypeFilter !== 'ALL' && item.entryType !== entryTypeFilter) {
        return false;
      }
      return true;
    });
  }, [ledgerEntries, searchQuery, entryTypeFilter]);

  // Paginated ledger slice
  const paginatedLedger = useMemo(() => {
    const startIndex = (ledgerPage - 1) * ledgerPageSize;
    return filteredLedger.slice(startIndex, startIndex + ledgerPageSize);
  }, [filteredLedger, ledgerPage, ledgerPageSize]);

  const handleLedgerSearch = (val: string) => {
    setSearchQuery(val);
    setLedgerPage(1);
  };

  const handleEntryTypeChange = (val: string) => {
    setEntryTypeFilter(val);
    setLedgerPage(1);
  };

  // Authenticated file export handler
  const triggerExport = async (reportType: 'clients' | 'collections' | 'dues', format: 'csv' | 'xlsx' | 'pdf') => {
    setIsExporting(true);
    setExportDropdownOpen(false);
    toast.loading(`Generating ${reportType} export (${format.toUpperCase()})...`, { id: 'export-toast' });

    try {
      const rawBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
      const url = `${rawBase}/api/v1/reports/export/${reportType}?format=${format}`;
      
      const res = await fetch(url, {
        credentials: 'include',
      });

      if (!res.ok) {
        throw new Error(`Export failed with status ${res.status}`);
      }

      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      const timestamp = new Date().toISOString().slice(0, 10);
      a.download = `${reportType}_report_${timestamp}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(downloadUrl);

      toast.success(`${reportType.toUpperCase()} exported successfully!`, { id: 'export-toast' });
    } catch {
      // Fallback to direct navigation if fetch blob was blocked
      const rawBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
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

  return (
    <AppShell>
      <div className="max-w-[1550px] mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                Financial Reports & Audit Intelligence
              </h1>
              <span className="shrink-0 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
                ACID Ledger Live
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium leading-relaxed">
              Automated audit trail, cash book reconciliation, ageing dues analytics, and export hub
            </p>
          </div>

          {/* Action Bar & Export Hub */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Tooltip content="Refresh financial ledger & statements">
              <button
                onClick={() => void fetchReports()}
                disabled={isLoading}
                className="p-2 sm:p-2.5 rounded-full glass-pill text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
              </button>
            </Tooltip>

            {/* Export Dropdown Menu */}
            <div className="relative">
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

              {exportDropdownOpen && (
                <div className="absolute right-0 top-12 w-64 rounded-2xl glass-panel bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-white/15 p-2 shadow-2xl z-40 space-y-1 animate-in fade-in duration-150">
                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Export Collections
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      onClick={() => void triggerExport('collections', 'csv')}
                      className="p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 transition cursor-pointer"
                    >
                      CSV
                    </button>
                    <button
                      onClick={() => void triggerExport('collections', 'xlsx')}
                      className="p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 text-emerald-600 dark:text-emerald-400 transition cursor-pointer"
                    >
                      Excel
                    </button>
                    <button
                      onClick={() => void triggerExport('collections', 'pdf')}
                      className="p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 text-rose-500 transition cursor-pointer"
                    >
                      PDF
                    </button>
                  </div>

                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 pt-2 border-t border-slate-200/80 dark:border-white/10">
                    Export Clients
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      onClick={() => void triggerExport('clients', 'csv')}
                      className="p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 transition cursor-pointer"
                    >
                      CSV
                    </button>
                    <button
                      onClick={() => void triggerExport('clients', 'xlsx')}
                      className="p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 text-emerald-600 dark:text-emerald-400 transition cursor-pointer"
                    >
                      Excel
                    </button>
                    <button
                      onClick={() => void triggerExport('clients', 'pdf')}
                      className="p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 text-rose-500 transition cursor-pointer"
                    >
                      PDF
                    </button>
                  </div>

                  <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 pt-2 border-t border-slate-200/80 dark:border-white/10">
                    Export Overdue Dues
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    <button
                      onClick={() => void triggerExport('dues', 'csv')}
                      className="p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 transition cursor-pointer"
                    >
                      CSV
                    </button>
                    <button
                      onClick={() => void triggerExport('dues', 'xlsx')}
                      className="p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 text-emerald-600 dark:text-emerald-400 transition cursor-pointer"
                    >
                      Excel
                    </button>
                    <button
                      onClick={() => void triggerExport('dues', 'pdf')}
                      className="p-2 rounded-xl text-center text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 text-rose-500 transition cursor-pointer"
                    >
                      PDF
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ─── Bento Metrics Banner with Live Data ─── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-[#94A3B8] truncate">Total Billed</span>
            <div>
              <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-[#F8FAFC] mt-1 truncate">
                <Money amountMinor={colBilled?.totalBilledMinor ?? 0} />
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-[#94A3B8] mt-0.5 truncate">
                FY {colBilled?.period ?? new Date().getFullYear()} billing
              </p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-[#94A3B8] truncate">Realized Collections</span>
            <div>
              <div className="text-lg sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                <Money amountMinor={colBilled?.totalCollectedMinor ?? 0} />
              </div>
              <p className="text-[10px] sm:text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5 truncate">
                +{colBilled?.collectionRatePercentage ?? 0}% Recovery
              </p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-[#94A3B8] truncate">Outstanding Pending</span>
            <div>
              <div className="text-lg sm:text-2xl font-black text-amber-600 dark:text-amber-300 mt-1 truncate">
                <Money amountMinor={colBilled?.outstandingBalanceMinor ?? 0} />
              </div>
              <p className="text-[10px] sm:text-[11px] text-amber-600 dark:text-amber-300 font-semibold mt-0.5 truncate">
                {ageing?.totalOverdueClients ?? 0} accounts pending
              </p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-[#94A3B8] truncate">Verified Receipts</span>
            <div>
              <div className="text-lg sm:text-2xl font-black text-cyan-600 dark:text-cyan-400 mt-1 truncate">
                {cashBook?.totalReceiptsCount ?? 0}
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-[#94A3B8] font-medium mt-0.5 truncate">
                ACID audit log
              </p>
            </div>
          </div>
        </div>

        {/* ─── Navigation Tabs & Filters ─── */}
        <div className="rounded-3xl glass-panel p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 dark:border-white/10 pb-3">
            <button
              onClick={() => setActiveTab('LEDGER')}
              className={`px-4 py-2 text-xs font-bold rounded-full transition cursor-pointer ${
                activeTab === 'LEDGER'
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              General Ledger ({ledgerEntries.length})
            </button>
            <button
              onClick={() => setActiveTab('CASHBOOK')}
              className={`px-4 py-2 text-xs font-bold rounded-full transition cursor-pointer ${
                activeTab === 'CASHBOOK'
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Cash Book & Mode Audit
            </button>
            <button
              onClick={() => setActiveTab('COL_BILLED')}
              className={`px-4 py-2 text-xs font-bold rounded-full transition cursor-pointer ${
                activeTab === 'COL_BILLED'
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Collection vs Billed
            </button>
            <button
              onClick={() => setActiveTab('AGEING')}
              className={`px-4 py-2 text-xs font-bold rounded-full transition cursor-pointer ${
                activeTab === 'AGEING'
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Ageing Dues Buckets ({ageing?.totalOverdueClients ?? 0})
            </button>
          </div>

          {/* Search bar for ledger tab */}
          {activeTab === 'LEDGER' && (
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleLedgerSearch(e.target.value)}
                  placeholder="Filter ledger by client, code, receipt number, or description..."
                  className="w-full pl-10 pr-4 py-2 rounded-full bg-slate-200/50 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {['ALL', 'CHARGE', 'PAYMENT', 'WALLET_IN', 'WAIVER', 'REVERSAL'].map((t) => (
                  <button
                    key={t}
                    onClick={() => handleEntryTypeChange(t)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                      entryTypeFilter === t
                        ? 'bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ─── Tab Content 1: General Ledger Statement ─── */}
        {activeTab === 'LEDGER' && (
          <div className="rounded-3xl glass-panel p-5 overflow-hidden space-y-4">
            {/* Top Ledger Financial Summary Banner */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4 rounded-2xl bg-slate-100/60 dark:bg-white/[0.02] border border-slate-200/70 dark:border-white/5">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400">Total Billed Charges (Debits)</span>
                <div className="text-base font-black text-slate-900 dark:text-white mt-0.5 font-mono">
                  {formatMinor(ledgerSummary.totalDebitMinor || colBilled?.totalBilledMinor || 0)}
                </div>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400">Total Credits & Advances</span>
                <div className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
                  {formatMinor(ledgerSummary.totalCreditMinor || (colBilled?.totalCollectedMinor ?? 0))}
                </div>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400">Net Ledger Balance</span>
                <div className="text-base font-black text-amber-600 dark:text-amber-300 mt-0.5 font-mono">
                  {formatMinor(
                    Math.max(
                      0,
                      (ledgerSummary.totalDebitMinor || colBilled?.totalBilledMinor || 0) -
                        (ledgerSummary.totalCreditMinor || (colBilled?.totalCollectedMinor ?? 0))
                    )
                  )}
                </div>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400">Total Entries</span>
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
              <div className="p-16 text-center text-slate-400">No ledger entries matching criteria.</div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-4">Client</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4">Description</th>
                        <th className="py-3 px-4 text-right">Debit (₹)</th>
                        <th className="py-3 px-4 text-right">Credit (₹)</th>
                        <th className="py-3 px-4">Recorded By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-medium">
                      {paginatedLedger.map((item) => {
                        const isCredit = item.creditMinor > 0;
                        return (
                          <tr key={item._id} className="hover:bg-slate-200/40 dark:hover:bg-white/[0.04] transition">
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
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  isCredit
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25'
                                    : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25'
                                }`}
                              >
                                {item.entryType}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-700 dark:text-slate-300 max-w-xs truncate">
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
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Ledger Pagination */}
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

        {/* ─── Tab Content 2: Cash Book & Mode Audit ─── */}
        {activeTab === 'CASHBOOK' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-3xl glass-card">
                <div className="flex items-center gap-2 mb-2 text-emerald-500">
                  <Banknote className="w-5 h-5" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Cash Collections</span>
                </div>
                <div className="text-xl font-black text-slate-900 dark:text-[#F8FAFC]">
                  <Money amountMinor={cashBook?.methodTotals?.CASH ?? 0} />
                </div>
                <span className="text-[10px] text-slate-400 font-mono mt-1 block">Physical currency verified</span>
              </div>

              <div className="p-5 rounded-3xl glass-card">
                <div className="flex items-center gap-2 mb-2 text-cyan-500">
                  <QrCode className="w-5 h-5" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">UPI Payments</span>
                </div>
                <div className="text-xl font-black text-slate-900 dark:text-[#F8FAFC]">
                  <Money amountMinor={cashBook?.methodTotals?.UPI ?? 0} />
                </div>
                <span className="text-[10px] text-slate-400 font-mono mt-1 block">Instant bank settle via VPA</span>
              </div>

              <div className="p-5 rounded-3xl glass-card">
                <div className="flex items-center gap-2 mb-2 text-indigo-500">
                  <Building className="w-5 h-5" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Bank Transfer / NEFT</span>
                </div>
                <div className="text-xl font-black text-slate-900 dark:text-[#F8FAFC]">
                  <Money amountMinor={cashBook?.methodTotals?.BANK ?? 0} />
                </div>
                <span className="text-[10px] text-slate-400 font-mono mt-1 block">Direct operator settlement</span>
              </div>

              <div className="p-5 rounded-3xl glass-card">
                <div className="flex items-center gap-2 mb-2 text-purple-500">
                  <CreditCard className="w-5 h-5" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">POS / Card</span>
                </div>
                <div className="text-xl font-black text-slate-900 dark:text-[#F8FAFC]">
                  <Money amountMinor={cashBook?.methodTotals?.CARD ?? 0} />
                </div>
                <span className="text-[10px] text-slate-400 font-mono mt-1 block">Terminal swipe collections</span>
              </div>
            </div>

            <div className="rounded-3xl glass-panel p-6">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC] mb-4">
                Daily Receipts Flow Statement
              </h3>
              <div className="space-y-3">
                {(!cashBook?.days || cashBook.days.length === 0) ? (
                  <div className="p-10 text-center text-slate-400">No collections recorded in this period.</div>
                ) : (
                  cashBook.days.map((d) => (
                    <div key={d.date} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl glass-card gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl glass-icon-circle flex items-center justify-center text-cyan-500 shrink-0">
                          <Calendar className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="font-bold text-slate-900 dark:text-[#F8FAFC] text-sm">{d.date}</span>
                          <p className="text-[11px] text-slate-500">{d.collectionsCount} verified collection transaction{d.collectionsCount > 1 ? 's' : ''}</p>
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
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ─── Tab Content 3: Collection vs Billed ─── */}
        {activeTab === 'COL_BILLED' && (
          <div className="rounded-3xl glass-panel p-6 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                  FY {colBilled?.period ?? new Date().getFullYear()} Operational Recovery Audit
                </h3>
                <p className="text-xs text-slate-500">
                  Comparison between total invoices raised vs cash/UPI receipts banked
                </p>
              </div>
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30">
                {colBilled?.collectionRatePercentage ?? 0}% Realized
              </span>
            </div>

            {/* Visual Progress Bar */}
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-emerald-600 dark:text-emerald-400">
                  Collected: {formatMinor(colBilled?.totalCollectedMinor ?? 0)}
                </span>
                <span className="text-amber-600 dark:text-amber-400">
                  Pending: {formatMinor(colBilled?.outstandingBalanceMinor ?? 0)}
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden flex">
                <div
                  className="bg-emerald-500 h-full rounded-l-full transition-all duration-500"
                  style={{ width: `${Math.min(100, colBilled?.collectionRatePercentage ?? 0)}%` }}
                />
                <div
                  className="bg-amber-500 h-full rounded-r-full transition-all duration-500"
                  style={{ width: `${Math.max(0, 100 - (colBilled?.collectionRatePercentage ?? 0))}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200/80 dark:border-white/10">
              <div className="p-4 rounded-2xl glass-card">
                <span className="text-xs text-slate-500 font-semibold">Total Revenue Invoiced</span>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-1">
                  {formatMinor(colBilled?.totalBilledMinor ?? 0)}
                </div>
              </div>
              <div className="p-4 rounded-2xl glass-card">
                <span className="text-xs text-slate-500 font-semibold">Collected Cash & Digital</span>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1">
                  {formatMinor(colBilled?.totalCollectedMinor ?? 0)}
                </div>
              </div>
              <div className="p-4 rounded-2xl glass-card">
                <span className="text-xs text-slate-500 font-semibold">Uncollected Outstanding Due</span>
                <div className="text-lg font-black text-amber-600 dark:text-amber-300 mt-1">
                  {formatMinor(colBilled?.outstandingBalanceMinor ?? 0)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── Tab Content 4: Ageing Dues Buckets ─── */}
        {activeTab === 'AGEING' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-3xl glass-card border-l-4 border-l-emerald-500">
                <span className="text-xs font-bold text-slate-500">0 – 30 Days (Current Cycle)</span>
                <div className="text-xl font-black text-slate-900 dark:text-[#F8FAFC] mt-1">
                  <Money amountMinor={ageing?.current_0_30?.amountMinor ?? 0} />
                </div>
                <span className="text-[11px] text-slate-400 mt-1 block">
                  {ageing?.current_0_30?.count ?? 0} accounts in grace
                </span>
              </div>

              <div className="p-5 rounded-3xl glass-card border-l-4 border-l-amber-500">
                <span className="text-xs font-bold text-slate-500">31 – 60 Days (1 Cycle Overdue)</span>
                <div className="text-xl font-black text-slate-900 dark:text-[#F8FAFC] mt-1">
                  <Money amountMinor={ageing?.days_31_60?.amountMinor ?? 0} />
                </div>
                <span className="text-[11px] text-slate-400 mt-1 block">
                  {ageing?.days_31_60?.count ?? 0} accounts
                </span>
              </div>

              <div className="p-5 rounded-3xl glass-card border-l-4 border-l-rose-400">
                <span className="text-xs font-bold text-slate-500">61 – 90 Days (Critical)</span>
                <div className="text-xl font-black text-slate-900 dark:text-[#F8FAFC] mt-1">
                  <Money amountMinor={ageing?.days_61_90?.amountMinor ?? 0} />
                </div>
                <span className="text-[11px] text-slate-400 mt-1 block">
                  {ageing?.days_61_90?.count ?? 0} accounts
                </span>
              </div>

              <div className="p-5 rounded-3xl glass-card border-l-4 border-l-rose-600">
                <span className="text-xs font-bold text-slate-500">90+ Days (Suspension Risk)</span>
                <div className="text-xl font-black text-rose-500 mt-1">
                  <Money amountMinor={ageing?.days_90_plus?.amountMinor ?? 0} />
                </div>
                <span className="text-[11px] text-slate-400 mt-1 block">
                  {ageing?.days_90_plus?.count ?? 0} accounts
                </span>
              </div>
            </div>

            {/* Overdue Accounts Table in Ageing Report */}
            <div className="rounded-3xl glass-panel p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Overdue Accounts Ageing Inspection
                  </h4>
                  <p className="text-xs text-slate-500">
                    Live list of all {overdueList.length} clients with outstanding balances across billing cycles
                  </p>
                </div>
                <span className="text-xs font-semibold px-3 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-300 border border-amber-500/20">
                  Total Outstanding: {formatMinor(ageing?.totalOverdueMinor ?? 0)}
                </span>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-white/10">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100/70 dark:bg-white/[0.03] border-b border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Client</th>
                      <th className="py-3 px-4">Contact</th>
                      <th className="py-3 px-4">Address</th>
                      <th className="py-3 px-4">Outstanding Due</th>
                      <th className="py-3 px-4">Days Overdue</th>
                      <th className="py-3 px-4 text-right">Instant Follow-up</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-medium">
                    {overdueList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-400">
                          All client dues are settled! Zero overdue accounts.
                        </td>
                      </tr>
                    ) : (
                      overdueList.slice(0, 15).map((c) => (
                        <tr key={c.clientId || c.clientCode} className="hover:bg-slate-200/40 dark:hover:bg-white/[0.04] transition">
                          <td className="py-3 px-4">
                            <Link href={`/clients/${c.clientId}`} className="font-bold text-slate-900 dark:text-[#F8FAFC] hover:text-cyan-500 transition">
                              {c.name}
                            </Link>
                            <div className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400">{c.clientCode}</div>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">{c.phone}</td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-xs truncate">{c.address || '—'}</td>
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
