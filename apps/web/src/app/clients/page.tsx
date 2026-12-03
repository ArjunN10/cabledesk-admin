'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { apiClient, formatErrorMessage } from '@/lib/api-client';
import { AppShell } from '@/components/AppShell';
import { Money, formatMinor } from '@/components/Money';
import { Pagination } from '@/components/Pagination';
import { Tooltip } from '@/components/Tooltip';
import {
  ClientStatus,
  ServiceType,
  UserRole,
  generateWhatsAppReminderUrl,
  type ReminderTemplatesConfig,
} from '@cabledesk/shared';
import { toast } from 'sonner';
import {
  CollectionModal,
  type CollectionClient,
} from '@/features/collections/CollectionModal';
import {
  Users,
  Search,
  CheckCircle2,
  RefreshCw,
  Plus,
  AlertTriangle,
  Wallet,
  Eye,
  Pencil,
  Trash2,
  Loader2,
  ShieldAlert,
  CreditCard,
  Check,
  Unlock,
  Clock,
  Globe,
  UserCheck,
  Filter,
  ChevronDown,
  RotateCcw,
  X,
  Calendar,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  MoreVertical,
} from 'lucide-react';

type ClientSortField =
  | 'createdAt'
  | 'name'
  | 'clientCode'
  | 'outstandingBalanceMinor'
  | 'monthlyAmountMinor'
  | 'walletBalanceMinor'
  | 'periodCollectedMinor'
  | 'lastCollectedAt';

function toLocalDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toBoundaryIso(dateStr: string, bound: 'start' | 'end'): string {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return dateStr;
  const date =
    bound === 'start'
      ? new Date(y, m - 1, d, 0, 0, 0, 0)
      : new Date(y, m - 1, d, 23, 59, 59, 999);
  return date.toISOString();
}

function formatReadableDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function WhatsAppIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

export default function ClientsPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [clients, setClients] = useState<CollectionClient[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DUE' | 'PAID' | 'WALLET'>('ALL');
  const [serviceCategoryFilter, setServiceCategoryFilter] = useState<'ALL' | ServiceType>('ALL');
  const [collectionTypeFilter, setCollectionTypeFilter] = useState<'ALL' | 'AGENT' | 'ONLINE'>('ALL');
  const [accountStatusFilter, setAccountStatusFilter] = useState<'ALL' | ClientStatus>('ALL');
  const [sortBy, setSortBy] = useState<ClientSortField>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [collectionFrom, setCollectionFrom] = useState<string>('');
  const [collectionTo, setCollectionTo] = useState<string>('');
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  const isDateRangeActive = Boolean(collectionFrom || collectionTo);
  const isCustomSortActive = sortBy !== 'createdAt' || sortOrder !== 'desc';
  const showPeriodColumn =
    isDateRangeActive || sortBy === 'periodCollectedMinor' || sortBy === 'lastCollectedAt';

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (statusFilter !== 'ALL') count++;
    if (serviceCategoryFilter !== 'ALL') count++;
    if (collectionTypeFilter !== 'ALL') count++;
    if (accountStatusFilter !== 'ALL') count++;
    if (isDateRangeActive) count++;
    return count;
  }, [statusFilter, serviceCategoryFilter, collectionTypeFilter, accountStatusFilter, isDateRangeActive]);

  const handleClearFilters = () => {
    setStatusFilter('ALL');
    setServiceCategoryFilter('ALL');
    setCollectionTypeFilter('ALL');
    setAccountStatusFilter('ALL');
    setCollectionFrom('');
    setCollectionTo('');
    setSortBy('createdAt');
    setSortOrder('desc');
    setCurrentPage(1);
  };

  const handleClearDateRange = () => {
    setCollectionFrom('');
    setCollectionTo('');
    setCurrentPage(1);
  };

  const handleApplyDatePreset = (preset: 'today' | '7d' | 'month' | 'lastMonth') => {
    const now = new Date();
    let fromDate: Date;
    let toDate: Date = now;

    if (preset === 'today') {
      fromDate = now;
    } else if (preset === '7d') {
      fromDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    } else if (preset === 'month') {
      fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
    } else {
      fromDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      toDate = new Date(now.getFullYear(), now.getMonth(), 0);
    }

    setCollectionFrom(toLocalDateInputValue(fromDate));
    setCollectionTo(toLocalDateInputValue(toDate));
    setCurrentPage(1);
  };

  const handleSortHeaderClick = (field: ClientSortField) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder(field === 'name' || field === 'clientCode' ? 'asc' : 'desc');
    }
    setCurrentPage(1);
  };

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal collection state
  const [selectedClient, setSelectedClient] = useState<CollectionClient | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Delete Client Modal State
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingClient, setDeletingClient] = useState<CollectionClient | null>(null);
  const [isSubmittingDelete, setIsSubmittingDelete] = useState(false);

  // Mobile 3-dot Action Sheet state (prevents overflow-x clipping inside table scroll)
  const [mobileActionTarget, setMobileActionTarget] = useState<{
    client: CollectionClient;
    whatsappUrl: string;
    hasDue: boolean;
    provName: string;
  } | null>(null);

  // System Settings state for custom dynamic WhatsApp templates & branding
  const [settings, setSettings] = useState<{
    reminderTemplates?: ReminderTemplatesConfig;
    businessName?: string;
  } | null>(null);

  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.replace('/auth/login');
    }
  }, [user, isAuthLoading, router]);

  // Read URL query parameter on mount (?q=, ?search=, ?new=true, ?action=new)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('q') || params.get('search');
      if (q) {
        setSearchQuery(q);
      }
      if (params.get('new') === 'true' || params.get('action') === 'new') {
        router.replace('/clients/new');
      }
    }
  }, [router]);

  const fetchClients = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('limit', '500');
      params.set('sortBy', sortBy);
      params.set('sortOrder', sortOrder);
      if (collectionFrom) {
        params.set('collectionFrom', toBoundaryIso(collectionFrom, 'start'));
      }
      if (collectionTo) {
        params.set('collectionTo', toBoundaryIso(collectionTo, 'end'));
      }

      const [clientRes, settingsRes] = await Promise.allSettled([
        apiClient<CollectionClient[]>(`/api/v1/clients?${params.toString()}`),
        settings
          ? Promise.resolve({ success: true, data: settings })
          : apiClient<{ reminderTemplates?: ReminderTemplatesConfig; businessName?: string }>('/api/v1/settings'),
      ]);

      if (clientRes.status === 'fulfilled' && clientRes.value?.data) {
        setClients(clientRes.value.data);
      } else if (clientRes.status === 'rejected') {
        const msg =
          clientRes.reason instanceof Error
            ? clientRes.reason.message
            : 'Failed to load client records';
        toast.error(msg);
      }

      if (!settings && settingsRes.status === 'fulfilled' && settingsRes.value?.data) {
        setSettings(settingsRes.value.data);
      }
    } catch {
      toast.error('Failed to load client records');
    } finally {
      setIsLoading(false);
    }
  }, [sortBy, sortOrder, collectionFrom, collectionTo, settings]);

  useEffect(() => {
    if (user) {
      void fetchClients();
    }
  }, [user, fetchClients]);

  const isSuperAdmin = user?.role === UserRole.SUPER_ADMIN;

  // KPI calculations
  const stats = useMemo(() => {
    const totalCount = clients.length;
    const activeCount = clients.filter((c) => c.status === ClientStatus.ACTIVE || !c.status).length;
    const totalOverdueMinor = clients.reduce((acc, c) => acc + (c.outstandingBalanceMinor || 0), 0);
    const totalWalletMinor = clients.reduce((acc, c) => acc + (c.walletBalanceMinor || 0), 0);

    return {
      totalCount,
      activeCount,
      totalOverdueMinor,
      totalWalletMinor,
    };
  }, [clients]);

  const filterOptionCounts = useMemo(() => {
    let due = 0;
    let paid = 0;
    let wallet = 0;
    let withTariff = 0;
    let withCollections = 0;
    let cable = 0;
    let internet = 0;
    let both = 0;
    let agentMode = 0;
    let onlineMode = 0;
    let active = 0;
    let suspendedTemp = 0;
    let suspendedPerm = 0;

    for (const c of clients) {
      if ((c.outstandingBalanceMinor ?? 0) > 0) due++;
      else paid++;
      if ((c.walletBalanceMinor ?? 0) > 0) wallet++;
      if ((c.monthlyAmountMinor ?? 0) > 0) withTariff++;
      if ((c.periodCollectedMinor ?? 0) > 0 || Boolean(c.lastCollectedAt)) withCollections++;

      const hasCable =
        c.subscriptions?.some((s) => s.serviceType === ServiceType.CABLE_TV) || Boolean(c.macId);
      const hasInternet = c.subscriptions?.some((s) => s.serviceType === ServiceType.INTERNET);
      const isBoth =
        (hasCable && hasInternet) ||
        c.subscriptions?.some((s) => s.serviceType === ServiceType.BOTH_BUNDLE);
      if (hasCable) cable++;
      if (hasInternet) internet++;
      if (isBoth) both++;

      if ((c.collectionType || 'AGENT') === 'ONLINE') onlineMode++;
      else agentMode++;

      const s = c.status || ClientStatus.ACTIVE;
      if (s === ClientStatus.ACTIVE) active++;
      else if (s === ClientStatus.SUSPENDED_TEMPORARY) suspendedTemp++;
      else if (s === ClientStatus.SUSPENDED_PERMANENT) suspendedPerm++;
    }

    return {
      total: clients.length,
      due,
      paid,
      wallet,
      withTariff,
      withCollections,
      cable,
      internet,
      both,
      agentMode,
      onlineMode,
      active,
      suspendedTemp,
      suspendedPerm,
    };
  }, [clients]);

  // Filter and deterministically sort clients
  const filteredClients = useMemo(() => {
    const filtered = clients.filter((client) => {
      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = client.name.toLowerCase().includes(q);
        const matchesCode = client.clientCode.toLowerCase().includes(q);
        const matchesPhone = client.phone.includes(q);
        const matchesAddress = client.address.toLowerCase().includes(q);
        const matchesMac = client.macId?.toLowerCase().includes(q);
        if (!matchesName && !matchesCode && !matchesPhone && !matchesAddress && !matchesMac) {
          return false;
        }
      }

      // Status tab filter
      if (statusFilter === 'DUE' && (client.outstandingBalanceMinor ?? 0) <= 0) {
        return false;
      }
      if (statusFilter === 'PAID' && (client.outstandingBalanceMinor ?? 0) > 0) {
        return false;
      }
      if (statusFilter === 'WALLET' && (client.walletBalanceMinor ?? 0) <= 0) {
        return false;
      }

      // Service Category filter
      if (serviceCategoryFilter !== 'ALL') {
        const hasCable =
          client.subscriptions?.some((s) => s.serviceType === ServiceType.CABLE_TV) ||
          Boolean(client.macId);
        const hasInternet = client.subscriptions?.some((s) => s.serviceType === ServiceType.INTERNET);
        const isBoth =
          (hasCable && hasInternet) ||
          client.subscriptions?.some((s) => s.serviceType === ServiceType.BOTH_BUNDLE);

        if (serviceCategoryFilter === ServiceType.BOTH_BUNDLE) {
          if (!isBoth) return false;
        } else if (serviceCategoryFilter === ServiceType.CABLE_TV) {
          if (!hasCable) return false;
        } else if (serviceCategoryFilter === ServiceType.INTERNET) {
          if (!hasInternet) return false;
        }
      }

      // Collection Type Filter (Super Admin / Admin)
      if (collectionTypeFilter !== 'ALL') {
        const cType = client.collectionType || 'AGENT';
        if (cType !== collectionTypeFilter) {
          return false;
        }
      }

      // Account Status Filter
      if (accountStatusFilter !== 'ALL') {
        const cStatus = client.status || ClientStatus.ACTIVE;
        if (cStatus !== accountStatusFilter) {
          return false;
        }
      }

      return true;
    });

    const dir = sortOrder === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) * dir;
      }
      if (sortBy === 'clientCode') {
        return a.clientCode.localeCompare(b.clientCode, undefined, { numeric: true, sensitivity: 'base' }) * dir;
      }
      if (sortBy === 'outstandingBalanceMinor') {
        const diff = (a.outstandingBalanceMinor || 0) - (b.outstandingBalanceMinor || 0);
        return diff !== 0 ? diff * dir : a.name.localeCompare(b.name);
      }
      if (sortBy === 'monthlyAmountMinor') {
        const diff = (a.monthlyAmountMinor || 0) - (b.monthlyAmountMinor || 0);
        return diff !== 0 ? diff * dir : a.name.localeCompare(b.name);
      }
      if (sortBy === 'walletBalanceMinor') {
        const diff = (a.walletBalanceMinor || 0) - (b.walletBalanceMinor || 0);
        return diff !== 0 ? diff * dir : a.name.localeCompare(b.name);
      }
      if (sortBy === 'periodCollectedMinor') {
        const diff = (a.periodCollectedMinor || 0) - (b.periodCollectedMinor || 0);
        return diff !== 0 ? diff * dir : a.name.localeCompare(b.name);
      }
      if (sortBy === 'lastCollectedAt') {
        const tA = a.lastCollectedAt ? new Date(a.lastCollectedAt).getTime() : 0;
        const tB = b.lastCollectedAt ? new Date(b.lastCollectedAt).getTime() : 0;
        return tA !== tB ? (tA - tB) * dir : a.name.localeCompare(b.name);
      }
      // createdAt default
      const cA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const cB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return cA !== cB ? (cA - cB) * dir : a.name.localeCompare(b.name);
    });
  }, [
    clients,
    searchQuery,
    statusFilter,
    serviceCategoryFilter,
    collectionTypeFilter,
    accountStatusFilter,
    sortBy,
    sortOrder,
  ]);

  const periodTotals = useMemo(() => {
    let totalCollectedMinor = 0;
    let totalReceiptsCount = 0;
    for (const c of filteredClients) {
      totalCollectedMinor += c.periodCollectedMinor || 0;
      totalReceiptsCount += c.periodPaymentsCount || 0;
    }
    return {
      totalCollectedMinor,
      totalReceiptsCount,
      matchingClientsCount: filteredClients.length,
    };
  }, [filteredClients]);

  // Paginated clients slice
  const paginatedClients = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return filteredClients.slice(startIndex, startIndex + pageSize);
  }, [filteredClients, currentPage, pageSize]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    setCurrentPage(1);
  };

  const handleStatusFilterChange = (val: 'ALL' | 'DUE' | 'PAID' | 'WALLET') => {
    setStatusFilter(val);
    setCurrentPage(1);
  };

  const handleServiceCategoryFilterChange = (val: 'ALL' | ServiceType) => {
    setServiceCategoryFilter(val);
    setCurrentPage(1);
  };

  const handleOpenDelete = (client: CollectionClient) => {
    if ((client.outstandingBalanceMinor || 0) > 0) {
      toast.error(
        `Cannot archive client with outstanding dues of ${formatMinor(
          client.outstandingBalanceMinor
        )}. Clear or waive dues first.`
      );
      return;
    }
    setDeletingClient(client);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deletingClient) return;

    setIsSubmittingDelete(true);
    try {
      const res = await apiClient(`/api/v1/clients/${deletingClient._id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        toast.success(`Client ${deletingClient.name} archived successfully`);
        setIsDeleteModalOpen(false);
        setDeletingClient(null);
        window.dispatchEvent(new CustomEvent('cabledesk:counts_updated'));
        void fetchClients();
      }
    } catch (err: unknown) {
      const formatted = formatErrorMessage(err, 'Failed to archive client');
      toast.error(formatted.title, {
        description: formatted.suggestion
          ? `${formatted.message} ${formatted.suggestion}`
          : formatted.message,
      });
    } finally {
      setIsSubmittingDelete(false);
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
        {/* Header Section */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                Client Management
              </h1>
              <span className="shrink-0 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
                {stats.totalCount} Clients
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium leading-relaxed">
              Client Directory, Asianet Digital Cable, Broadband multi-ISP lines, and verified ledger balances
            </p>
          </div>

          {/* Action Header Pills */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Tooltip content="Refresh client directory and balances">
              <button
                onClick={() => void fetchClients()}
                disabled={isLoading}
                className="p-2 sm:p-2.5 rounded-full glass-pill text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition cursor-pointer"
                title="Refresh clients"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
              </button>
            </Tooltip>

            {user?.role !== UserRole.COLLECTION_AGENT && (
              <Tooltip content="Register new client account">
                <Link
                  href="/clients/new"
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Client</span>
                </Link>
              </Tooltip>
            )}
          </div>
        </div>

        {/* ─── Metric Overview Cards ─── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {/* Total Clients */}
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Total Clients</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl glass-icon-circle flex items-center justify-center text-cyan-500 shrink-0">
                <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-[#F8FAFC]">{stats.totalCount}</div>
              <p className="text-[10px] sm:text-[11px] text-cyan-600 dark:text-cyan-400 font-semibold mt-0.5 truncate">
                Registered Accounts
              </p>
            </div>
          </div>

          {/* Active Lines */}
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Active Lines</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl glass-icon-circle flex items-center justify-center text-emerald-500 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-emerald-600 dark:text-emerald-400">
                {stats.activeCount}
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">Authorized lines</p>
            </div>
          </div>

          {/* Pending Overdue */}
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Pending Overdue</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl glass-icon-circle flex items-center justify-center text-rose-500 shrink-0">
                <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-rose-600 dark:text-rose-400 truncate">
                <Money amountMinor={stats.totalOverdueMinor} />
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">Awaiting collection</p>
            </div>
          </div>

          {/* Advance Stored */}
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Advance Stored</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl glass-icon-circle flex items-center justify-center text-indigo-500 shrink-0">
                <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-indigo-600 dark:text-indigo-400 truncate">
                <Money amountMinor={stats.totalWalletMinor} />
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">Wallet credit</p>
            </div>
          </div>
        </div>

        {/* ─── Search, Quick Status, Sort & Advanced Filters Glass Bar ─── */}
        <div className="p-3 sm:p-4 rounded-2xl sm:rounded-3xl glass-panel space-y-2.5 sm:space-y-3">
          {/* Row 1: Search Bar + Inline Desktop Sort + Filters Toggle Button */}
          <div className="flex items-center gap-2">
            {/* Search Input */}
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search name, code, mobile, MAC..."
                className="w-full pl-9 sm:pl-10 pr-8 py-2 rounded-full bg-white/80 dark:bg-slate-950/80 border border-slate-300/80 dark:border-white/15 text-xs sm:text-sm text-slate-900 dark:text-[#F8FAFC] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white transition cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Desktop Inline Sort Control (md+) */}
            <div className="hidden md:flex items-center gap-1.5 shrink-0">
              <div className="relative w-52">
                <ArrowUpDown className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-cyan-500 pointer-events-none" />
                <select
                  value={sortBy}
                  onChange={(e) => {
                    const nextField = e.target.value as ClientSortField;
                    setSortBy(nextField);
                    if (nextField === 'name' || nextField === 'clientCode') {
                      setSortOrder('asc');
                    }
                    setCurrentPage(1);
                  }}
                  aria-label="Sort clients by"
                  className="w-full pl-8 pr-7 py-2 rounded-full bg-white/90 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition cursor-pointer appearance-none shadow-xs"
                >
                  <option value="createdAt">Joined Date ({filterOptionCounts.total})</option>
                  <option value="name">Client Name</option>
                  <option value="clientCode">Client Code</option>
                  <option value="outstandingBalanceMinor">
                    Pending Dues ({filterOptionCounts.due})
                  </option>
                  <option value="monthlyAmountMinor">Monthly Tariff</option>
                  <option value="walletBalanceMinor">
                    Advance Wallet ({filterOptionCounts.wallet})
                  </option>
                  <option value="periodCollectedMinor">
                    Collected Amount
                    {showPeriodColumn ? ` (${filterOptionCounts.withCollections})` : ''}
                  </option>
                  <option value="lastCollectedAt">
                    Collection Date
                    {showPeriodColumn ? ` (${filterOptionCounts.withCollections})` : ''}
                  </option>
                </select>
                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              </div>

              <div className="inline-flex items-center rounded-full bg-white/80 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSortOrder('asc');
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                    sortOrder === 'asc'
                      ? 'bg-cyan-500 text-slate-950 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Ascending (A-Z, Lowest to Highest)"
                >
                  <ArrowUpNarrowWide className="w-3.5 h-3.5" />
                  <span>Asc</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSortOrder('desc');
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                    sortOrder === 'desc'
                      ? 'bg-cyan-500 text-slate-950 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Descending (Z-A, Highest to Lowest)"
                >
                  <ArrowDownWideNarrow className="w-3.5 h-3.5" />
                  <span>Desc</span>
                </button>
              </div>
            </div>

            {/* Filters Drawer Toggle Button (Compact & Always Aligned Right) */}
            <button
              type="button"
              onClick={() => setIsFilterPanelOpen((prev) => !prev)}
              className={`px-3 sm:px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 border whitespace-nowrap ${
                isFilterPanelOpen || activeFiltersCount > 0
                  ? 'bg-gradient-to-r from-cyan-500/15 to-indigo-500/15 border-cyan-500/50 text-cyan-500 dark:text-cyan-400 shadow-sm shadow-cyan-500/10'
                  : 'bg-white/80 dark:bg-slate-950/80 border-slate-300/80 dark:border-white/15 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-400 dark:hover:border-white/30'
              }`}
              title="Toggle advanced filters & collection period"
            >
              <Filter
                className={`w-3.5 h-3.5 ${
                  isFilterPanelOpen || activeFiltersCount > 0 ? 'text-cyan-500 dark:text-cyan-400' : 'text-slate-400'
                }`}
              />
              <span>Filters</span>
              {activeFiltersCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-cyan-500 text-slate-950 text-[10px] font-black flex items-center justify-center">
                  {activeFiltersCount}
                </span>
              )}
            </button>
          </div>

          {/* Mobile Single-Row Sort Strip (md:hidden — keeps Sort + Asc/Desc strictly on 1 clean line!) */}
          <div className="flex md:hidden items-center gap-2 flex-nowrap">
            <div className="relative flex-1 min-w-0">
              <ArrowUpDown className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-cyan-500 pointer-events-none" />
              <select
                value={sortBy}
                onChange={(e) => {
                  const nextField = e.target.value as ClientSortField;
                  setSortBy(nextField);
                  if (nextField === 'name' || nextField === 'clientCode') {
                    setSortOrder('asc');
                  }
                  setCurrentPage(1);
                }}
                aria-label="Sort clients by"
                className="w-full pl-8 pr-6 py-1.5 rounded-xl bg-white/90 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 text-[11px] font-semibold text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition cursor-pointer appearance-none shadow-xs"
              >
                <option value="createdAt">Sort: Joined Date ({filterOptionCounts.total})</option>
                <option value="name">Sort: Client Name</option>
                <option value="clientCode">Sort: Client Code</option>
                <option value="outstandingBalanceMinor">
                  Sort: Pending Dues ({filterOptionCounts.due})
                </option>
                <option value="monthlyAmountMinor">Sort: Monthly Tariff</option>
                <option value="walletBalanceMinor">
                  Sort: Advance Wallet ({filterOptionCounts.wallet})
                </option>
                <option value="periodCollectedMinor">
                  Sort: Collected Amt
                  {showPeriodColumn ? ` (${filterOptionCounts.withCollections})` : ''}
                </option>
                <option value="lastCollectedAt">
                  Sort: Collection Date
                  {showPeriodColumn ? ` (${filterOptionCounts.withCollections})` : ''}
                </option>
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            </div>

            <div className="inline-flex items-center rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSortOrder('asc');
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                  sortOrder === 'asc'
                    ? 'bg-cyan-500 text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ArrowUpNarrowWide className="w-3 h-3" />
                <span>Asc</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSortOrder('desc');
                  setCurrentPage(1);
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                  sortOrder === 'desc'
                    ? 'bg-cyan-500 text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ArrowDownWideNarrow className="w-3 h-3" />
                <span>Desc</span>
              </button>
            </div>
          </div>

          {/* Expandable Advanced Filters Drawer (Organized Grid: Service/Mode/Status + Collection Date Period) */}
          {isFilterPanelOpen && (
            <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 animate-in fade-in slide-in-from-top-2 duration-200 space-y-3">
              {/* Group 1: Directory Filters (with live counts per option) */}
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 ${
                  user?.role !== UserRole.COLLECTION_AGENT ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
                } gap-2`}
              >
                {/* Balance & Payment Category */}
                <div className="relative">
                  <select
                    value={statusFilter}
                    onChange={(e) =>
                      handleStatusFilterChange(e.target.value as 'ALL' | 'DUE' | 'PAID' | 'WALLET')
                    }
                    aria-label="Filter by balance status"
                    className="w-full px-3 py-2 pr-7 rounded-xl bg-white/90 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition cursor-pointer appearance-none shadow-xs"
                  >
                    <option value="ALL">All Balances ({filterOptionCounts.total})</option>
                    <option value="DUE">Pending Dues ({filterOptionCounts.due})</option>
                    <option value="PAID">Paid Up ({filterOptionCounts.paid})</option>
                    <option value="WALLET">With Wallet ({filterOptionCounts.wallet})</option>
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                </div>

                {/* Service Category */}
                <div className="relative">
                  <select
                    value={serviceCategoryFilter}
                    onChange={(e) => handleServiceCategoryFilterChange(e.target.value as 'ALL' | ServiceType)}
                    aria-label="Filter by service category"
                    className="w-full px-3 py-2 pr-7 rounded-xl bg-white/90 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition cursor-pointer appearance-none shadow-xs"
                  >
                    <option value="ALL">All Services ({filterOptionCounts.total})</option>
                    <option value={ServiceType.CABLE_TV}>
                      Cable TV ({filterOptionCounts.cable})
                    </option>
                    <option value={ServiceType.INTERNET}>
                      Broadband Internet ({filterOptionCounts.internet})
                    </option>
                    <option value={ServiceType.BOTH_BUNDLE}>
                      Both Bundle ({filterOptionCounts.both})
                    </option>
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                </div>

                {/* Collection Mode */}
                {user?.role !== UserRole.COLLECTION_AGENT && (
                  <div className="relative">
                    <select
                      value={collectionTypeFilter}
                      onChange={(e) => {
                        setCollectionTypeFilter(e.target.value as 'ALL' | 'AGENT' | 'ONLINE');
                        setCurrentPage(1);
                      }}
                      aria-label="Filter by collection mode"
                      className="w-full px-3 py-2 pr-7 rounded-xl bg-white/90 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition cursor-pointer appearance-none shadow-xs"
                    >
                      <option value="ALL">All Collection Modes ({filterOptionCounts.total})</option>
                      <option value="AGENT">
                        Agent Collection ({filterOptionCounts.agentMode})
                      </option>
                      <option value="ONLINE">
                        Online Collection ({filterOptionCounts.onlineMode})
                      </option>
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                  </div>
                )}

                {/* Account Status */}
                <div className="relative">
                  <select
                    value={accountStatusFilter}
                    onChange={(e) => {
                      setAccountStatusFilter(e.target.value as 'ALL' | ClientStatus);
                      setCurrentPage(1);
                    }}
                    aria-label="Filter by account status"
                    className="w-full px-3 py-2 pr-7 rounded-xl bg-white/90 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition cursor-pointer appearance-none shadow-xs"
                  >
                    <option value="ALL">All Account Statuses ({filterOptionCounts.total})</option>
                    <option value={ClientStatus.ACTIVE}>
                      Active Accounts ({filterOptionCounts.active})
                    </option>
                    <option value={ClientStatus.SUSPENDED_TEMPORARY}>
                      Temporarily Suspended ({filterOptionCounts.suspendedTemp})
                    </option>
                    <option value={ClientStatus.SUSPENDED_PERMANENT}>
                      Barred / Permanent ({filterOptionCounts.suspendedPerm})
                    </option>
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                </div>
              </div>

              {/* Group 2: Collection Date Period Sub-Panel (Side-by-Side From/To + 1-Line Presets) */}
              <div className="p-2.5 sm:p-3 rounded-2xl bg-slate-200/40 dark:bg-white/[0.03] border border-slate-300/60 dark:border-white/10 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Filter by Collection Date Range</span>
                  </span>

                  {/* 1-Line Quick Date Presets */}
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      onClick={() => handleApplyDatePreset('today')}
                      className="shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white/80 dark:bg-white/[0.06] hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyDatePreset('7d')}
                      className="shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white/80 dark:bg-white/[0.06] hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                    >
                      7 Days
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyDatePreset('month')}
                      className="shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white/80 dark:bg-white/[0.06] hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                    >
                      This Month
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyDatePreset('lastMonth')}
                      className="shrink-0 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-white/80 dark:bg-white/[0.06] hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400 text-slate-600 dark:text-slate-300 transition cursor-pointer"
                    >
                      Last Month
                    </button>
                    {isDateRangeActive && (
                      <button
                        type="button"
                        onClick={handleClearDateRange}
                        className="shrink-0 px-2 py-1 rounded-lg text-[10px] font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/20 flex items-center gap-0.5 transition cursor-pointer"
                        title="Clear dates"
                      >
                        <X className="w-3 h-3" />
                        <span>Clear</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Clean 2-Column Side-by-Side From & To Date Inputs */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0 bg-white/90 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 rounded-xl px-2.5 py-1.5 shadow-xs">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
                      From Date
                    </span>
                    <input
                      type="date"
                      value={collectionFrom}
                      max={collectionTo || undefined}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCollectionFrom(val);
                        if (val && collectionTo && val > collectionTo) {
                          setCollectionTo(val);
                        }
                        setCurrentPage(1);
                      }}
                      aria-label="Collection from date"
                      className="w-full bg-transparent text-[11px] sm:text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] focus:outline-none cursor-pointer"
                    />
                  </div>

                  <div className="min-w-0 bg-white/90 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 rounded-xl px-2.5 py-1.5 shadow-xs">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
                      To Date
                    </span>
                    <input
                      type="date"
                      value={collectionTo}
                      min={collectionFrom || undefined}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCollectionTo(val);
                        if (val && collectionFrom && val < collectionFrom) {
                          setCollectionFrom(val);
                        }
                        setCurrentPage(1);
                      }}
                      aria-label="Collection to date"
                      className="w-full bg-transparent text-[11px] sm:text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] focus:outline-none cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Always-Visible Active Filter & Sort Chips (when any filter or custom sort is active) */}
          {(activeFiltersCount > 0 || isCustomSortActive) && (
            <div className="pt-2 border-t border-slate-200/60 dark:border-white/10 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mr-0.5">
                Active:
              </span>
              {statusFilter !== 'ALL' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  Balance:{' '}
                  {statusFilter === 'DUE'
                    ? `Pending Dues (${filterOptionCounts.due})`
                    : statusFilter === 'PAID'
                      ? `Paid Up (${filterOptionCounts.paid})`
                      : `With Wallet (${filterOptionCounts.wallet})`}
                  <button
                    type="button"
                    onClick={() => handleStatusFilterChange('ALL')}
                    className="hover:text-rose-500 transition cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {serviceCategoryFilter !== 'ALL' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-[11px] font-medium text-cyan-600 dark:text-cyan-400">
                  Service:{' '}
                  {serviceCategoryFilter === ServiceType.CABLE_TV
                    ? 'Cable TV'
                    : serviceCategoryFilter === ServiceType.INTERNET
                      ? 'Internet'
                      : 'Bundle'}
                  <button
                    type="button"
                    onClick={() => handleServiceCategoryFilterChange('ALL')}
                    className="hover:text-rose-500 transition cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {collectionTypeFilter !== 'ALL' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                  Mode: {collectionTypeFilter === 'AGENT' ? 'Agent' : 'Online'}
                  <button
                    type="button"
                    onClick={() => {
                      setCollectionTypeFilter('ALL');
                      setCurrentPage(1);
                    }}
                    className="hover:text-rose-500 transition cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {accountStatusFilter !== 'ALL' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  Account:{' '}
                  {accountStatusFilter === ClientStatus.ACTIVE
                    ? 'Active'
                    : accountStatusFilter === ClientStatus.SUSPENDED_TEMPORARY
                      ? 'Suspended'
                      : 'Barred'}
                  <button
                    type="button"
                    onClick={() => {
                      setAccountStatusFilter('ALL');
                      setCurrentPage(1);
                    }}
                    className="hover:text-rose-500 transition cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {isDateRangeActive && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  Collected: {collectionFrom ? formatReadableDate(collectionFrom) : 'Start'} →{' '}
                  {collectionTo ? formatReadableDate(collectionTo) : 'Today'}
                  <button
                    type="button"
                    onClick={handleClearDateRange}
                    className="hover:text-rose-500 transition cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {isCustomSortActive && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-200/70 dark:bg-white/10 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                  Sort: {sortBy === 'name' ? 'Name' : sortBy === 'clientCode' ? 'Code' : sortBy === 'outstandingBalanceMinor' ? 'Dues' : sortBy === 'monthlyAmountMinor' ? 'Tariff' : sortBy === 'walletBalanceMinor' ? 'Wallet' : sortBy === 'periodCollectedMinor' ? 'Collected' : sortBy === 'lastCollectedAt' ? 'Collection Date' : 'Joined'} ({sortOrder.toUpperCase()})
                  <button
                    type="button"
                    onClick={() => {
                      setSortBy('createdAt');
                      setSortOrder('desc');
                      setCurrentPage(1);
                    }}
                    className="hover:text-rose-500 transition cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              <button
                type="button"
                onClick={handleClearFilters}
                className="ml-auto px-2.5 py-0.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-500 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset All</span>
              </button>
            </div>
          )}

          {/* Active Collection Period Summary Strip */}
          {isDateRangeActive && (
            <div className="pt-2.5 border-t border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-bold">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>
                    Collections: {collectionFrom ? formatReadableDate(collectionFrom) : 'Beginning'} –{' '}
                    {collectionTo ? formatReadableDate(collectionTo) : 'Latest'}
                  </span>
                </span>
                <span className="text-[11px] text-slate-600 dark:text-slate-300">
                  {periodTotals.matchingClientsCount} client{periodTotals.matchingClientsCount === 1 ? '' : 's'} •{' '}
                  {periodTotals.totalReceiptsCount} receipt{periodTotals.totalReceiptsCount === 1 ? '' : 's'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                  Period Total Collected:
                </span>
                <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                  <Money amountMinor={periodTotals.totalCollectedMinor} />
                </span>
              </div>
            </div>
          )}
        </div>

        {/* ─── Directory Table Glass Panel ─── */}
        <div className="rounded-3xl glass-panel p-4 sm:p-5 overflow-hidden">
          {isLoading ? (
            <div className="p-12 flex flex-col items-center justify-center gap-3">
              <div className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs text-slate-500 dark:text-slate-400">Loading client registry...</p>
            </div>
          ) : filteredClients.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Users className="w-10 h-10 text-slate-500 mx-auto opacity-40" />
              <p className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">No clients match your query</p>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Try adjusting filters or onboarding a new client.</p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto w-full custom-scrollbar">
                <table className="w-full text-xs min-w-[960px]">
                  <thead className="border-b border-slate-200/80 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-1.5 w-8 text-center font-bold whitespace-nowrap">#</th>
                      <th className="py-3 px-2 text-center font-bold whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSortHeaderClick('clientCode')}
                          className="inline-flex items-center justify-center gap-1 hover:text-cyan-500 transition cursor-pointer uppercase font-bold"
                          title="Sort by Client ID (Asc / Desc)"
                        >
                          <span>Client ID</span>
                          {sortBy === 'clientCode' ? (
                            sortOrder === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-cyan-500" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-cyan-500" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-40" />
                          )}
                        </button>
                      </th>
                      <th className="py-3 px-2 text-center font-bold whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSortHeaderClick('name')}
                          className="inline-flex items-center justify-center gap-1 hover:text-cyan-500 transition cursor-pointer uppercase font-bold"
                          title="Sort by Client Name (Asc / Desc)"
                        >
                          <span>Client</span>
                          {sortBy === 'name' ? (
                            sortOrder === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-cyan-500" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-cyan-500" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-40" />
                          )}
                        </button>
                      </th>
                      <th className="py-3 px-2 text-center font-bold whitespace-nowrap">Address</th>
                      <th className="py-3 px-2 text-center font-bold whitespace-nowrap">Service & Provider</th>
                      <th className="py-3 px-2 text-center font-bold whitespace-nowrap">MAC ID</th>
                      <th className="py-3 px-2 text-center font-bold whitespace-nowrap">Phone</th>
                      <th className="py-3 px-2 text-center font-bold whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSortHeaderClick('monthlyAmountMinor')}
                          className="inline-flex items-center justify-center gap-1 hover:text-cyan-500 transition cursor-pointer uppercase font-bold"
                          title="Sort by Monthly Tariff (Asc / Desc)"
                        >
                          <span>Monthly Tariff</span>
                          {sortBy === 'monthlyAmountMinor' ? (
                            sortOrder === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-cyan-500" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-cyan-500" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-40" />
                          )}
                        </button>
                      </th>
                      <th className="py-3 px-2 text-center font-bold whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSortHeaderClick('outstandingBalanceMinor')}
                          className="inline-flex items-center justify-center gap-1 hover:text-cyan-500 transition cursor-pointer uppercase font-bold"
                          title="Sort by Balance / Pending Dues (Asc / Desc)"
                        >
                          <span>Balance Status</span>
                          {sortBy === 'outstandingBalanceMinor' ? (
                            sortOrder === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-cyan-500" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-cyan-500" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-40" />
                          )}
                        </button>
                      </th>
                      {showPeriodColumn && (
                        <th className="py-3 px-2 text-center font-bold whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleSortHeaderClick('periodCollectedMinor')}
                            className="inline-flex items-center justify-center gap-1 hover:text-emerald-500 transition cursor-pointer uppercase font-bold"
                            title="Sort by Collected Amount in Period (Asc / Desc)"
                          >
                            <span>{isDateRangeActive ? 'Collected (Period)' : 'Total Collected'}</span>
                            {sortBy === 'periodCollectedMinor' ? (
                              sortOrder === 'asc' ? (
                                <ArrowUp className="w-3 h-3 text-emerald-500" />
                              ) : (
                                <ArrowDown className="w-3 h-3 text-emerald-500" />
                              )
                            ) : (
                              <ArrowUpDown className="w-3 h-3 opacity-40" />
                            )}
                          </button>
                        </th>
                      )}
                      <th className="py-3 px-2 text-center font-bold whitespace-nowrap">Account Status</th>
                      <th className="py-3 px-2 text-center font-bold whitespace-nowrap">Collection Mode</th>
                      <th className="py-3 px-2 md:px-3 text-center font-bold whitespace-nowrap max-md:sticky max-md:right-0 max-md:z-20 sticky-glass-col">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-medium">
                    {paginatedClients.map((client, idx) => {
                      const serialNo = (currentPage - 1) * pageSize + idx + 1;
                      const hasDue = (client.outstandingBalanceMinor ?? 0) > 0;
                      const hasWallet = (client.walletBalanceMinor ?? 0) > 0;
                      const sub = client.subscriptions?.[0];
                      const cableSub = client.subscriptions?.find((s) => s.serviceType === ServiceType.CABLE_TV);
                      const internetSub = client.subscriptions?.find((s) => s.serviceType === ServiceType.INTERNET);
                      const bothSub = client.subscriptions?.find((s) => s.serviceType === ServiceType.BOTH_BUNDLE);
                      const isBoth = (Boolean(cableSub) && Boolean(internetSub)) || Boolean(bothSub);
                      const isCable = Boolean(cableSub) || (!internetSub && (sub?.serviceType === ServiceType.CABLE_TV || Boolean(client.macId || sub?.macId)));
                      const mac = client.macId || cableSub?.macId || cableSub?.boxNumber || bothSub?.macId || sub?.macId || sub?.boxNumber;

                      const cableProvName =
                        cableSub && typeof cableSub.providerId === 'object' && cableSub.providerId !== null
                          ? cableSub.providerId.name
                          : bothSub && typeof bothSub.providerId === 'object' && bothSub.providerId !== null
                          ? bothSub.providerId.name
                          : typeof sub?.providerId === 'object' && sub?.providerId !== null && (isCable || isBoth)
                          ? sub.providerId.name
                          : 'Asianet';

                      const internetProvName =
                        internetSub && typeof internetSub.providerId === 'object' && internetSub.providerId !== null
                          ? internetSub.providerId.name
                          : !isCable && typeof sub?.providerId === 'object' && sub?.providerId !== null
                          ? sub.providerId.name
                          : 'Broadband ISP';

                      const provName = isBoth
                        ? `${cableProvName} + ${internetProvName}`
                        : isCable
                        ? cableProvName
                        : internetProvName;

                      const whatsappUrl = isSuperAdmin
                        ? generateWhatsAppReminderUrl({
                            templates: settings?.reminderTemplates,
                            phone: client.whatsapp || client.phone || '',
                            clientName: client.name,
                            clientCode: client.clientCode,
                            macId: mac || 'N/A',
                            amountMinor: client.outstandingBalanceMinor,
                            monthlyAmountMinor: client.monthlyAmountMinor,
                            serviceType: isBoth ? 'Both Bundle' : isCable ? 'Cable TV' : 'Internet',
                            providerName: provName,
                            address: client.address,
                            businessName: settings?.businessName || 'Digital Cable Vision',
                          })
                        : '';

                      const isTempSuspended = client.status === ClientStatus.SUSPENDED_TEMPORARY;
                      const isPermSuspended = client.status === ClientStatus.SUSPENDED_PERMANENT;
                      const isScheduledAutoReactivate =
                        isTempSuspended && Boolean(client.suspension?.until);

                      const rowThemeClass = isScheduledAutoReactivate
                        ? 'bg-gradient-to-r from-amber-500/[0.11] via-amber-400/[0.06] to-cyan-500/[0.11] hover:from-amber-500/[0.18] hover:to-cyan-500/[0.18] backdrop-blur-sm'
                        : isTempSuspended
                        ? 'bg-amber-500/[0.09] hover:bg-amber-500/[0.15] backdrop-blur-sm'
                        : isPermSuspended
                        ? 'bg-rose-500/[0.09] hover:bg-rose-500/[0.15] backdrop-blur-sm'
                        : 'hover:bg-slate-200/40 dark:hover:bg-white/[0.04]';

                      const rowBorderAccentClass = isScheduledAutoReactivate
                        ? 'border-l-[3px] border-l-cyan-400/85'
                        : isTempSuspended
                        ? 'border-l-[3px] border-l-amber-400/85'
                        : isPermSuspended
                        ? 'border-l-[3px] border-l-rose-500/85'
                        : '';

                      const mobileStickyVariantClass = isScheduledAutoReactivate
                        ? 'sticky-glass-col-scheduled'
                        : isTempSuspended
                        ? 'sticky-glass-col-suspended'
                        : isPermSuspended
                        ? 'sticky-glass-col-permanent'
                        : '';

                      return (
                        <tr key={client._id} className={`group/row transition ${rowThemeClass}`}>
                          {/* Serial Number */}
                          <td
                            className={`py-3 px-1.5 text-center font-mono text-[11px] font-bold text-slate-400 dark:text-slate-500 whitespace-nowrap ${rowBorderAccentClass}`}
                          >
                            {String(serialNo).padStart(2, '0')}
                          </td>

                          {/* Client ID */}
                          <td className="py-3 px-2 text-center whitespace-nowrap">
                            <Link
                              href={`/clients/${client._id}`}
                              className="inline-flex items-center justify-center px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20 font-mono text-[11px] font-bold hover:underline"
                            >
                              {client.clientCode}
                            </Link>
                          </td>

                          {/* Client Name (Clickable to Profile / Dashboard) */}
                          <td className="py-3 px-2 text-center whitespace-nowrap">
                            <Link href={`/clients/${client._id}`} className="group inline-flex items-center justify-center">
                              <span className="font-bold text-slate-900 dark:text-[#F8FAFC] text-sm group-hover:text-cyan-500 transition">
                                {client.name}
                              </span>
                            </Link>
                          </td>

                          {/* Address (Dedicated Column) */}
                          <td className="py-3 px-2 text-center">
                            {client.address ? (
                              <div
                                className="mx-auto max-w-[210px] truncate text-xs text-slate-600 dark:text-slate-300"
                                title={client.address}
                              >
                                {client.address}
                              </div>
                            ) : (
                              <span className="text-slate-400 dark:text-slate-600">—</span>
                            )}
                          </td>

                          {/* Service & Provider */}
                          <td className="py-3 px-2 text-center whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1.5">
                              {isBoth ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25">
                                  Both (Cable + Net)
                                </span>
                              ) : isCable ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                                  Cable TV
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/25">
                                  Internet
                                </span>
                              )}
                              <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">{provName}</span>
                            </div>
                          </td>

                          {/* MAC ID (Separate Dedicated Column) */}
                          <td className="py-3 px-2 text-center whitespace-nowrap">
                            {mac ? (
                              <span
                                className="inline-flex items-center justify-center px-2 py-0.5 rounded-md font-mono text-[11px] font-semibold bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20 tracking-wider select-all"
                                title={`STB / Hardware MAC: ${mac}`}
                              >
                                {mac}
                              </span>
                            ) : (
                              <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-white/[0.04] text-slate-400 dark:text-slate-500 border border-slate-200/50 dark:border-white/5">
                                No MAC / Direct Line
                              </span>
                            )}
                          </td>

                          {/* Phone */}
                          <td className="py-3 px-2 text-center font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {client.phone}
                          </td>

                          {/* Tariff */}
                          <td className="py-3 px-2 text-center font-bold text-slate-900 dark:text-[#F8FAFC] whitespace-nowrap">
                            <Money amountMinor={client.monthlyAmountMinor} />
                          </td>

                          {/* Balance */}
                          <td className="py-3 px-2 text-center whitespace-nowrap">
                            {hasDue ? (
                              <div className="flex flex-col items-center justify-center">
                                <div className="text-rose-500 dark:text-rose-400 font-bold">
                                  <Money amountMinor={client.outstandingBalanceMinor} />
                                </div>
                                <span className="text-[9px] font-bold uppercase text-rose-500">Overdue</span>
                              </div>
                            ) : hasWallet ? (
                              <div className="flex flex-col items-center justify-center">
                                <div className="text-cyan-600 dark:text-cyan-400 font-bold">
                                  <Money amountMinor={client.walletBalanceMinor} />
                                </div>
                                <span className="text-[9px] font-bold uppercase text-cyan-500">Advance Wallet</span>
                              </div>
                            ) : (
                              <div className="inline-flex items-center justify-center gap-1 text-emerald-500 font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Paid Up</span>
                              </div>
                            )}
                          </td>

                          {/* Collected in Selected Period / All-Time */}
                          {showPeriodColumn && (
                            <td className="py-3 px-2 text-center whitespace-nowrap">
                              {(client.periodCollectedMinor ?? 0) > 0 ? (
                                <div className="flex flex-col items-center justify-center">
                                  <div className="text-emerald-600 dark:text-emerald-400 font-bold">
                                    <Money amountMinor={client.periodCollectedMinor || 0} />
                                  </div>
                                  <span className="text-[9px] text-slate-500 dark:text-slate-400 font-medium">
                                    {client.periodPaymentsCount || 1} receipt
                                    {(client.periodPaymentsCount || 1) === 1 ? '' : 's'}
                                    {client.lastCollectedAt
                                      ? ` • ${new Date(client.lastCollectedAt).toLocaleDateString('en-IN', {
                                          day: '2-digit',
                                          month: 'short',
                                        })}`
                                      : ''}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400">₹0.00</span>
                              )}
                            </td>
                          )}

                          {/* Account Status */}
                          <td className="py-3 px-2 text-center whitespace-nowrap">
                            {(() => {
                              const s = client.status || ClientStatus.ACTIVE;
                              if (s === ClientStatus.ACTIVE) {
                                return (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                                    Active
                                  </span>
                                );
                              }
                              if (s === ClientStatus.SUSPENDED_TEMPORARY) {
                                return (
                                  <div className="inline-flex flex-col items-center gap-0.5">
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                                        client.suspension?.until
                                          ? 'bg-gradient-to-r from-amber-500/20 to-cyan-500/20 text-amber-600 dark:text-amber-300 border-cyan-500/35'
                                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25'
                                      }`}
                                      title={
                                        client.suspension?.until
                                          ? `Scheduled Auto-Activation: ${new Date(
                                              client.suspension.until
                                            ).toLocaleString('en-IN')}`
                                          : 'Temporarily Suspended'
                                      }
                                    >
                                      Suspended
                                    </span>
                                    {client.suspension?.until && (
                                      <span className="text-[9px] font-bold text-cyan-600 dark:text-cyan-300">
                                        Auto:{' '}
                                        {new Date(client.suspension.until).toLocaleDateString(
                                          'en-IN',
                                          {
                                            day: '2-digit',
                                            month: 'short',
                                          }
                                        )}
                                      </span>
                                    )}
                                  </div>
                                );
                              }
                              return (
                                <span
                                  className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-500/15 text-rose-500 border border-rose-500/25"
                                  title={s}
                                >
                                  {s === ClientStatus.SUSPENDED_PERMANENT ? 'Barred' : s}
                                </span>
                              );
                            })()}
                          </td>

                          {/* Collection Mode */}
                          <td className="py-3 px-2 text-center whitespace-nowrap">
                            {client.collectionType === 'ONLINE' ? (
                              <div className="inline-flex flex-col items-center gap-0.5">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/25">
                                  <Globe className="w-3 h-3 text-purple-500" />
                                  <span>Online Pay</span>
                                </span>
                                <span className="text-[9px] text-slate-400 dark:text-slate-500 font-medium">Direct / Admin</span>
                              </div>
                            ) : (
                              <div className="inline-flex flex-col items-center gap-0.5">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25">
                                  <UserCheck className="w-3 h-3 text-emerald-500" />
                                  <span>Agent Pay</span>
                                </span>
                                <span
                                  className="text-[9px] font-semibold text-slate-600 dark:text-slate-300 truncate max-w-[110px]"
                                  title={typeof client.assignedAgentId === 'object' && client.assignedAgentId?.name ? client.assignedAgentId.name : 'Field Agent'}
                                >
                                  {typeof client.assignedAgentId === 'object' && client.assignedAgentId?.name ? client.assignedAgentId.name : 'Field Agent'}
                                </span>
                              </div>
                            )}
                          </td>

                          {/* Actions Column (sticky 3-dot on mobile < md, transparent inline column on md+) */}
                          <td
                            className={`py-3 px-1.5 md:px-2 text-center whitespace-nowrap max-md:sticky max-md:right-0 max-md:z-10 sticky-glass-col ${mobileStickyVariantClass}`}
                          >
                            {/* Mobile (< md): Single compact 3-dot trigger opening all client actions */}
                            <div className="flex md:hidden items-center justify-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setMobileActionTarget({
                                    client,
                                    whatsappUrl,
                                    hasDue,
                                    provName: provName || 'Subscription',
                                  })
                                }
                                aria-label={`Open actions for ${client.name}`}
                                className={`relative w-8 h-8 rounded-full inline-flex items-center justify-center transition cursor-pointer ${
                                  user?.role === UserRole.COLLECTION_AGENT &&
                                  client.collectionEditUnlock?.isUnlocked
                                    ? 'border border-amber-400/50 bg-amber-500/20 text-amber-500 dark:text-amber-300 animate-pulse'
                                    : 'glass-pill text-slate-600 dark:text-slate-200 hover:text-cyan-500 dark:hover:text-cyan-300'
                                }`}
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Tablet / Desktop (md+): Inline action controls inside sticky right column */}
                            <div className="hidden md:inline-flex items-center justify-center">
                            {user?.role === UserRole.COLLECTION_AGENT ? (
                              <div className="inline-flex items-center justify-center gap-1.5">
                                {/* Collection Agent Action 1: View Dashboard */}
                                <Tooltip content="View Client 360° Profile & Billing Calendar">
                                  <Link
                                    href={`/clients/${client._id}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-cyan-500/25 bg-cyan-500/10 hover:bg-cyan-500 text-cyan-600 dark:text-cyan-400 hover:text-white transition text-xs font-bold shadow-xs cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>Dashboard</span>
                                  </Link>
                                </Tooltip>

                                {/* Collection Agent Action 2: Collect Payment (1 time per cycle lock) */}
                                {client.collectionEditUnlock?.isUnlocked ? (
                                  <Tooltip content="Super Admin approved payment correction. Click to edit previous entry.">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedClient(client);
                                        setIsModalOpen(true);
                                      }}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 transition cursor-pointer animate-pulse"
                                    >
                                      <Unlock className="w-3.5 h-3.5 stroke-[2.5]" />
                                      <span>Edit</span>
                                    </button>
                                  </Tooltip>
                                ) : client.collectionEditUnlock?.requestedAt && !client.collectionEditUnlock?.isUnlocked ? (
                                  <Tooltip content="Edit request submitted to Super Admin. Click to view status or cooldown.">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedClient(client);
                                        setIsModalOpen(true);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-[11px] font-bold cursor-pointer transition"
                                    >
                                      <Clock className="w-3.5 h-3.5" />
                                      <span>Pending</span>
                                    </button>
                                  </Tooltip>
                                ) : client.collectionEditUnlock?.paymentId || (client.outstandingBalanceMinor ?? 0) === 0 ? (
                                  <Tooltip content="Payment already recorded for current cycle. Click to view or request edit.">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedClient(client);
                                        setIsModalOpen(true);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold cursor-pointer transition"
                                    >
                                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                      <span>Collected</span>
                                    </button>
                                  </Tooltip>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedClient(client);
                                      setIsModalOpen(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 text-xs font-bold shadow-md shadow-emerald-500/20 transition cursor-pointer"
                                  >
                                    <CreditCard className="w-3.5 h-3.5 stroke-[2.5]" />
                                    <span>Collect</span>
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="inline-flex items-center justify-center gap-1">
                                {/* 1. View Profile */}
                                <Tooltip content="View Client 360° Profile & Ledger">
                                  <Link
                                    href={`/clients/${client._id}`}
                                    className="p-1.5 rounded-lg border border-cyan-500/20 bg-cyan-500/10 hover:bg-cyan-500 text-cyan-600 dark:text-cyan-400 hover:text-white transition inline-flex items-center justify-center cursor-pointer shadow-xs"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </Link>
                                </Tooltip>

                                {/* 2. Edit Profile — Direct link to the full Edit Page */}
                                <Tooltip content="Edit Client Profile & Hardware Configuration">
                                  <Link
                                    href={`/clients/${client._id}/edit`}
                                    className="p-1.5 rounded-lg border border-indigo-500/20 bg-indigo-500/10 hover:bg-indigo-500 text-indigo-600 dark:text-indigo-400 hover:text-white transition inline-flex items-center justify-center cursor-pointer shadow-xs"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </Link>
                                </Tooltip>

                                {/* 3. Delete / Archive Account */}
                                <Tooltip
                                  content={
                                    hasDue
                                      ? `Cannot Delete: Outstanding balance of ${formatMinor(client.outstandingBalanceMinor)} pending`
                                      : 'Archive Client Account'
                                  }
                                >
                                  <button
                                    type="button"
                                    onClick={() => handleOpenDelete(client)}
                                    disabled={hasDue}
                                    className={`p-1.5 rounded-lg border transition inline-flex items-center justify-center shadow-xs ${
                                      hasDue
                                        ? 'border-slate-300/40 dark:border-white/5 bg-slate-100 dark:bg-white/[0.02] text-slate-400/40 cursor-not-allowed opacity-40'
                                        : 'border-rose-500/20 bg-rose-500/10 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white cursor-pointer'
                                    }`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </Tooltip>

                                {/* 4. WhatsApp Payment Reminder Notification - Super Admin Only */}
                                {isSuperAdmin && (
                                  hasDue ? (
                                    <Tooltip content={`Dispatch WhatsApp Payment Reminder (Due: ${formatMinor(client.outstandingBalanceMinor)})`}>
                                      <a
                                        href={whatsappUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="p-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-[#25D366] text-emerald-600 dark:text-emerald-400 hover:text-white transition inline-flex items-center justify-center cursor-pointer shadow-xs"
                                      >
                                        <WhatsAppIcon className="w-3.5 h-3.5" />
                                      </a>
                                    </Tooltip>
                                  ) : (
                                    <Tooltip content="Account Settled — No Overdue Reminders">
                                      <span className="p-1.5 rounded-lg border border-slate-300/40 dark:border-white/5 bg-slate-100 dark:bg-white/[0.02] text-slate-400/30 inline-flex items-center justify-center cursor-not-allowed opacity-30 select-none shadow-xs">
                                        <WhatsAppIcon className="w-3.5 h-3.5" />
                                      </span>
                                    </Tooltip>
                                  )
                                )}
                              </div>
                            )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Standard Enterprise Pagination */}
              <Pagination
                currentPage={currentPage}
                totalItems={filteredClients.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
                pageSizeOptions={[10, 25, 50]}
                itemLabel="clients"
              />
            </>
          )}
        </div>



        {/* Collection Modal for Cash/UPI Collections */}
        <CollectionModal
          isOpen={isModalOpen}
          client={selectedClient}
          onClose={() => {
            setIsModalOpen(false);
            setSelectedClient(null);
          }}
          onSuccess={() => void fetchClients()}
        />

        {/* ─── Mobile 3-Dot Client Action Sheet ─── */}
        {mobileActionTarget && (
          <div
            className="fixed inset-0 z-50 md:hidden flex items-end justify-center bg-slate-950/65 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={() => setMobileActionTarget(null)}
          >
            <div
              className="w-full max-w-md rounded-t-3xl glass-sheet p-5 pb-7 space-y-3 shadow-2xl animate-in slide-in-from-bottom-6 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Sheet Drag Handle & Client Context */}
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-white/20 mx-auto -mt-1 mb-2" />
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                      {mobileActionTarget.client.name}
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20 font-mono text-[10px] font-bold shrink-0">
                      {mobileActionTarget.client.clientCode}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {mobileActionTarget.provName} •{' '}
                    {mobileActionTarget.hasDue ? (
                      <span className="font-bold text-rose-500">
                        Due {formatMinor(mobileActionTarget.client.outstandingBalanceMinor)}
                      </span>
                    ) : (
                      <span className="font-bold text-emerald-500">All Settled</span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileActionTarget(null)}
                  aria-label="Close actions menu"
                  className="p-1.5 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Role-Aware Client Actions */}
              <div className="space-y-2 text-xs">
                {user?.role === UserRole.COLLECTION_AGENT ? (
                  <>
                    {/* Collection Agent: Collect / Edit / Pending / Collected */}
                    <button
                      type="button"
                      onClick={() => {
                        const target = mobileActionTarget.client;
                        setMobileActionTarget(null);
                        setSelectedClient(target);
                        setIsModalOpen(true);
                      }}
                      className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl border font-bold transition cursor-pointer ${
                        mobileActionTarget.client.collectionEditUnlock?.isUnlocked
                          ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md shadow-amber-500/20'
                          : mobileActionTarget.client.collectionEditUnlock?.requestedAt &&
                            !mobileActionTarget.client.collectionEditUnlock?.isUnlocked
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                          : mobileActionTarget.client.collectionEditUnlock?.paymentId ||
                            (mobileActionTarget.client.outstandingBalanceMinor ?? 0) === 0
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          : 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        {mobileActionTarget.client.collectionEditUnlock?.isUnlocked ? (
                          <Unlock className="w-4 h-4" />
                        ) : mobileActionTarget.client.collectionEditUnlock?.requestedAt &&
                          !mobileActionTarget.client.collectionEditUnlock?.isUnlocked ? (
                          <Clock className="w-4 h-4" />
                        ) : mobileActionTarget.client.collectionEditUnlock?.paymentId ||
                          (mobileActionTarget.client.outstandingBalanceMinor ?? 0) === 0 ? (
                          <Check className="w-4 h-4" />
                        ) : (
                          <CreditCard className="w-4 h-4" />
                        )}
                        <span>
                          {mobileActionTarget.client.collectionEditUnlock?.isUnlocked
                            ? 'Edit Unlocked Collection'
                            : mobileActionTarget.client.collectionEditUnlock?.requestedAt &&
                              !mobileActionTarget.client.collectionEditUnlock?.isUnlocked
                            ? 'Pending Edit Approval'
                            : mobileActionTarget.client.collectionEditUnlock?.paymentId ||
                              (mobileActionTarget.client.outstandingBalanceMinor ?? 0) === 0
                            ? 'Collected (View / Request Edit)'
                            : `Collect Payment (${formatMinor(mobileActionTarget.client.outstandingBalanceMinor)})`}
                        </span>
                      </span>
                    </button>

                    {/* Collection Agent: View Dashboard */}
                    <Link
                      href={`/clients/${mobileActionTarget.client._id}`}
                      onClick={() => setMobileActionTarget(null)}
                      className="w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 font-bold transition"
                    >
                      <Eye className="w-4 h-4" />
                      <span>View Client 360° Dashboard</span>
                    </Link>
                  </>
                ) : (
                  <>
                    {/* Admin / Super Admin: 1. View 360 Profile */}
                    <Link
                      href={`/clients/${mobileActionTarget.client._id}`}
                      onClick={() => setMobileActionTarget(null)}
                      className="w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 font-bold transition"
                    >
                      <Eye className="w-4 h-4" />
                      <span>View Client 360° Profile &amp; Ledger</span>
                    </Link>

                    {/* 2. Edit Profile */}
                    <Link
                      href={`/clients/${mobileActionTarget.client._id}/edit`}
                      onClick={() => setMobileActionTarget(null)}
                      className="w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl border border-indigo-500/25 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-bold transition"
                    >
                      <Pencil className="w-4 h-4" />
                      <span>Edit Client Profile &amp; Hardware</span>
                    </Link>

                    {/* 3. WhatsApp Reminder (Super Admin Only) */}
                    {isSuperAdmin &&
                      (mobileActionTarget.hasDue ? (
                        <a
                          href={mobileActionTarget.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setMobileActionTarget(null)}
                          className="w-full flex items-center justify-between px-4 py-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold transition"
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <WhatsAppIcon className="w-4 h-4" />
                            <span>Send WhatsApp Payment Reminder</span>
                          </span>
                          <span className="text-[11px] font-black">
                            {formatMinor(mobileActionTarget.client.outstandingBalanceMinor)}
                          </span>
                        </a>
                      ) : (
                        <div className="w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100/60 dark:bg-white/[0.03] text-slate-400 font-semibold opacity-60">
                          <WhatsAppIcon className="w-4 h-4" />
                          <span>WhatsApp Reminder (Account Settled)</span>
                        </div>
                      ))}

                    {/* 4. Archive / Delete Account */}
                    <button
                      type="button"
                      disabled={mobileActionTarget.hasDue}
                      onClick={() => {
                        const target = mobileActionTarget.client;
                        setMobileActionTarget(null);
                        handleOpenDelete(target);
                      }}
                      className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl border font-bold transition ${
                        mobileActionTarget.hasDue
                          ? 'border-slate-200 dark:border-white/10 bg-slate-100/60 dark:bg-white/[0.03] text-slate-400 opacity-50 cursor-not-allowed'
                          : 'border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 cursor-pointer'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Trash2 className="w-4 h-4" />
                        <span>Archive Client Account</span>
                      </span>
                      {mobileActionTarget.hasDue && (
                        <span className="text-[10px] font-semibold">Pending dues</span>
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ─── Delete / Archive Client Modal ─── */}
        {isDeleteModalOpen && deletingClient && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
            <div className="w-full max-w-md rounded-3xl glass-panel p-6 shadow-2xl border border-rose-500/30 space-y-4 animate-in zoom-in-95 duration-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-500/25 flex items-center justify-center text-rose-500 shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Archive Client Account
                  </h3>
                  <p className="text-xs text-rose-500 font-semibold">
                    Permanent accounting audit preservation
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-500/5 border border-rose-500/20 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Client:</span>
                  <span className="font-bold text-slate-900 dark:text-white">{deletingClient.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Client Code:</span>
                  <span className="font-mono text-cyan-600 dark:text-cyan-400 font-bold">{deletingClient.clientCode}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Outstanding Balance:</span>
                  <span className="font-bold text-emerald-500">₹0.00 (All Clear)</span>
                </div>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                In compliance with financial audit integrity, this client account will be soft-deleted. The line will be decommissioned and removed from active client listings, but all historical ledger receipts will remain preserved.
              </p>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={isSubmittingDelete}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-600/30 transition cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmittingDelete ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Archiving...</span>
                    </>
                  ) : (
                    <span>Confirm Archive</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
