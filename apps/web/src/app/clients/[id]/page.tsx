'use client';

import React, { useState, useEffect, useMemo, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { apiClient, formatErrorMessage } from '@/lib/api-client';
import { AppShell } from '@/components/AppShell';
import { Money, formatMinor } from '@/components/Money';
import { Tooltip } from '@/components/Tooltip';
import {
  CollectionModal,
  type CollectionClient,
} from '@/features/collections/CollectionModal';
import {
  ReceiptModal,
  downloadPaymentInvoicePdf,
  type ReceiptPaymentData,
} from '@/features/collections/ReceiptModal';
import {
  ClientStatus,
  ServiceType,
  UserRole,
  SuspensionType,
  generateWhatsAppReminderUrl,
  type ReminderTemplatesConfig,
} from '@cabledesk/shared';
import { toast } from 'sonner';
import {
  ArrowLeft,
  User,
  Phone,
  MessageCircle,
  MapPin,
  Calendar,
  CreditCard,
  Wallet,
  Receipt,
  Tv,
  Wifi,
  Zap,
  CheckCircle2,
  AlertTriangle,
  Send,
  RefreshCw,
  Copy,
  ExternalLink,
  ShieldAlert,
  Plus,
  Loader2,
  FileText,
  History,
  Check,
  PauseCircle,
  PlayCircle,
  Download,
  UserCheck,
  Layers,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  CalendarX2,
  Table,
  Clock,
  Unlock,
  Pencil,
  Globe,
} from 'lucide-react';

const isClientSuspended = (status: ClientStatus | string) =>
  status === (ClientStatus.SUSPENDED_TEMPORARY as string) ||
  status === (ClientStatus.SUSPENDED_PERMANENT as string) ||
  status === 'SUSPENDED';

function formatDayDateTime(dateInput: string | Date): string {
  return new Date(dateInput).toLocaleString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDayDate(dateInput: string | Date): string {
  return new Date(dateInput).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function toLocalDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDeadlineDateAfterDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toLocalDateInput(d);
}

function getDeadlineDateAfterMonths(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return toLocalDateInput(d);
}

function computeNextDayActivationTimestamp(
  deadlineDateStr: string,
  activationTimeStr: string = '00:00'
): Date | null {
  if (!deadlineDateStr) return null;
  const parts = deadlineDateStr.split('-').map((n) => parseInt(n, 10));
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (!y || !m || !d) return null;
  const [hhStr, mmStr] = (activationTimeStr || '00:00').split(':');
  const hh = parseInt(hhStr || '0', 10) || 0;
  const mm = parseInt(mmStr || '0', 10) || 0;
  // Deadline day passes -> activates at next day starting (d + 1) at chosen time (default 00:00)
  return new Date(y, m - 1, d + 1, hh, mm, 0, 0);
}

function formatPausedDuration(fromInput: string | Date, toInput?: string | Date): string {
  const start = new Date(fromInput).getTime();
  const end = toInput ? new Date(toInput).getTime() : Date.now();
  const diffMs = Math.max(0, end - start);
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (days === 0) {
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    return hours > 0 ? `${hours} hr${hours === 1 ? '' : 's'}` : 'Same day';
  }
  if (days < 30) {
    return `${days} day${days === 1 ? '' : 's'}`;
  }
  const months = Math.floor(days / 30);
  const remDays = days % 30;
  return remDays > 0
    ? `${months} mo ${remDays} d`
    : `${months} month${months === 1 ? '' : 's'}`;
}

interface Client360Data {
  client: {
    _id: string;
    clientCode: string;
    name: string;
    phone: string;
    whatsapp?: string;
    email?: string;
    address: string;
    collectionType?: 'ONLINE' | 'AGENT';
    assignedAgentId?: {
      _id: string;
      name: string;
      email?: string;
      phone?: string;
      role: string;
    } | string;
    subscriptions: Array<{
      serviceType: ServiceType;
      providerId: {
        _id: string;
        name: string;
        code?: string;
      } | string;
      planId?: {
        _id: string;
        name: string;
        priceMinor?: number;
      } | string;
      planName?: string;
      planAmountSnapshotMinor: number;
      boxNumber?: string;
      macId?: string;
      additionalProviderIds?: Array<{ _id: string; name: string } | string>;
      startedAt?: string;
      isActive: boolean;
    }>;
    monthlyAmountMinor: number;
    walletBalanceMinor: number;
    outstandingBalanceMinor: number;
    status: ClientStatus;
    activationDate: string;
    billingStartMonth?: {
      year: number;
      month: number;
    };
    macId?: string;
    additionalProviderIds?: Array<{ _id: string; name: string } | string>;
    suspension?: {
      type: SuspensionType;
      reason: string;
      from: string;
      until?: string;
      suspendedAt?: string;
      preActivationNotifiedAt?: string;
      by?: { _id: string; name: string; role?: string } | string;
    };
    lastReactivatedAt?: string;
    suspensionHistory?: Array<{
      _id?: string;
      type: SuspensionType;
      reason: string;
      from: string;
      until?: string;
      by?: { _id: string; name: string; role?: string } | string;
      suspendedAt: string;
      billingPausedFromMonth?: { year: number; month: number };
      resumedAt?: string;
      resumedBy?: { _id: string; name: string; role?: string } | string;
      resumptionType?: 'MANUAL' | 'AUTOMATIC';
      resumedNote?: string;
      billingResumedFromMonth?: { year: number; month: number };
    }>;
    remarks?: Array<{
      _id: string;
      text: string;
      createdBy?: {
        _id: string;
        name: string;
        role?: string;
      } | string;
      createdAt: string;
    }>;
    collectionEditUnlock?: {
      isUnlocked: boolean;
      targetMonth?: { year: number; month: number };
      paymentId?: string;
      unlockedBy?: { _id: string; name: string } | string;
      unlockedAt?: string;
      reason?: string;
      requestedBy?: string;
      requestedAt?: string;
      requestNote?: string;
    };
    notes?: string;
    createdAt?: string;
    updatedAt?: string;
  };
  calendarGrid: {
    year: number;
    months: Array<{
      month: number;
      monthName: string;
      status:
        | 'PAID'
        | 'PARTIAL'
        | 'UNPAID'
        | 'WAIVED'
        | 'SUSPENDED'
        | 'UPCOMING'
        | 'FUTURE'
        | 'NOT_ACTIVE'
        | 'UNBILLED';
      statusLabel?: string;
      note?: string;
      billedMinor: number;
      paidMinor: number;
      waivedMinor: number;
      outstandingMinor: number;
      dueDate?: string;
      paidDate?: string;
      collectedBy?: string;
      walletUsedMinor?: number;
      walletCreditedMinor?: number;
      isCurrentMonth?: boolean;
      isBeforeActivation?: boolean;
      isFuture?: boolean;
      suspensionInfo?: {
        type: SuspensionType;
        reason: string;
        from: string;
        until?: string;
        resumedAt?: string;
      };
    }>;
    yearSummary: {
      totalBilledMinor: number;
      totalPaidMinor: number;
      totalWaivedMinor: number;
      totalOutstandingMinor: number;
      collectionRatePercent?: number;
      activeMonthsCount?: number;
      settledMonthsCount?: number;
      pendingMonthsCount?: number;
      preActiveMonthsCount?: number;
      upcomingMonthsCount?: number;
      suspendedMonthsCount?: number;
    };
  };
  recentPayments: Array<{
    _id: string;
    receiptNo?: string;
    amountReceivedMinor?: number;
    amountMinor?: number;
    paymentMethod?: string;
    method?: string;
    referenceNo?: string;
    source?: string;
    remarks?: string;
    collectedAt?: string;
    targetMonth?: { year: number; month: number };
    allocations?: ReceiptPaymentData['allocations'];
    excessToWalletMinor?: number;
    agentId?: {
      _id: string;
      name: string;
      role?: string;
    };
    receivedBy?: {
      _id: string;
      name: string;
      role?: string;
    };
    createdAt: string;
  }>;
  recentLedgerEntries: Array<{
    _id: string;
    entryType: string;
    debitMinor: number;
    creditMinor: number;
    description: string;
    occurredAt: string;
    createdBy?: {
      _id: string;
      name: string;
    };
  }>;
  recentWalletTransactions: Array<{
    _id: string;
    type: string;
    amountMinor: number;
    direction: 'IN' | 'OUT';
    balanceAfterMinor: number;
    note?: string;
    createdAt: string;
    createdBy?: {
      _id: string;
      name: string;
    };
  }>;
}

export default function ClientProfileDashboardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const clientId = resolvedParams.id;
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [data, setData] = useState<Client360Data | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [activeTab, setActiveTab] = useState<'calendar' | 'payments' | 'profile' | 'wallet' | 'ledger' | 'remarks'>('calendar');
  const [calendarViewMode, setCalendarViewMode] = useState<'grid' | 'table'>('grid');
  const [calendarStatusFilter, setCalendarStatusFilter] = useState<'all' | 'active' | 'pending' | 'settled' | 'suspended'>('all');
  const [calendarScope, setCalendarScope] = useState<'focus' | 'all'>('focus');

  // Quick Action Modals
  const [isCollectionModalOpen, setIsCollectionModalOpen] = useState(false);
  const [newRemarkText, setNewRemarkText] = useState('');
  const [isPostingRemark, setIsPostingRemark] = useState(false);
  const [copiedMac, setCopiedMac] = useState(false);

  // Super Admin Suspension & Reactivation Modal state
  const [isSuspendModalOpen, setIsSuspendModalOpen] = useState(false);
  const [suspendType, setSuspendType] = useState<SuspensionType>(SuspensionType.TEMPORARY);
  const [suspendAutoMode, setSuspendAutoMode] = useState<'SCHEDULED' | 'MANUAL'>('SCHEDULED');
  const [suspendDeadlineDate, setSuspendDeadlineDate] = useState<string>(() =>
    getDeadlineDateAfterMonths(1)
  );
  const [suspendActivationTime, setSuspendActivationTime] = useState<string>('00:00');
  const [suspendConfirmationName, setSuspendConfirmationName] = useState('');
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendActionNow, setSuspendActionNow] = useState<Date>(() => new Date());
  const [isReinstateModalOpen, setIsReinstateModalOpen] = useState(false);
  const [reinstateNote, setReinstateNote] = useState('');
  const [isSubmittingSuspension, setIsSubmittingSuspension] = useState(false);

  // Professional Printable & Downloadable Digital Receipt Modal state
  const [selectedReceiptPayment, setSelectedReceiptPayment] = useState<ReceiptPaymentData | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isApprovingEdit, setIsApprovingEdit] = useState(false);
  const [isRevokingEdit, setIsRevokingEdit] = useState(false);

  // Settings state for dynamic WhatsApp reminder templates
  const [settings, setSettings] = useState<{
    reminderTemplates?: ReminderTemplatesConfig;
    businessName?: string;
  } | null>(null);

  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.replace('/auth/login');
    }
  }, [user, isAuthLoading, router]);

  const fetchClient360 = async (yearToFetch: number = selectedYear, showSpinner = true) => {
    if (showSpinner) setIsLoading(true);
    else setIsRefreshing(true);

    try {
      const [res, settingsRes] = await Promise.allSettled([
        apiClient<Client360Data>(`/api/v1/clients/${clientId}/360?year=${yearToFetch}`),
        apiClient<{ reminderTemplates?: ReminderTemplatesConfig; businessName?: string }>('/api/v1/settings'),
      ]);
      if (res.status === 'fulfilled' && res.value?.data) {
        setData(res.value.data);
      }
      if (settingsRes.status === 'fulfilled' && settingsRes.value?.data) {
        setSettings(settingsRes.value.data);
      }
    } catch (err: unknown) {
      const formatted = formatErrorMessage(err, 'Failed to load client 360 profile');
      toast.error(formatted.title, {
        description: formatted.suggestion
          ? `${formatted.message} ${formatted.suggestion}`
          : formatted.message,
      });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (user && clientId) {
      void fetchClient360(selectedYear, true);
    }
  }, [user, clientId, selectedYear]);

  // Handle Adding Internal Remark
  const handleAddRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRemarkText.trim()) return;

    setIsPostingRemark(true);
    try {
      const res = await apiClient(`/api/v1/clients/${clientId}/remarks`, {
        method: 'POST',
        body: JSON.stringify({ text: newRemarkText.trim() }),
      });
      if (res.success) {
        toast.success('Internal note recorded');
        setNewRemarkText('');
        void fetchClient360(selectedYear, false);
      }
    } catch {
      toast.error('Failed to post remark');
    } finally {
      setIsPostingRemark(false);
    }
  };

  // Super Admin Collection Edit Authorization Handlers
  const handleApproveEdit = async () => {
    if (!data?.client) return;
    setIsApprovingEdit(true);
    try {
      await apiClient(`/api/v1/clients/${data.client._id}/approve-collection-edit`, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Approved by Super Admin',
        }),
      });
      toast.success('Collection edit approved for field agent!');
      void fetchClient360(selectedYear, false);
    } catch (err: unknown) {
      const formatted = formatErrorMessage(err, 'Failed to approve edit');
      toast.error(formatted.title, {
        description: formatted.suggestion
          ? `${formatted.message} ${formatted.suggestion}`
          : formatted.message,
      });
    } finally {
      setIsApprovingEdit(false);
    }
  };

  const handleRevokeEdit = async () => {
    if (!data?.client) return;
    setIsRevokingEdit(true);
    try {
      await apiClient(`/api/v1/clients/${data.client._id}/revoke-collection-edit`, {
        method: 'POST',
      });
      toast.success('Collection edit permission revoked.');
      void fetchClient360(selectedYear, false);
    } catch (err: unknown) {
      const formatted = formatErrorMessage(err, 'Failed to revoke edit');
      toast.error(formatted.title, {
        description: formatted.suggestion
          ? `${formatted.message} ${formatted.suggestion}`
          : formatted.message,
      });
    } finally {
      setIsRevokingEdit(false);
    }
  };

  // Handle Client Suspension / Reinstatement (Super Admin only)
  const handleToggleSuspension = async () => {
    if (!data) return;
    const isCurrentlySuspended = isClientSuspended(data.client.status);

    setIsSubmittingSuspension(true);
    try {
      if (isCurrentlySuspended) {
        const res = await apiClient(`/api/v1/clients/${clientId}/reinstate`, {
          method: 'POST',
          body: JSON.stringify({
            note: reinstateNote.trim() || undefined,
          }),
        });
        if (res.success) {
          toast.success(`Client ${data.client.name} reactivated & billing restarted`);
          setIsReinstateModalOpen(false);
          setReinstateNote('');
          void fetchClient360(selectedYear, false);
        }
      } else {
        if (!suspendReason.trim() || suspendReason.trim().length < 3) {
          toast.error('Please specify a valid suspension reason (at least 3 characters)');
          setIsSubmittingSuspension(false);
          return;
        }
        if (
          suspendType === SuspensionType.PERMANENT &&
          suspendConfirmationName.trim() !== data.client.name.trim()
        ) {
          toast.error('Confirmation name must exactly match the client name');
          setIsSubmittingSuspension(false);
          return;
        }
        let untilIso: string | undefined;
        if (suspendType === SuspensionType.TEMPORARY && suspendAutoMode === 'SCHEDULED') {
          if (!suspendDeadlineDate) {
            toast.error('Please select a deadline date for scheduled auto-activation');
            setIsSubmittingSuspension(false);
            return;
          }
          const scheduledAt = computeNextDayActivationTimestamp(
            suspendDeadlineDate,
            suspendActivationTime
          );
          if (!scheduledAt || scheduledAt.getTime() <= Date.now()) {
            toast.error('Scheduled activation date & time must be in the future');
            setIsSubmittingSuspension(false);
            return;
          }
          untilIso = scheduledAt.toISOString();
        }

        const res = await apiClient(`/api/v1/clients/${clientId}/suspend`, {
          method: 'POST',
          body: JSON.stringify({
            type: suspendType,
            reason: suspendReason.trim(),
            until: untilIso,
            confirmationName:
              suspendType === SuspensionType.PERMANENT
                ? suspendConfirmationName.trim()
                : undefined,
          }),
        });
        if (res.success) {
          toast.success(
            untilIso
              ? `Client ${data.client.name} suspended until ${formatDayDate(
                  new Date(`${suspendDeadlineDate}T00:00:00`)
                )} (auto-activates ${formatDayDateTime(untilIso)})`
              : `Client ${data.client.name} suspended & monthly billing stopped`
          );
          setIsSuspendModalOpen(false);
          setSuspendReason('');
          setSuspendDeadlineDate(getDeadlineDateAfterMonths(1));
          setSuspendActivationTime('00:00');
          setSuspendAutoMode('SCHEDULED');
          setSuspendConfirmationName('');
          setSuspendType(SuspensionType.TEMPORARY);
          void fetchClient360(selectedYear, false);
        }
      }
    } catch (err: unknown) {
      const formatted = formatErrorMessage(err, 'Failed to update client status');
      toast.error(formatted.title, {
        description: formatted.suggestion
          ? `${formatted.message} ${formatted.suggestion}`
          : formatted.message,
      });
    } finally {
      setIsSubmittingSuspension(false);
    }
  };

  const copyToClipboard = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedMac(true);
    setTimeout(() => setCopiedMac(false), 2000);
    toast.success('MAC ID copied to clipboard');
  };

  const now = new Date();
  const currentMonthNum = now.getMonth() + 1;
  const currentMonthData = data?.calendarGrid?.months?.find((m) => m.isCurrentMonth || m.month === currentMonthNum);
  const hasCycleCollected = Boolean(
    (currentMonthData?.paidMinor ?? 0) > 0 ||
    (data?.client?.outstandingBalanceMinor ?? 0) === 0 ||
    Boolean(data?.client?.collectionEditUnlock?.paymentId)
  );

  // Convert client data for collection modal compatibility
  const collectionClient: CollectionClient | null = useMemo(() => {
    if (!data) return null;
    const c = data.client;
    return {
      _id: c._id,
      clientCode: c.clientCode,
      name: c.name,
      phone: c.phone,
      whatsapp: c.whatsapp,
      address: c.address,
      monthlyAmountMinor: c.monthlyAmountMinor,
      outstandingBalanceMinor: c.outstandingBalanceMinor,
      walletBalanceMinor: c.walletBalanceMinor,
      status: c.status,
      hasCycleCollected,
      macId: c.macId || c.subscriptions?.[0]?.macId,
      subscriptions: c.subscriptions,
      collectionEditUnlock: c.collectionEditUnlock,
    };
  }, [data, hasCycleCollected]);

  // Calendar Navigation & Helpers
  const handlePrevYear = () => {
    setSelectedYear((prev) => prev - 1);
  };
  const handleNextYear = () => {
    setSelectedYear((prev) => prev + 1);
  };

  const currentSystemYear = new Date().getFullYear();
  const availableYears = [currentSystemYear + 1, currentSystemYear, currentSystemYear - 1, currentSystemYear - 2];

  // Month sets for Focus View (Previous, Current, Next, plus any overdue) vs All 12 Months
  const displayedMonths = useMemo(() => {
    if (!data?.calendarGrid?.months) return [];
    const all = data.calendarGrid.months;

    let baseList = all;
    if (calendarScope === 'focus') {
      const isSelectedCurrentYear = selectedYear === currentSystemYear;
      if (isSelectedCurrentYear) {
        const prevMonthNum = currentMonthNum - 1;
        const nextMonthNum = currentMonthNum + 1;

        baseList = all.filter((m) => {
          // Always include current month
          if (m.month === currentMonthNum || m.isCurrentMonth) return true;
          // Always include previous month
          if (m.month === prevMonthNum) return true;
          // Always include next month
          if (m.month === nextMonthNum) return true;
          // Always include any month with outstanding dues or suspended cycles
          if (
            m.outstandingMinor > 0 ||
            m.status === 'UNPAID' ||
            m.status === 'PARTIAL' ||
            m.status === 'SUSPENDED'
          ) {
            return true;
          }
          return false;
        });
      } else {
        // In past/future years, show cycles that had activity, dues, or suspensions
        const withActivity = all.filter((m) => m.status !== 'NOT_ACTIVE' && m.status !== 'FUTURE');
        baseList = withActivity.length > 0 ? withActivity : all.slice(0, 3);
      }
    }

    // Apply status filter if active
    if (calendarStatusFilter === 'active') {
      return baseList.filter(
        (m) =>
          m.status !== 'NOT_ACTIVE' &&
          m.status !== 'FUTURE' &&
          m.status !== 'UPCOMING' &&
          m.status !== 'SUSPENDED'
      );
    }
    if (calendarStatusFilter === 'pending') {
      return baseList.filter((m) => m.status === 'UNPAID' || m.status === 'PARTIAL');
    }
    if (calendarStatusFilter === 'settled') {
      return baseList.filter((m) => m.status === 'PAID' || m.status === 'WAIVED');
    }
    if (calendarStatusFilter === 'suspended') {
      return all.filter((m) => m.status === 'SUSPENDED');
    }
    return baseList;
  }, [data?.calendarGrid?.months, calendarScope, selectedYear, currentSystemYear, currentMonthNum, calendarStatusFilter]);

  const filteredMonths = displayedMonths;
  const hiddenMonthsCount = Math.max(0, (data?.calendarGrid?.months?.length || 12) - displayedMonths.length);

  const monthCounts = useMemo(() => {
    const list = data?.calendarGrid?.months || [];
    return {
      total: list.length,
      settled: list.filter((m) => m.status === 'PAID' || m.status === 'WAIVED').length,
      partial: list.filter((m) => m.status === 'PARTIAL').length,
      unpaid: list.filter((m) => m.status === 'UNPAID').length,
      suspended: list.filter((m) => m.status === 'SUSPENDED').length,
      preActive: list.filter((m) => m.status === 'NOT_ACTIVE').length,
      upcoming: list.filter((m) => m.status === 'UPCOMING' || m.status === 'FUTURE').length,
      active: list.filter(
        (m) =>
          m.status !== 'NOT_ACTIVE' &&
          m.status !== 'FUTURE' &&
          m.status !== 'UPCOMING' &&
          m.status !== 'SUSPENDED'
      ).length,
    };
  }, [data?.calendarGrid?.months]);

  const activationDateObj = useMemo(() => {
    if (!data?.client) return new Date();
    return data.client.activationDate
      ? new Date(data.client.activationDate)
      : data.client.createdAt
      ? new Date(data.client.createdAt)
      : new Date();
  }, [data?.client]);

  const activationMonthName = useMemo(() => {
    return activationDateObj.toLocaleString('default', { month: 'short' });
  }, [activationDateObj]);

  const activationYear = useMemo(() => {
    return activationDateObj.getFullYear();
  }, [activationDateObj]);

  if (isLoading || !data) {
    return (
      <AppShell>
        <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3">
          <div className="w-10 h-10 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Loading client 360° analytics & profile...
          </p>
        </div>
      </AppShell>
    );
  }

  const { client, calendarGrid, recentPayments, recentLedgerEntries, recentWalletTransactions } = data;
  const isSuperAdmin = user?.role === UserRole.SUPER_ADMIN;
  const sub = client.subscriptions?.[0];

  const cableSub = client.subscriptions?.find((s) => s.serviceType === ServiceType.CABLE_TV);
  const internetSub = client.subscriptions?.find((s) => s.serviceType === ServiceType.INTERNET);
  const bothSub = client.subscriptions?.find((s) => s.serviceType === ServiceType.BOTH_BUNDLE);

  const isBoth = (Boolean(cableSub) && Boolean(internetSub)) || Boolean(bothSub);
  const isCable = Boolean(cableSub) || (!internetSub && (sub?.serviceType === ServiceType.CABLE_TV || Boolean(client.macId || sub?.macId)));
  const isInternet = Boolean(internetSub) || (!cableSub && sub?.serviceType === ServiceType.INTERNET);
  const macAddress = client.macId || cableSub?.macId || cableSub?.boxNumber || bothSub?.macId || bothSub?.boxNumber || sub?.macId || '';

  const cableProviderName =
    cableSub && typeof cableSub.providerId === 'object' && cableSub.providerId !== null
      ? cableSub.providerId.name
      : bothSub && typeof bothSub.providerId === 'object' && bothSub.providerId !== null
      ? bothSub.providerId.name
      : typeof sub?.providerId === 'object' && sub?.providerId !== null && (isCable || isBoth)
      ? sub.providerId.name
      : 'Asianet Digital Cable';

  const internetProviderName =
    internetSub && typeof internetSub.providerId === 'object' && internetSub.providerId !== null
      ? internetSub.providerId.name
      : !isCable && typeof sub?.providerId === 'object' && sub?.providerId !== null
      ? sub.providerId.name
      : 'Broadband ISP';

  const providerName = isBoth
    ? `${cableProviderName} + ${internetProviderName}`
    : isCable
    ? cableProviderName
    : internetProviderName;

  const planTitle =
    (cableSub?.planName && internetSub?.planName
      ? `${cableSub.planName} & ${internetSub.planName}`
      : sub?.planName) ||
    (typeof sub?.planId === 'object' && sub?.planId !== null ? sub.planId.name : null) ||
    (isBoth
      ? 'Cable TV & Broadband Combo'
      : isCable
      ? 'Asianet Digital Cable'
      : 'Broadband Internet FTTH');

  const agentName =
    typeof client.assignedAgentId === 'object' && client.assignedAgentId !== null
      ? client.assignedAgentId.name
      : 'Unassigned';

  const hasDue = client.outstandingBalanceMinor > 0;
  const hasWallet = client.walletBalanceMinor > 0;

  const whatsappReminderUrl = isSuperAdmin
    ? generateWhatsAppReminderUrl({
        templates: settings?.reminderTemplates,
        phone: client.whatsapp || client.phone || '',
        clientName: client.name,
        clientCode: client.clientCode,
        macId: macAddress || 'N/A',
        amountMinor: client.outstandingBalanceMinor,
        monthlyAmountMinor: client.monthlyAmountMinor,
        serviceType: isBoth ? 'Both Bundle' : isCable ? 'Cable TV' : 'Internet',
        providerName: providerName,
        address: client.address,
        businessName: settings?.businessName || 'Digital Cable Vision',
      })
    : '';

  return (
    <AppShell>
      <div className="max-w-[1550px] mx-auto space-y-6 pb-20">
        {/* ─── Top Breadcrumb & Quick Utilities Row ─── */}
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/clients"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-cyan-600 dark:text-[#94A3B8] dark:hover:text-cyan-400 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Client Management</span>
          </Link>

          {/* Quick Header Utility Icons */}
          <div className="flex items-center gap-2">
            <Tooltip content="Refresh profile & transactions">
              <button
                type="button"
                onClick={() => void fetchClient360(selectedYear, false)}
                disabled={isRefreshing}
                className="p-2 rounded-full glass-pill text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition cursor-pointer"
                aria-label="Refresh"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-cyan-400' : ''}`} />
              </button>
            </Tooltip>

            {isSuperAdmin && (
              <Tooltip content="Edit Client Profile, Tariff & Hardware Details">
                <Link
                  href={`/clients/${client._id}/edit`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-pill text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white text-xs font-bold transition hover:border-cyan-400/50"
                >
                  <Pencil className="w-3.5 h-3.5 text-cyan-500" />
                  <span className="hidden sm:inline">Edit Client</span>
                </Link>
              </Tooltip>
            )}
          </div>
        </div>

        {/* ─── Hero Client Identity & Action Card ─── */}
        <div className="rounded-3xl glass-panel p-4 sm:p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            {/* Identity & Badges */}
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC] truncate">
                  {client.name}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
                  {client.clientCode}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                    client.status === ClientStatus.ACTIVE
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25'
                      : isClientSuspended(client.status)
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25'
                      : 'bg-rose-500/15 text-rose-500 border border-rose-500/25'
                  }`}
                >
                  {client.status === ClientStatus.SUSPENDED_TEMPORARY
                    ? 'Suspended (Temporary)'
                    : client.status === ClientStatus.SUSPENDED_PERMANENT
                    ? 'Suspended (Permanent)'
                    : client.status}
                </span>
                {client.status === ClientStatus.ACTIVE && client.lastReactivatedAt && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/15 text-teal-600 dark:text-teal-300 border border-teal-500/25">
                    <PlayCircle className="w-3 h-3 text-teal-500" />
                    <span>
                      Reactivated{' '}
                      {new Date(client.lastReactivatedAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </span>
                )}
                {client.collectionType === 'ONLINE' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/25">
                    <Globe className="w-3 h-3 text-purple-500" />
                    <span>Online Collection</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25">
                    <UserCheck className="w-3 h-3 text-emerald-500" />
                    <span>Agent: {agentName}</span>
                  </span>
                )}
              </div>

              {/* Subtitle: Address & Clickable Phone */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-[#94A3B8]">
                {client.address && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate max-w-xs sm:max-w-md">{client.address}</span>
                  </span>
                )}
                {client.phone && (
                  <a
                    href={`tel:${client.phone}`}
                    className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700 dark:text-slate-300 hover:text-cyan-500 transition"
                  >
                    <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{client.phone}</span>
                  </a>
                )}
              </div>
            </div>

            {/* Primary Action Button (Collect Payment / Edit Collection) */}
            <div className="shrink-0 w-full sm:w-auto">
              {client.collectionEditUnlock?.isUnlocked ? (
                <button
                  type="button"
                  onClick={() => setIsCollectionModalOpen(true)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/25 transition cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Edit Collection</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsCollectionModalOpen(true)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-indigo-700 hover:from-cyan-400 hover:to-indigo-600 text-white font-black text-xs shadow-lg shadow-cyan-500/25 transition cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Collect Payment</span>
                </button>
              )}
            </div>
          </div>

          {/* Secondary Actions Toolbar */}
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
            {client.collectionEditUnlock?.isUnlocked && (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-bold animate-pulse">
                <Unlock className="w-3 h-3" />
                <span>Edit Unlocked</span>
              </span>
            )}

            {client.collectionEditUnlock?.isUnlocked && isSuperAdmin && (
              <button
                type="button"
                onClick={() => void handleRevokeEdit()}
                disabled={isRevokingEdit}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-bold transition cursor-pointer"
              >
                {isRevokingEdit ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                <span>Revoke Edit</span>
              </button>
            )}

            {user?.role === UserRole.COLLECTION_AGENT && hasCycleCollected && !client.collectionEditUnlock?.isUnlocked && (() => {
              const ONE_HOUR_MS = 60 * 60 * 1000;
              const lastReq = client.collectionEditUnlock?.requestedAt
                ? new Date(client.collectionEditUnlock.requestedAt).getTime()
                : 0;
              const elapsed = lastReq > 0 ? Date.now() - lastReq : Infinity;
              const isCoolingDown = elapsed < ONE_HOUR_MS;
              const minsLeft = isCoolingDown ? Math.max(1, Math.ceil((ONE_HOUR_MS - elapsed) / (60 * 1000))) : 0;

              return (
                <div className="inline-flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Cycle Collected</span>
                  </span>
                  {isCoolingDown ? (
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-bold">
                      <Clock className="w-3 h-3" />
                      <span>Approval Pending ({minsLeft}m)</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsCollectionModalOpen(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-amber-600 dark:text-amber-400 text-xs font-bold transition cursor-pointer"
                    >
                      <AlertTriangle className="w-3 h-3" />
                      <span>{lastReq > 0 ? 'Resend Edit Request' : 'Request Edit'}</span>
                    </button>
                  )}
                </div>
              );
            })()}

            {isSuperAdmin && (hasCycleCollected || client.collectionEditUnlock?.requestedAt) && !client.collectionEditUnlock?.isUnlocked && (
              <button
                type="button"
                onClick={() => void handleApproveEdit()}
                disabled={isApprovingEdit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-bold transition cursor-pointer"
              >
                {isApprovingEdit ? <Loader2 className="w-3 h-3 animate-spin" /> : <Unlock className="w-3.5 h-3.5" />}
                <span>{client.collectionEditUnlock?.requestedAt ? 'Approve Edit Request' : 'Unlock Edit for Agent'}</span>
              </button>
            )}

            {isSuperAdmin && hasDue && (
              <a
                href={whatsappReminderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold transition"
              >
                <Send className="w-3.5 h-3.5" />
                <span>WhatsApp Reminder</span>
              </a>
            )}

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  setSuspendActionNow(new Date());
                  if (isClientSuspended(client.status)) {
                    setReinstateNote('');
                    setIsReinstateModalOpen(true);
                  } else {
                    setSuspendType(SuspensionType.TEMPORARY);
                    setSuspendAutoMode('SCHEDULED');
                    setSuspendDeadlineDate(getDeadlineDateAfterMonths(1));
                    setSuspendActivationTime('00:00');
                    setSuspendConfirmationName('');
                    setSuspendReason('');
                    setIsSuspendModalOpen(true);
                  }
                }}
                disabled={isSubmittingSuspension}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition border cursor-pointer ${
                  isClientSuspended(client.status)
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25'
                }`}
              >
                {isClientSuspended(client.status) ? (
                  <>
                    <PlayCircle className="w-3.5 h-3.5" />
                    <span>Reactivate Client</span>
                  </>
                ) : (
                  <>
                    <PauseCircle className="w-3.5 h-3.5" />
                    <span>Suspend</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* ─── Active Suspension Status & Billing-Paused Banner ─── */}
        {isClientSuspended(client.status) && client.suspension && (
          <div className="rounded-3xl border border-amber-500/35 bg-gradient-to-r from-amber-500/10 via-rose-500/5 to-amber-500/10 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-500 flex items-center justify-center shrink-0 mt-0.5">
                <PauseCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-black text-amber-700 dark:text-amber-300">
                    {client.status === ClientStatus.SUSPENDED_PERMANENT
                      ? 'Permanent Suspension — Monthly Billing Stopped'
                      : 'Temporary Suspension — Monthly Billing Paused'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    Since {formatDayDateTime(client.suspension.from)}
                  </span>
                  {client.suspension.until && (
                    <>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25">
                        Auto-Activates: {formatDayDateTime(client.suspension.until)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
                        {client.suspension.preActivationNotifiedAt
                          ? '1-Day Pre-Alert Sent'
                          : '1-Day Pre-Alert Scheduled'}
                      </span>
                    </>
                  )}
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-semibold">Reason:</span> {client.suspension.reason}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  No new monthly dues are billed during suspension. Passed suspended months remain marked as Suspended and will not be back-billed when reactivated.
                </p>
              </div>
            </div>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  setSuspendActionNow(new Date());
                  setReinstateNote('');
                  setIsReinstateModalOpen(true);
                }}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 transition cursor-pointer"
              >
                <PlayCircle className="w-4 h-4" />
                <span>Remove Suspension &amp; Resume Billing</span>
              </button>
            )}
          </div>
        )}

        {/* ─── Row 1: 4 Top Bento Financial Spark Cards (Unbreakable, 0 Truncation) ─── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {/* Monthly Subscription Tariff */}
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500">Monthly Plan</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl glass-icon-circle flex items-center justify-center text-cyan-500 shrink-0">
                {isBoth ? <Zap className="w-4 h-4" /> : isCable ? <Tv className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
              </div>
            </div>
            <div>
              <div className="text-base sm:text-xl lg:text-2xl font-black text-slate-900 dark:text-[#F8FAFC]">
                <Money amountMinor={client.monthlyAmountMinor} />
                <span className="text-xs font-semibold text-slate-400 ml-1">/mo</span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-cyan-600 dark:text-cyan-400 font-semibold mt-0.5 truncate">
                {planTitle}
              </p>
            </div>
          </div>

          {/* Current Due Balance */}
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500">Due Balance</span>
              <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl glass-icon-circle flex items-center justify-center shrink-0 ${
                hasDue ? 'text-rose-500' : 'text-emerald-500'
              }`}>
                {hasDue ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              </div>
            </div>
            <div>
              <div className={`text-base sm:text-xl lg:text-2xl font-black ${hasDue ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                <Money amountMinor={client.outstandingBalanceMinor} />
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">
                {hasDue ? 'Pending collection' : 'Fully settled'}
              </p>
            </div>
          </div>

          {/* Advance Wallet Balance */}
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500">Advance Wallet</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl glass-icon-circle flex items-center justify-center text-indigo-500 shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="text-base sm:text-xl lg:text-2xl font-black text-indigo-600 dark:text-indigo-400">
                <Money amountMinor={client.walletBalanceMinor} />
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">
                {hasWallet ? 'Available credit' : 'No advance'}
              </p>
            </div>
          </div>

          {/* Yearly Settlement Rate (for selected year) */}
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500">Total Settled</span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl glass-icon-circle flex items-center justify-center text-teal-500 shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
            </div>
            <div>
              <div className="text-base sm:text-xl lg:text-2xl font-black text-teal-600 dark:text-teal-400">
                <Money amountMinor={calendarGrid.yearSummary.totalPaidMinor} />
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5">
                {selectedYear} collections
              </p>
            </div>
          </div>
        </div>
        {/* ─── Row 2: Options Tab Navigation Bar & Detailed Views ─── */}
        <div className="rounded-3xl glass-panel p-4 sm:p-6 space-y-5">
          {/* Options Tab Selector (Horizontal Swipe/Scrollable on mobile) */}
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200/80 dark:border-white/10 overflow-x-auto no-scrollbar scroll-smooth">
            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className={`shrink-0 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'calendar'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-black'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>12-Month Grid</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('payments')}
              className={`shrink-0 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'payments'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-black'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Receipts ({recentPayments.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`shrink-0 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'profile'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-black'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Client Info</span>
              {isClientSuspended(client.status) ? (
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              ) : (client.suspensionHistory?.length ?? 0) > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-amber-500/20 text-amber-500 dark:text-amber-300">
                  {client.suspensionHistory?.length}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('wallet')}
              className={`shrink-0 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'wallet'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-black'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Wallet ({recentWalletTransactions.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className={`shrink-0 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'ledger'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-black'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Ledger ({recentLedgerEntries.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('remarks')}
              className={`shrink-0 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                activeTab === 'remarks'
                  ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 font-black'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Remarks ({client.remarks?.length || 0})</span>
            </button>
          </div>

          {/* TAB CONTENT: 12-MONTH CALENDAR GRID */}
          {activeTab === 'calendar' && (
            <div className="space-y-5">
              {/* ─── Compact Header: Title + Year Stepper in 1 Row ─── */}
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-white/10">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl glass-icon-circle flex items-center justify-center text-cyan-500 shrink-0">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-[#F8FAFC] whitespace-nowrap">
                      Billing Ledger
                    </h2>
                    <p className="text-[10px] sm:text-xs text-slate-500 dark:text-[#94A3B8] hidden sm:block truncate">
                      Monthly cycle dues, collections & paid records
                    </p>
                  </div>
                </div>

                {/* Year Navigation Stepper (Integrated in Header Right) */}
                <div className="flex items-center bg-slate-100/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-white/10 rounded-xl p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={handlePrevYear}
                    className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 transition cursor-pointer"
                    title="Previous Year"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
                    className="px-1.5 py-0.5 bg-transparent text-xs font-bold text-slate-900 dark:text-white focus:outline-none cursor-pointer text-center font-mono"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr} className="dark:bg-slate-900">
                        {yr}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleNextYear}
                    className="p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 transition cursor-pointer"
                    title="Next Year"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* ─── Unified Controls Bar: Scope Switcher + View Mode in 1 Row (Zero Line Breaks) ─── */}
              <div className="flex items-center justify-between gap-2">
                {/* Focus vs All 12 Months Scope Switcher (Zero Wrapping) */}
                <div className="inline-flex items-center bg-slate-100/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-white/10 rounded-xl p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCalendarScope('focus')}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      calendarScope === 'focus'
                        ? 'bg-cyan-500 text-slate-950 shadow-xs font-black'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="Show Previous, Current, Next, and Overdue cycles"
                  >
                    <span>Focus View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarScope('all')}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      calendarScope === 'all'
                        ? 'bg-cyan-500 text-slate-950 shadow-xs font-black'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>All 12 Months</span>
                  </button>
                </div>

                {/* View Switcher: Grid vs Timeline Table */}
                <div className="inline-flex items-center bg-slate-100/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-white/10 rounded-xl p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCalendarViewMode('grid')}
                    className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                      calendarViewMode === 'grid'
                        ? 'bg-cyan-500 text-slate-950 shadow-xs font-black'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="Card Grid View"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Grid</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarViewMode('table')}
                    className={`p-1.5 sm:px-2.5 sm:py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer ${
                      calendarViewMode === 'table'
                        ? 'bg-cyan-500 text-slate-950 shadow-xs font-black'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="Timeline Table View"
                  >
                    <Table className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Timeline</span>
                  </button>
                </div>
              </div>

              {/* ─── Quick Filter Pills & Status Legend (1 Tidy Swipe Row) ─── */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar scroll-smooth py-0.5">
                  <button
                    type="button"
                    onClick={() => setCalendarStatusFilter('all')}
                    className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      calendarStatusFilter === 'all'
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xs font-black'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10'
                    }`}
                  >
                    All ({displayedMonths.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarStatusFilter('pending')}
                    className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      calendarStatusFilter === 'pending'
                        ? 'bg-rose-500 text-white shadow-xs font-black'
                        : monthCounts.unpaid + monthCounts.partial > 0
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/25'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10'
                    }`}
                  >
                    {monthCounts.unpaid + monthCounts.partial > 0 && (
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                    )}
                    <span>Pending Dues ({monthCounts.unpaid + monthCounts.partial})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarStatusFilter('active')}
                    className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      calendarStatusFilter === 'active'
                        ? 'bg-cyan-500 text-slate-950 shadow-xs font-black'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10'
                    }`}
                  >
                    Active ({monthCounts.active})
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarStatusFilter('settled')}
                    className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      calendarStatusFilter === 'settled'
                        ? 'bg-emerald-500 text-white shadow-xs font-black'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10'
                    }`}
                  >
                    Settled ({monthCounts.settled})
                  </button>
                  {monthCounts.suspended > 0 && (
                    <button
                      type="button"
                      onClick={() => setCalendarStatusFilter('suspended')}
                      className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        calendarStatusFilter === 'suspended'
                          ? 'bg-amber-500 text-slate-950 shadow-xs font-black'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25 hover:bg-amber-500/25'
                      }`}
                    >
                      <PauseCircle className="w-3 h-3" />
                      <span>Suspended ({monthCounts.suspended})</span>
                    </button>
                  )}
                </div>

                {/* Status Guide Legend (Compact Single Row) */}
                <div className="flex items-center gap-2.5 text-[10px] text-slate-500 dark:text-slate-400 overflow-x-auto no-scrollbar py-0.5 whitespace-nowrap">
                  <span className="flex items-center gap-1 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" /> Settled
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-amber-500" /> Partial
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-rose-500" /> Overdue
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span className="w-2 h-2 rounded-full border border-dashed border-amber-500 bg-amber-500/30" /> Suspended
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span className="w-2 h-2 rounded-full border border-dashed border-slate-400 bg-slate-300/40" /> Pre-Active
                  </span>
                  <span className="flex items-center gap-1 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-cyan-400" /> Upcoming
                  </span>
                </div>
              </div>

              {/* ─── Mode A: Bento Card Grid View ─── */}
              {calendarViewMode === 'grid' && (
                <div className="space-y-4">
                  <div
                    className={
                      calendarScope === 'focus'
                        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4'
                        : 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 sm:gap-4'
                    }
                  >
                    {filteredMonths.map((m) => {
                      const isPaid = m.status === 'PAID';
                      const isPartial = m.status === 'PARTIAL';
                      const isUnpaid = m.status === 'UNPAID';
                      const isWaived = m.status === 'WAIVED';
                      const isSuspendedMonth = m.status === 'SUSPENDED';
                      const isNotActive = m.status === 'NOT_ACTIVE' || m.isBeforeActivation;
                      const isUpcoming = m.status === 'UPCOMING' || m.status === 'FUTURE';
                      const isCurrent = m.isCurrentMonth || (selectedYear === currentSystemYear && m.month === currentMonthNum);
                      const isPrev = selectedYear === currentSystemYear && m.month === currentMonthNum - 1;

                      // Suspended Month Card (billing stopped during suspension period)
                      if (isSuspendedMonth) {
                        const suspFromLabel = m.suspensionInfo?.from
                          ? new Date(m.suspensionInfo.from).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : undefined;
                        const suspEndLabel = m.suspensionInfo?.resumedAt
                          ? `Reactivated ${new Date(m.suspensionInfo.resumedAt).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}`
                          : m.suspensionInfo?.until
                          ? `Until ${new Date(m.suspensionInfo.until).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}`
                          : 'Ongoing suspension';

                        return (
                          <div
                            key={m.month}
                            className={`p-3.5 sm:p-4 rounded-2xl border border-dashed border-amber-500/45 bg-amber-500/[0.06] dark:bg-amber-950/[0.18] flex flex-col justify-between min-h-[160px] transition-all group ${
                              isCurrent ? 'ring-2 ring-amber-400/70' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                                  {m.monthName}
                                </span>
                                <span className="text-[10px] text-slate-400 font-medium">
                                  {selectedYear}
                                </span>
                              </div>
                              <span className="shrink-0 px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap">
                                Suspended
                              </span>
                            </div>

                            <div className="py-1.5 text-center space-y-1">
                              <PauseCircle className="w-5 h-5 text-amber-500 mx-auto group-hover:scale-110 transition-transform" />
                              <span className="text-xs font-bold text-amber-700 dark:text-amber-300 block">
                                Billing Paused
                              </span>
                              {suspFromLabel && (
                                <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-tight">
                                  Suspended {suspFromLabel}
                                </p>
                              )}
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight truncate" title={m.note}>
                                {suspEndLabel}
                              </p>
                            </div>

                            <div className="mt-2 pt-1.5 border-t border-amber-500/20 text-[10px] text-amber-700 dark:text-amber-400 text-center font-bold">
                              ₹0.00 Billed • Service Paused
                            </div>
                          </div>
                        );
                      }

                      // Pre-Activation Inactive Card (e.g. months before client joined)
                      if (isNotActive) {
                        return (
                          <div
                            key={m.month}
                            className="p-3.5 sm:p-4 rounded-2xl border border-dashed border-slate-200/80 dark:border-white/10 bg-slate-100/40 dark:bg-white/[0.015] flex flex-col justify-between min-h-[145px] opacity-75 hover:opacity-100 transition-all group"
                          >
                            <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs sm:text-sm font-black text-slate-700 dark:text-slate-300 truncate">
                                  {m.monthName}
                                </span>
                                <span className="text-[10px] text-slate-400 font-medium">
                                  {selectedYear}
                                </span>
                              </div>
                              <span className="shrink-0 px-2 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider bg-slate-200/70 dark:bg-white/10 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                Pre-Active
                              </span>
                            </div>

                            <div className="py-2 text-center">
                              <CalendarX2 className="w-5 h-5 text-slate-400/60 mx-auto mb-1 group-hover:scale-110 transition-transform" />
                              <span className="text-xs font-bold text-slate-600 dark:text-slate-400 block truncate">
                                Pre-Activation Period
                              </span>
                              <p className="text-[10px] text-slate-400 mt-0.5 leading-tight truncate">
                                Joined in {activationMonthName} {activationYear}
                              </p>
                            </div>

                            <div className="mt-2 pt-1.5 border-t border-slate-200/50 dark:border-white/5 text-[10px] text-slate-400 text-center font-medium">
                              Inactive Period
                            </div>
                          </div>
                        );
                      }

                      // Future / Upcoming Card (months in the future)
                      if (isUpcoming) {
                        return (
                          <div
                            key={m.month}
                            className="p-3.5 sm:p-4 rounded-2xl border border-cyan-500/25 bg-cyan-500/[0.03] dark:bg-cyan-950/[0.15] hover:border-cyan-500/50 flex flex-col justify-between min-h-[160px] transition-all group"
                          >
                            <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                                  {m.monthName}
                                </span>
                                <span className="text-[10px] text-slate-400 font-medium">
                                  {selectedYear}
                                </span>
                              </div>
                              <span className="shrink-0 px-2.5 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/25 whitespace-nowrap">
                                Upcoming Cycle
                              </span>
                            </div>

                            <div className="py-2 space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Projected Rate</span>
                                <span className="font-bold text-slate-900 dark:text-white">
                                  <Money amountMinor={client.monthlyAmountMinor} />
                                </span>
                              </div>
                              {client.walletBalanceMinor > 0 && (
                                <div className="flex items-center justify-between text-[10px] text-indigo-500 font-medium">
                                  <span>Stored Wallet Offset:</span>
                                  <span className="font-bold">- <Money amountMinor={Math.min(client.walletBalanceMinor, client.monthlyAmountMinor)} /></span>
                                </div>
                              )}
                            </div>

                            <div className="mt-2 pt-2 border-t border-cyan-500/15 flex items-center justify-center">
                              <span className="text-[11px] font-bold text-cyan-600 dark:text-cyan-400 inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                <span>Opens 1st {m.monthName.slice(0, 3)}</span>
                              </span>
                            </div>
                          </div>
                        );
                      }

                      // Active Month Cards (Paid, Partial, Unpaid/Overdue, Waived)
                      return (
                        <div
                          key={m.month}
                          className={`p-4 rounded-2xl border transition-all flex flex-col justify-between min-h-[175px] ${
                            isCurrent
                              ? 'ring-2 ring-cyan-400/80 border-cyan-500 bg-gradient-to-br from-cyan-500/[0.08] via-slate-900/40 to-slate-900/60 shadow-lg shadow-cyan-500/15'
                              : isUnpaid
                              ? 'bg-rose-500/5 border-rose-500/30 hover:border-rose-500/60 shadow-xs shadow-rose-500/10'
                              : isPartial
                              ? 'bg-amber-500/5 border-amber-500/30 hover:border-amber-500/60'
                              : isPaid
                              ? 'bg-emerald-500/5 border-emerald-500/25 hover:border-emerald-500/50'
                              : isWaived
                              ? 'bg-purple-500/5 border-purple-500/25'
                              : 'bg-slate-500/5 border-slate-200/60 dark:border-white/10'
                          }`}
                        >
                          {/* Month Header & Status Badge */}
                          <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-sm font-black text-slate-900 dark:text-[#F8FAFC] whitespace-nowrap">
                                {m.monthName}
                              </span>
                              <span className="text-[10px] text-slate-400 font-medium">
                                {selectedYear}
                              </span>
                              {isCurrent && (
                                <span className="inline-flex items-center gap-1 text-[9px] font-black px-2 py-0.5 rounded-full bg-cyan-500 text-slate-950 uppercase tracking-tight shrink-0 shadow-xs">
                                  <span className="w-1.5 h-1.5 rounded-full bg-slate-950 animate-ping" />
                                  Current
                                </span>
                              )}
                              {isPrev && !isCurrent && (
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300 uppercase tracking-tight shrink-0">
                                  Previous
                                </span>
                              )}
                            </div>

                            {/* Status Badge (Excluded for current month if partial so month name is fully visible) */}
                            {!(isCurrent && isPartial) && (
                              <span
                                className={`shrink-0 px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider whitespace-nowrap ${
                                  isPaid
                                    ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                                    : isPartial
                                    ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                                    : isUnpaid
                                    ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 animate-pulse'
                                    : isWaived
                                    ? 'bg-purple-500/20 text-purple-600 dark:text-purple-400'
                                    : 'bg-slate-500/15 text-slate-400'
                                }`}
                              >
                                {m.statusLabel || m.status}
                              </span>
                            )}
                          </div>

                          {/* Financial Amounts Breakdown */}
                          <div className="space-y-1.5 text-xs py-1">
                            <div className="flex items-center justify-between text-slate-500 dark:text-[#94A3B8]">
                              <span className="text-[11px]">Billed:</span>
                              <span className="font-semibold text-slate-800 dark:text-slate-200">
                                <Money amountMinor={m.billedMinor} />
                              </span>
                            </div>

                            <div className="flex items-center justify-between text-slate-500 dark:text-[#94A3B8]">
                              <span className="text-[11px]">Paid:</span>
                              <span
                                className={`font-bold ${
                                  m.paidMinor > 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                <Money amountMinor={m.paidMinor} />
                              </span>
                            </div>

                            {m.paidDate && m.paidMinor > 0 && (
                              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                                <span className="flex items-center gap-1">
                                  <Clock className="w-2.5 h-2.5 text-cyan-500" />
                                  <span>Paid Date:</span>
                                </span>
                                <span className="font-medium text-slate-700 dark:text-slate-300">
                                  {new Date(m.paidDate).toLocaleDateString('en-IN', {
                                    day: 'numeric',
                                    month: 'short',
                                    year: 'numeric',
                                  })}
                                </span>
                              </div>
                            )}

                            {(m.walletUsedMinor ?? 0) > 0 && (
                              <div className="flex items-center justify-between text-[10px] text-indigo-500">
                                <span className="flex items-center gap-1">
                                  <Wallet className="w-2.5 h-2.5" />
                                  <span>Wallet Offset:</span>
                                </span>
                                <span className="font-bold">
                                  - <Money amountMinor={m.walletUsedMinor} />
                                </span>
                              </div>
                            )}

                            {m.outstandingMinor > 0 && (
                              <div className="flex items-center justify-between text-rose-500 font-bold pt-1 border-t border-rose-500/20">
                                <span className="text-[11px]">Remaining Due:</span>
                                <span className="text-sm font-black">
                                  <Money amountMinor={m.outstandingMinor} />
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Contextual Action Button */}
                          <div className="mt-2.5 pt-2 border-t border-slate-200/60 dark:border-white/5">
                            {isUnpaid || isPartial ? (
                              <button
                                type="button"
                                onClick={() => setIsCollectionModalOpen(true)}
                                className="w-full py-2 px-3 rounded-xl font-black text-xs bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 shadow-md shadow-emerald-500/20 transition flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <CreditCard className="w-3.5 h-3.5 stroke-[2.5]" />
                                <span>Collect Due (<Money amountMinor={m.outstandingMinor} />) →</span>
                              </button>
                            ) : isPaid ? (
                              <div className="w-full py-1.5 px-3 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-xs flex items-center justify-center gap-1.5 border border-emerald-500/20">
                                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                                <span>Fully Settled</span>
                              </div>
                            ) : isWaived ? (
                              <div className="w-full py-1.5 px-3 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 font-bold text-xs flex items-center justify-center gap-1.5 border border-purple-500/20">
                                <span>Due Waived</span>
                              </div>
                            ) : (
                              <span className="text-slate-400 text-xs text-center block py-1 font-medium">Active Cycle</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Expand / Collapse Toggle Button */}
                  <div className="pt-2">
                    {calendarScope === 'focus' ? (
                      <button
                        type="button"
                        onClick={() => setCalendarScope('all')}
                        className="w-full py-3 px-4 rounded-2xl border border-dashed border-slate-300 dark:border-white/15 hover:border-cyan-400 dark:hover:border-cyan-400 bg-slate-100/50 hover:bg-cyan-500/5 dark:bg-white/[0.02] text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-400 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                      >
                        <span>Show All 12 Months ({hiddenMonthsCount} other cycles in {selectedYear})</span>
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCalendarScope('focus')}
                        className="w-full py-3 px-4 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/15 text-xs font-bold text-cyan-700 dark:text-cyan-300 transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <span>Collapse to Recent Focus (Previous / Current / Next)</span>
                        <ChevronUp className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* ─── Mode B: Modern Chronological Financial Timeline Table View ─── */}
              {calendarViewMode === 'table' && (
                <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-white/10">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-100/80 dark:bg-white/[0.04] text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-white/10">
                        <th className="py-3 px-4 font-bold">Month & Cycle</th>
                        <th className="py-3 px-4 font-bold">Cycle Status</th>
                        <th className="py-3 px-4 font-bold">Billed Amount</th>
                        <th className="py-3 px-4 font-bold">Paid / Settled</th>
                        <th className="py-3 px-4 font-bold">Remaining Due</th>
                        <th className="py-3 px-4 font-bold">Cycle Context</th>
                        <th className="py-3 px-4 font-bold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5">
                      {filteredMonths.map((m) => {
                        const isPaid = m.status === 'PAID';
                        const isPartial = m.status === 'PARTIAL';
                        const isUnpaid = m.status === 'UNPAID';
                        const isSuspendedMonth = m.status === 'SUSPENDED';
                        const isNotActive = m.status === 'NOT_ACTIVE' || m.isBeforeActivation;
                        const isUpcoming = m.status === 'UPCOMING' || m.status === 'FUTURE';

                        return (
                          <tr
                            key={m.month}
                            className={`hover:bg-slate-200/40 dark:hover:bg-white/[0.04] transition ${
                              m.isCurrentMonth ? 'bg-cyan-500/[0.05] font-bold' : ''
                            }`}
                          >
                            <td className="py-3 px-4 font-bold">
                              <span className="text-slate-900 dark:text-white">{m.monthName}</span>
                              {m.isCurrentMonth && (
                                <span className="ml-2 text-[9px] px-1.5 py-0.5 rounded-full bg-cyan-500 text-slate-950 uppercase font-black">
                                  Current
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-4">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                                  isPaid
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                    : isPartial
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    : isUnpaid
                                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                    : isSuspendedMonth
                                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                                    : isNotActive
                                    ? 'bg-slate-200 dark:bg-white/10 text-slate-400'
                                    : 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400'
                                }`}
                              >
                                {m.statusLabel || m.status}
                              </span>
                            </td>

                            <td className="py-3 px-4 font-semibold text-slate-800 dark:text-slate-200">
                              {isNotActive ? (
                                '—'
                              ) : isSuspendedMonth ? (
                                <span className="text-amber-600 dark:text-amber-400 font-medium">₹0.00 (Paused)</span>
                              ) : (
                                <Money amountMinor={m.billedMinor} />
                              )}
                            </td>

                            <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                              {m.paidMinor > 0 ? (
                                <div>
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    <Money amountMinor={m.paidMinor} />
                                  </span>
                                  {m.paidDate && (
                                    <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5 whitespace-nowrap">
                                      <Clock className="w-2.5 h-2.5 text-cyan-500" />
                                      <span>Paid: {new Date(m.paidDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                                    </div>
                                  )}
                                  {(m.walletUsedMinor ?? 0) > 0 && (
                                    <div className="text-[10px] font-medium text-indigo-500 mt-0.5 whitespace-nowrap">
                                      Wallet: - <Money amountMinor={m.walletUsedMinor} />
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">₹0.00</span>
                              )}
                            </td>

                            <td className="py-3 px-4 font-bold">
                              {isNotActive || isUpcoming || isSuspendedMonth ? '—' : m.outstandingMinor > 0 ? (
                                <span className="text-rose-500">
                                  <Money amountMinor={m.outstandingMinor} />
                                </span>
                              ) : (
                                <span className="text-emerald-500">₹0.00</span>
                              )}
                            </td>

                            <td className="py-3 px-4 text-slate-500 dark:text-slate-400 text-[11px]">
                              {isNotActive ? (
                                <span>Joined in {activationMonthName} {activationYear} (Pre-activation)</span>
                              ) : isSuspendedMonth ? (
                                <div className="space-y-0.5">
                                  <span className="text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                                    <PauseCircle className="w-3.5 h-3.5" /> Suspended — No monthly bill
                                  </span>
                                  {m.note && (
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                                      {m.note}
                                    </span>
                                  )}
                                </div>
                              ) : isUpcoming ? (
                                <span>Next cycle opens 1st {m.monthName}</span>
                              ) : isPaid ? (
                                <div>
                                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                                    <Check className="w-3.5 h-3.5 stroke-[2.5]" /> Fully Settled
                                  </span>
                                  {m.paidDate && (
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5">
                                      Confirmed {new Date(m.paidDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                      {m.collectedBy ? ` • ${m.collectedBy}` : ''}
                                    </span>
                                  )}
                                </div>
                              ) : isPartial ? (
                                <div>
                                  <span className="text-amber-500 font-medium">Partially collected</span>
                                  {m.paidDate && (
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5">
                                      Paid {new Date(m.paidDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                    </span>
                                  )}
                                  <span className="text-[10px] text-rose-500 font-medium block">
                                    Remaining rolls over as due
                                  </span>
                                </div>
                              ) : isUnpaid ? (
                                <span className="text-rose-500 font-medium">Collection pending</span>
                              ) : (
                                <span>Active cycle</span>
                              )}
                            </td>

                            <td className="py-3 px-4 text-right">
                              {isUnpaid || isPartial ? (
                                <button
                                  type="button"
                                  onClick={() => setIsCollectionModalOpen(true)}
                                  className="px-3 py-1 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500 hover:text-white font-bold transition cursor-pointer"
                                >
                                  Collect Due
                                </button>
                              ) : isPaid ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold inline-flex items-center gap-1">
                                  <Check className="w-3 h-3 stroke-[2.5]" />
                                  <span>Settled</span>
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Yearly Financial Health Summary Ribbon */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-200/80 dark:border-white/10 text-xs">
                <div className="flex flex-col justify-between p-3 rounded-2xl bg-slate-100/70 dark:bg-white/[0.03]">
                  <span className="text-slate-500 font-semibold text-[11px]">Year Total Billed</span>
                  <span className="text-base font-black text-slate-900 dark:text-white mt-1">
                    <Money amountMinor={calendarGrid.yearSummary.totalBilledMinor} />
                  </span>
                </div>

                <div className="flex flex-col justify-between p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                  <span className="text-slate-500 font-semibold text-[11px]">Year Total Paid</span>
                  <span className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-1">
                    <Money amountMinor={calendarGrid.yearSummary.totalPaidMinor} />
                  </span>
                </div>

                <div className="flex flex-col justify-between p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 col-span-2 sm:col-span-1">
                  <span className="text-slate-500 font-semibold text-[11px]">Collection Health</span>
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-base font-black text-cyan-600 dark:text-cyan-400">
                      {calendarGrid.yearSummary.collectionRatePercent ??
                        (calendarGrid.yearSummary.totalBilledMinor > 0
                          ? Math.round(
                              (calendarGrid.yearSummary.totalPaidMinor /
                                calendarGrid.yearSummary.totalBilledMinor) *
                                100
                            )
                          : 100)}%
                    </span>
                    <span className="text-[10px] text-cyan-600/80 font-bold">Settled</span>
                  </div>
                </div>

                <div className="flex flex-col justify-between p-3 rounded-2xl bg-purple-500/10 border border-purple-500/20">
                  <span className="text-slate-500 font-semibold text-[11px]">Year Waived</span>
                  <span className="text-base font-black text-purple-600 dark:text-purple-400 mt-1">
                    <Money amountMinor={calendarGrid.yearSummary.totalWaivedMinor} />
                  </span>
                </div>

                <div className="flex flex-col justify-between p-3 rounded-2xl bg-rose-500/10 border border-rose-500/20 col-span-2 sm:col-span-1">
                  <span className="text-slate-500 font-semibold text-[11px]">Year Pending Dues</span>
                  <span className="text-base font-black text-rose-600 dark:text-rose-400 mt-1">
                    <Money amountMinor={calendarGrid.yearSummary.totalOutstandingMinor} />
                  </span>
                </div>
              </div>
            </div>
          )}


          {/* TAB CONTENT: PAYMENTS */}
          {activeTab === 'payments' && (
            <div className="space-y-3">
              {recentPayments.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  No payment collections recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-slate-200/80 dark:border-white/10 text-slate-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Receipt No</th>
                        <th className="py-2.5 px-3">Amount</th>
                        <th className="py-2.5 px-3">Method</th>
                        <th className="py-2.5 px-3">Collected By</th>
                        <th className="py-2.5 px-3 text-right">Official Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-medium">
                      {recentPayments.map((p) => {
                        const receiptNumber = p.receiptNo || 'RC-RECEIPT';
                        return (
                          <tr key={p._id} className="hover:bg-slate-200/40 dark:hover:bg-white/[0.04]">
                            <td className="py-3 px-3 text-slate-500">
                              {new Date(p.createdAt).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </td>
                            <td className="py-3 px-3 font-mono font-bold text-cyan-600 dark:text-cyan-400">
                              {receiptNumber}
                            </td>
                            <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                              <Money amountMinor={p.amountReceivedMinor ?? p.amountMinor ?? 0} />
                            </td>
                            <td className="py-3 px-3">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-200 dark:bg-white/10 uppercase">
                                {p.paymentMethod || p.method || 'CASH'}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                              {p.agentId?.name || p.receivedBy?.name || 'Field Agent'}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <div className="inline-flex items-center gap-1.5 justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const paymentAmount = p.amountReceivedMinor ?? p.amountMinor ?? 0;
                                    setSelectedReceiptPayment({
                                      _id: p._id,
                                      receiptNo: p.receiptNo || 'RC-RECEIPT',
                                      amountMinor: paymentAmount,
                                      amountReceivedMinor: paymentAmount,
                                      method: p.paymentMethod || p.method || 'CASH',
                                      paymentMethod: p.paymentMethod || p.method || 'CASH',
                                      referenceNo: p.referenceNo,
                                      source: p.source,
                                      remarks: p.remarks,
                                      collectedAt: p.collectedAt || p.createdAt,
                                      createdAt: p.createdAt,
                                      targetMonth: p.targetMonth,
                                      allocations: p.allocations,
                                      receivedBy: p.agentId || p.receivedBy,
                                      agentId: p.agentId,
                                    });
                                    setIsReceiptModalOpen(true);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-cyan-500 hover:text-slate-950 font-bold transition text-[11px] cursor-pointer"
                                >
                                  <Receipt className="w-3 h-3 text-cyan-500" />
                                  <span>Invoice</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void downloadPaymentInvoicePdf(p._id, p.receiptNo)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cyan-500/15 hover:bg-cyan-500 text-cyan-600 dark:text-cyan-300 hover:text-slate-950 font-bold transition text-[11px] cursor-pointer"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>PDF</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB CONTENT: CLIENT PROFILE & HARDWARE ARCHITECTURE */}
          {activeTab === 'profile' && (
            <div className="space-y-6">
              {/* Bento Grid: Personal & Hardware */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Bento Card: Personal & Account Profile */}
                <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
                    <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500 shrink-0">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        Client Profile & Contact Coordinates
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                        Verified identity, physical premises, and assigned field staff
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 text-xs">
                    {/* Full Name */}
                    <div className="p-3 rounded-2xl bg-slate-100/60 dark:bg-white/[0.03] space-y-0.5">
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Full Name</span>
                      <p className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">{client.name}</p>
                    </div>

                    {/* Client Code */}
                    <div className="p-3 rounded-2xl bg-slate-100/60 dark:bg-white/[0.03] space-y-0.5">
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Client ID</span>
                      <p className="font-mono font-bold text-sm text-cyan-600 dark:text-cyan-400">{client.clientCode}</p>
                    </div>

                    {/* Phone */}
                    <div className="p-3 rounded-2xl bg-slate-100/60 dark:bg-white/[0.03] space-y-0.5">
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center gap-1">
                        <Phone className="w-3 h-3" />
                        Primary Mobile
                      </span>
                      <a href={`tel:${client.phone}`} className="font-mono font-bold text-slate-900 dark:text-white hover:underline">
                        {client.phone}
                      </a>
                    </div>

                    {/* WhatsApp (Hidden from Collection Agents) */}
                    {user?.role !== UserRole.COLLECTION_AGENT && (
                      <div className="p-3 rounded-2xl bg-slate-100/60 dark:bg-white/[0.03] space-y-0.5">
                        <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center gap-1">
                          {isSuperAdmin ? <MessageCircle className="w-3 h-3 text-emerald-500" /> : <Phone className="w-3 h-3 text-slate-400" />}
                          WhatsApp Number
                        </span>
                        {isSuperAdmin ? (
                          <a
                            href={`https://wa.me/${(client.whatsapp || client.phone).replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                          >
                            <span>{client.whatsapp || client.phone}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {client.whatsapp || client.phone}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Physical Address */}
                    <div className="sm:col-span-2 p-3 rounded-2xl bg-slate-100/60 dark:bg-white/[0.03] space-y-0.5">
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center gap-1">
                        <MapPin className="w-3 h-3" />
                        Installation Address & Landmark
                      </span>
                      <p className="font-medium text-slate-800 dark:text-slate-200">{client.address}</p>
                    </div>

                    {/* Collection Mode & Assigned Agent */}
                    <div className="sm:col-span-2 p-3 rounded-2xl bg-slate-100/60 dark:bg-white/[0.03] space-y-1">
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center gap-1">
                        {client.collectionType === 'ONLINE' ? <Globe className="w-3 h-3 text-purple-500" /> : <UserCheck className="w-3 h-3 text-emerald-500" />}
                        Collection Mode & Assignment
                      </span>
                      {client.collectionType === 'ONLINE' ? (
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/25">
                            Online Collection
                          </span>
                          <span className="text-xs text-slate-500">Direct Online & Super Admin Console</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25">
                            Agent Collection
                          </span>
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                            Assigned Agent: {agentName}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Activation Date */}
                    <div className="sm:col-span-2 p-3 rounded-2xl bg-slate-100/60 dark:bg-white/[0.03] flex items-center justify-between">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Account Active Since</span>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {new Date(client.activationDate).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400">Status</span>
                        <p className="font-bold text-emerald-500 uppercase">{client.status}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bento Card: Subscription Plans & Hardware Architecture */}
                <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
                    <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-indigo-500 shrink-0">
                      <Layers className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        Subscription Plan & Multi-Provider Hardware
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                        Digital Cable MSO, FTTH broadband links, and hardware identifiers
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3 text-xs">
                    {/* Category Pill Bar */}
                    <div className="flex items-center justify-between p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/20">
                      <div className="flex items-center gap-2">
                        {isBoth ? (
                          <Zap className="w-5 h-5 text-indigo-500" />
                        ) : isCable ? (
                          <Tv className="w-5 h-5 text-amber-500" />
                        ) : (
                          <Wifi className="w-5 h-5 text-cyan-500" />
                        )}
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-500">Service Category</span>
                          <p className="font-bold text-sm text-slate-900 dark:text-white">
                            {isBoth ? 'Cable TV & Broadband Combo' : isCable ? 'Cable TV Distribution' : 'Broadband FTTH Internet'}
                          </p>
                        </div>
                      </div>
                      <span className="px-3 py-1 rounded-full text-xs font-black bg-indigo-500 text-white shadow-md">
                        <Money amountMinor={client.monthlyAmountMinor} /> / mo
                      </span>
                    </div>

                    {/* Package Name */}
                    <div className="p-3.5 rounded-2xl bg-slate-100/60 dark:bg-white/[0.03] space-y-1">
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Plan / Package Title</span>
                      <p className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">{planTitle}</p>
                    </div>

                    {/* Cable TV Hardware Details (if cable/combo) */}
                    {(isCable || isBoth) && (
                      <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                            <Tv className="w-3.5 h-3.5" />
                            <span>Cable TV Provider & STB Binding</span>
                          </span>
                          <span className="text-[10px] font-bold text-slate-500">MSO: {cableProviderName}</span>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <div>
                            <span className="text-[10px] text-slate-400 block">Set-Top Box MAC ID</span>
                            <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                              {macAddress || 'N/A'}
                            </span>
                          </div>

                          {macAddress && (
                            <button
                              onClick={() => copyToClipboard(macAddress)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 font-bold text-[11px] transition cursor-pointer"
                            >
                              {copiedMac ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedMac ? 'Copied' : 'Copy MAC'}</span>
                            </button>
                          )}
                        </div>

                        {cableSub?.planAmountSnapshotMinor !== undefined && cableSub.planAmountSnapshotMinor > 0 && (
                          <div className="text-[10px] text-amber-700/80 dark:text-amber-300/80 font-medium pt-1 border-t border-amber-500/15">
                            Cable Tariff: <Money amountMinor={cableSub.planAmountSnapshotMinor} /> / mo {cableSub.planName ? `• ${cableSub.planName}` : ''}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Internet FTTH Multi-Provider Routing (if internet/combo) */}
                    {(isInternet || isBoth) && (
                      <div className="p-3.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-cyan-600 dark:text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                            <Wifi className="w-3.5 h-3.5" />
                            <span>Broadband ISP Routing</span>
                          </span>
                          <span className="text-[10px] font-bold text-cyan-600 dark:text-cyan-400">
                            Primary ISP: {internetProviderName}
                          </span>
                        </div>

                        {internetSub?.planAmountSnapshotMinor !== undefined && internetSub.planAmountSnapshotMinor > 0 && (
                          <div className="text-[10px] text-cyan-700/80 dark:text-cyan-300/80 font-medium pt-1 border-t border-cyan-500/15">
                            Internet Tariff: <Money amountMinor={internetSub.planAmountSnapshotMinor} /> / mo {internetSub.planName ? `• ${internetSub.planName}` : ''}
                          </div>
                        )}

                        {/* Multi-ISP list if secondary providers present */}
                        {((internetSub?.additionalProviderIds && internetSub.additionalProviderIds.length > 0) ||
                          (client.additionalProviderIds && client.additionalProviderIds.length > 0)) && (
                          <div className="pt-2 border-t border-cyan-500/20">
                            <span className="text-[10px] text-slate-400 block mb-1">
                              Secondary Redundancy Carriers ({
                                (internetSub?.additionalProviderIds || client.additionalProviderIds || []).length
                              })
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {(internetSub?.additionalProviderIds || client.additionalProviderIds || []).map((prov, i) => (
                                <span
                                  key={i}
                                  className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25"
                                >
                                  {typeof prov === 'object' && prov !== null ? prov.name : `ISP #${i + 2}`}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Next Month Billing & Stored Wallet Offset Breakdown */}
              <div className="rounded-3xl glass-panel p-5 sm:p-6 border border-slate-200/80 dark:border-white/10 bg-gradient-to-r from-cyan-500/[0.03] via-indigo-500/[0.04] to-emerald-500/[0.03]">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-white/10">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-indigo-500 shrink-0">
                      <Wallet className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                          Next Cycle Billing & Wallet Offset Calculation
                        </h3>
                        {hasWallet && (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
                            Advance Stored Active
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                        {hasWallet
                          ? 'Excess advance deposited in previous collections is automatically credited to discount the next payment.'
                          : 'Standard monthly subscription billing cycle for this client.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setIsCollectionModalOpen(true)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 text-xs font-black shadow-lg shadow-emerald-500/20 transition cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4 stroke-[2.5]" />
                      <span>
                        {hasWallet
                          ? `Collect Net Balance (${formatMinor(Math.max(0, (hasDue ? client.outstandingBalanceMinor : client.monthlyAmountMinor) - client.walletBalanceMinor))})`
                          : `Collect Payment (${formatMinor(hasDue ? client.outstandingBalanceMinor : client.monthlyAmountMinor)})`}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-4">
                  {/* Step 1: Monthly Plan Rate / Dues */}
                  <div className="p-4 rounded-2xl bg-white/60 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                      <span>Selected Plan / Due:</span>
                      <span className="font-mono text-[10px] uppercase font-bold text-slate-400">Step 1</span>
                    </div>
                    <div className="text-xl font-black text-slate-900 dark:text-[#F8FAFC]">
                      <Money amountMinor={hasDue ? client.outstandingBalanceMinor : client.monthlyAmountMinor} />
                    </div>
                    <p className="text-[10px] text-slate-500">
                      {hasDue ? 'Total outstanding dues pending' : `Standard rate (${planTitle})`}
                    </p>
                  </div>

                  {/* Step 2: Less Stored Wallet */}
                  <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                      <span>Less: Stored Wallet Balance:</span>
                      <span className="font-mono text-[10px] uppercase font-bold text-indigo-400">Step 2</span>
                    </div>
                    <div className="text-xl font-black text-indigo-600 dark:text-indigo-400">
                      - <Money amountMinor={Math.min(client.walletBalanceMinor || 0, hasDue ? client.outstandingBalanceMinor : client.monthlyAmountMinor)} />
                    </div>
                    <p className="text-[10px] text-slate-500">
                      {hasWallet
                        ? `Total wallet: ${formatMinor(client.walletBalanceMinor)} available`
                        : 'No advance credit in wallet'}
                    </p>
                  </div>

                  {/* Step 3: Net Cash / UPI Out of Pocket */}
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      <span>Net Cash / UPI to Collect:</span>
                      <span className="font-mono text-[10px] uppercase font-bold text-emerald-500">Final Net</span>
                    </div>
                    <div className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                      <Money
                        amountMinor={Math.max(
                          0,
                          (hasDue ? client.outstandingBalanceMinor : client.monthlyAmountMinor) -
                            (client.walletBalanceMinor || 0)
                        )}
                      />
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Exact out-of-pocket payment required today
                    </p>
                  </div>
                </div>
              </div>

              {/* Suspension & Reactivation Timeline Card */}
              <div className="rounded-3xl glass-panel p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-amber-500 shrink-0">
                      <History className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                        Suspension &amp; Reactivation History
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                        Chronological audit of billing pauses, suspension dates, and reactivation events
                      </p>
                    </div>
                  </div>
                  {client.lastReactivatedAt && (
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                      Last Activated:{' '}
                      {new Date(client.lastReactivatedAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  )}
                </div>

                {!client.suspensionHistory || client.suspensionHistory.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-slate-100/60 dark:bg-white/[0.03] text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>No suspension history recorded — continuous active billing history.</span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Summary KPI Row */}
                    {(() => {
                      const latest = client.suspensionHistory[client.suspensionHistory.length - 1];
                      return (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                          <div className="p-3 rounded-2xl bg-slate-100/70 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              Total Suspension Events
                            </span>
                            <span className="text-sm font-black text-slate-900 dark:text-white mt-0.5 block">
                              {client.suspensionHistory?.length || 0}
                            </span>
                          </div>
                          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20">
                            <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400 block">
                              Last Suspended (Day &amp; Date)
                            </span>
                            <span className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 block">
                              {latest?.from ? formatDayDateTime(latest.from) : '—'}
                            </span>
                          </div>
                          <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
                            <span className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400 block">
                              Last Activated (Day &amp; Date)
                            </span>
                            <span className="text-xs font-bold text-slate-900 dark:text-white mt-0.5 block">
                              {client.lastReactivatedAt
                                ? formatDayDateTime(client.lastReactivatedAt)
                                : isClientSuspended(client.status)
                                ? 'Currently Suspended'
                                : '—'}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    {[...client.suspensionHistory].reverse().map((item, idx) => {
                      const isClosed = Boolean(item.resumedAt);
                      const pausedBy =
                        typeof item.by === 'object' && item.by ? item.by.name : 'Super Admin';
                      const resumedBy =
                        item.resumptionType === 'AUTOMATIC'
                          ? 'System Scheduler (Auto)'
                          : typeof item.resumedBy === 'object' && item.resumedBy
                          ? item.resumedBy.name
                          : 'Super Admin';
                      const formatMonthObj = (m?: { year: number; month: number }) =>
                        m
                          ? new Date(m.year, m.month - 1, 1).toLocaleDateString('en-IN', {
                              month: 'short',
                              year: 'numeric',
                            })
                          : '—';
                      const sameMonthReactivation =
                        isClosed &&
                        item.billingPausedFromMonth &&
                        item.billingResumedFromMonth &&
                        item.billingPausedFromMonth.year === item.billingResumedFromMonth.year &&
                        item.billingPausedFromMonth.month === item.billingResumedFromMonth.month;

                      return (
                        <div
                          key={item._id || idx}
                          className={`p-4 rounded-2xl border text-xs space-y-2.5 ${
                            isClosed
                              ? 'bg-slate-100/60 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10'
                              : 'bg-amber-500/[0.07] border-amber-500/35'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                  isClosed
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25'
                                    : 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                                }`}
                              >
                                {isClosed
                                  ? `Activated (${item.resumptionType === 'AUTOMATIC' ? 'Auto' : 'Manual'})`
                                  : 'Currently Suspended'}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                                {item.type === SuspensionType.PERMANENT ? 'Permanent' : 'Temporary'}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20">
                                Duration: {formatPausedDuration(item.from, item.resumedAt)}
                              </span>
                            </div>
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              {sameMonthReactivation
                                ? `Same-month reactivation (${formatMonthObj(item.billingResumedFromMonth)} billed)`
                                : isClosed
                                ? `Billing Paused: ${formatMonthObj(item.billingPausedFromMonth)} → Restarted: ${formatMonthObj(item.billingResumedFromMonth)}`
                                : `Billing Stopped From: ${formatMonthObj(item.billingPausedFromMonth)}`}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                            <div>
                              <span className="text-[10px] uppercase font-bold text-slate-400 block">
                                Suspended Date &amp; Day
                              </span>
                              <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                                {formatDayDateTime(item.from)}
                              </span>
                              <span className="text-[10px] text-slate-500">By {pausedBy}</span>
                            </div>

                            <div>
                              <span className="text-[10px] uppercase font-bold text-slate-400 block">
                                {item.until ? 'Scheduled Auto-Resume' : 'Suspension Mode'}
                              </span>
                              <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                                {item.until
                                  ? formatDayDateTime(item.until)
                                  : item.type === SuspensionType.PERMANENT
                                  ? 'Indefinite (Permanent)'
                                  : 'Manual reactivation'}
                              </span>
                            </div>

                            <div>
                              <span className="text-[10px] uppercase font-bold text-slate-400 block">
                                Activated Date &amp; Day
                              </span>
                              <span
                                className={`font-semibold block ${
                                  isClosed
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {item.resumedAt
                                  ? formatDayDateTime(item.resumedAt)
                                  : 'Still Suspended'}
                              </span>
                              {item.resumedAt && (
                                <span className="text-[10px] text-slate-500">By {resumedBy}</span>
                              )}
                            </div>
                          </div>

                          <p className="text-slate-600 dark:text-slate-300 pt-1.5 border-t border-slate-200/60 dark:border-white/5">
                            <span className="font-bold">Reason:</span> {item.reason}
                            {item.resumedNote ? (
                              <span className="block text-[11px] text-slate-500 mt-0.5">
                                <span className="font-semibold">Activation Note:</span> {item.resumedNote}
                              </span>
                            ) : null}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB CONTENT: ADVANCE WALLET */}
          {activeTab === 'wallet' && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400">Current Wallet Balance</span>
                  <p className="text-xl font-black text-indigo-600 dark:text-indigo-400">
                    <Money amountMinor={client.walletBalanceMinor} />
                  </p>
                </div>
                <p className="text-xs text-slate-500 max-w-sm text-right">
                  Stored advance credits are automatically deducted to pay upcoming monthly cycle dues.
                </p>
              </div>

              {recentWalletTransactions.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  No advance wallet transactions recorded.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-slate-200/80 dark:border-white/10 text-slate-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Type</th>
                        <th className="py-2.5 px-3">Flow</th>
                        <th className="py-2.5 px-3">Amount</th>
                        <th className="py-2.5 px-3">Balance After</th>
                        <th className="py-2.5 px-3">Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-medium">
                      {recentWalletTransactions.map((tx) => (
                        <tr key={tx._id} className="hover:bg-slate-200/40 dark:hover:bg-white/[0.04]">
                          <td className="py-3 px-3 text-slate-500">
                            {new Date(tx.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="py-3 px-3 font-semibold text-slate-800 dark:text-slate-200">
                            {tx.type}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                                tx.direction === 'IN'
                                  ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {tx.direction === 'IN' ? '+ CREDIT IN' : '- DEBIT OUT'}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                            <Money amountMinor={tx.amountMinor} />
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-400">
                            <Money amountMinor={tx.balanceAfterMinor} />
                          </td>
                          <td className="py-3 px-3 text-slate-500">{tx.note || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB CONTENT: ACCOUNTING LEDGER */}
          {activeTab === 'ledger' && (
            <div className="space-y-3">
              {recentLedgerEntries.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  No ledger transactions recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-slate-200/80 dark:border-white/10 text-slate-500 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Entry Type</th>
                        <th className="py-2.5 px-3">Debit (Charge)</th>
                        <th className="py-2.5 px-3">Credit (Payment)</th>
                        <th className="py-2.5 px-3">Description</th>
                        <th className="py-2.5 px-3">Audit Staff</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-white/5 font-medium">
                      {recentLedgerEntries.map((l) => (
                        <tr key={l._id} className="hover:bg-slate-200/40 dark:hover:bg-white/[0.04]">
                          <td className="py-3 px-3 text-slate-500">
                            {new Date(l.occurredAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </td>
                          <td className="py-3 px-3 font-bold text-slate-800 dark:text-slate-200">
                            {l.entryType}
                          </td>
                          <td className="py-3 px-3 font-bold text-rose-600 dark:text-rose-400">
                            {l.debitMinor > 0 ? <Money amountMinor={l.debitMinor} /> : '—'}
                          </td>
                          <td className="py-3 px-3 font-bold text-emerald-600 dark:text-emerald-400">
                            {l.creditMinor > 0 ? <Money amountMinor={l.creditMinor} /> : '—'}
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{l.description}</td>
                          <td className="py-3 px-3 text-slate-400">{l.createdBy?.name || 'System Auto'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB CONTENT: INTERNAL REMARKS & NOTES */}
          {activeTab === 'remarks' && (
            <div className="space-y-4">
              {/* Add Remark Form */}
              <form onSubmit={(e) => { void handleAddRemark(e); }} className="flex gap-2.5">
                <input
                  type="text"
                  required
                  value={newRemarkText}
                  onChange={(e) => setNewRemarkText(e.target.value)}
                  placeholder="Record an internal staff note, dispatch update, or client request..."
                  className="flex-1 px-4 py-2.5 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                />
                <button
                  type="submit"
                  disabled={isPostingRemark}
                  className="px-5 py-2.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isPostingRemark ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>Add Note</span>
                </button>
              </form>

              {/* Remarks List */}
              <div className="space-y-2.5 pt-2">
                {(!client.remarks || client.remarks.length === 0) ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No internal remarks posted yet.</p>
                ) : (
                  client.remarks.map((r, i) => (
                    <div
                      key={r._id || i}
                      className="p-3.5 rounded-2xl bg-slate-100/70 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="font-bold text-slate-700 dark:text-slate-300">
                          {typeof r.createdBy === 'object' && r.createdBy !== null ? r.createdBy.name : 'Staff Member'}
                        </span>
                        <span>
                          {new Date(r.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-200 font-medium">{r.text}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* ─── Collection Modal ─── */}
        {collectionClient && (
          <CollectionModal
            isOpen={isCollectionModalOpen}
            client={collectionClient}
            onClose={() => setIsCollectionModalOpen(false)}
            onSuccess={() => void fetchClient360(selectedYear, false)}
          />
        )}

        {/* ─── Professional Printable & Downloadable Digital Invoice Modal ─── */}
        <ReceiptModal
          isOpen={isReceiptModalOpen}
          onClose={() => setIsReceiptModalOpen(false)}
          payment={selectedReceiptPayment}
          client={
            data?.client
              ? {
                  _id: data.client._id,
                  name: data.client.name,
                  clientCode: data.client.clientCode,
                  phone: data.client.phone,
                  address: data.client.address,
                  macId: data.client.macId || data.client.subscriptions?.[0]?.macId,
                  monthlyAmountMinor: data.client.monthlyAmountMinor,
                  packageName:
                    (data.client.subscriptions || [])
                      .filter((s) => s.isActive !== false)
                      .map((s) => {
                        const pName =
                          typeof s.planId === 'object' && s.planId !== null
                            ? s.planId.name
                            : s.planName;
                        const provName =
                          typeof s.providerId === 'object' && s.providerId !== null
                            ? s.providerId.name
                            : undefined;
                        return [provName, pName].filter(Boolean).join(' • ');
                      })
                      .filter(Boolean)
                      .join(', ') || undefined,
                  outstandingBalanceMinor: data.client.outstandingBalanceMinor,
                }
              : null
          }
        />

        {/* ─── Super Admin Suspension Modal ─── */}
        {isSuspendModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md">
            <div className="w-full max-w-lg rounded-3xl glass-panel bg-white/95 dark:bg-slate-950/90 border border-slate-200 dark:border-white/15 p-6 space-y-4 shadow-2xl">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/20 text-rose-500 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Suspend Client &amp; Stop Monthly Billing
                  </h3>
                  <p className="text-xs text-slate-500">
                    Stops recurring billing starting from the suspension month
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSuspendType(SuspensionType.TEMPORARY)}
                  className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                    suspendType === SuspensionType.TEMPORARY
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-700 dark:text-amber-300'
                      : 'bg-slate-100/60 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-500'
                  }`}
                >
                  <div className="text-xs font-black">Temporary</div>
                  <div className="text-[10px] opacity-80 mt-0.5">Pause billing &amp; service</div>
                </button>
                <button
                  type="button"
                  onClick={() => setSuspendType(SuspensionType.PERMANENT)}
                  className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                    suspendType === SuspensionType.PERMANENT
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-700 dark:text-rose-300'
                      : 'bg-slate-100/60 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-500'
                  }`}
                >
                  <div className="text-xs font-black">Permanent</div>
                  <div className="text-[10px] opacity-80 mt-0.5">Disconnect &amp; stop billing</div>
                </button>
              </div>

              <div className="p-3 rounded-2xl bg-slate-100/70 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10 text-xs flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Suspension Date &amp; Time (Auto-Fetched)
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {formatDayDateTime(suspendActionNow)}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/25 shrink-0">
                  Live Time
                </span>
              </div>

              {suspendType === SuspensionType.TEMPORARY && (
                <div className="p-3.5 rounded-2xl bg-cyan-500/[0.06] border border-cyan-500/25 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                      Reactivation &amp; Billing Resume Schedule
                    </span>
                    <div className="inline-flex rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-200 dark:border-white/15 p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setSuspendAutoMode('SCHEDULED')}
                        className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                          suspendAutoMode === 'SCHEDULED'
                            ? 'bg-cyan-500 text-slate-950 font-black'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        Auto-Schedule
                      </button>
                      <button
                        type="button"
                        onClick={() => setSuspendAutoMode('MANUAL')}
                        className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                          suspendAutoMode === 'MANUAL'
                            ? 'bg-amber-500 text-slate-950 font-black'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        Manual Only
                      </button>
                    </div>
                  </div>

                  {suspendAutoMode === 'SCHEDULED' ? (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          { label: '7 Days', val: getDeadlineDateAfterDays(7) },
                          { label: '15 Days', val: getDeadlineDateAfterDays(15) },
                          { label: '1 Month', val: getDeadlineDateAfterMonths(1) },
                          { label: '2 Months', val: getDeadlineDateAfterMonths(2) },
                          { label: '3 Months', val: getDeadlineDateAfterMonths(3) },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setSuspendDeadlineDate(preset.val)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                              suspendDeadlineDate === preset.val
                                ? 'bg-cyan-500/20 border-cyan-500 text-cyan-700 dark:text-cyan-300'
                                : 'bg-white/60 dark:bg-white/[0.04] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-cyan-400'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Pause Deadline Day *
                          </label>
                          <input
                            type="date"
                            value={suspendDeadlineDate}
                            min={toLocalDateInput(new Date())}
                            onChange={(e) => setSuspendDeadlineDate(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Next-Day Activation Time
                          </label>
                          <input
                            type="time"
                            value={suspendActivationTime}
                            onChange={(e) => setSuspendActivationTime(e.target.value || '00:00')}
                            className="w-full px-3 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                          />
                        </div>
                      </div>

                      {(() => {
                        const scheduledTarget = computeNextDayActivationTimestamp(
                          suspendDeadlineDate,
                          suspendActivationTime
                        );
                        if (!scheduledTarget) return null;
                        const preAlertDay = new Date(
                          scheduledTarget.getTime() - 24 * 60 * 60 * 1000
                        );
                        return (
                          <div className="p-2.5 rounded-xl bg-white/60 dark:bg-slate-900/70 border border-cyan-500/20 text-[11px] space-y-1">
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-500">Auto-Activates Next Day:</span>
                              <span className="font-bold text-cyan-600 dark:text-cyan-300">
                                {formatDayDateTime(scheduledTarget)}
                              </span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-500">Super Admin Pre-Alert:</span>
                              <span className="font-semibold text-indigo-600 dark:text-indigo-300">
                                {formatDayDate(preAlertDay)} (1 day before)
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-500 pt-0.5">
                              You can still manually remove suspension &amp; activate anytime before this deadline.
                            </p>
                          </div>
                        );
                      })()}
                    </>
                  ) : (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Client stays paused indefinitely with billing stopped until Super Admin manually clicks <strong>Reactivate Client</strong>.
                    </p>
                  )}
                </div>
              )}

              {suspendType === SuspensionType.PERMANENT && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Confirm Client Name (<span className="text-rose-500">{client.name}</span>) *
                  </label>
                  <input
                    type="text"
                    value={suspendConfirmationName}
                    onChange={(e) => setSuspendConfirmationName(e.target.value)}
                    placeholder={`Type "${client.name}" to confirm`}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-white/60 dark:bg-slate-900 border border-rose-500/35 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-400"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Reason for Suspension *
                </label>
                <textarea
                  rows={3}
                  required
                  value={suspendReason}
                  onChange={(e) => setSuspendReason(e.target.value)}
                  placeholder="e.g. Non-payment of overdue dues after 3 notices, customer traveling or relocation request..."
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-white/60 dark:bg-slate-900 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-400"
                />
              </div>

              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-700 dark:text-amber-300">
                Billing for the selected suspension month and any following suspended months will be stopped cleanly. Suspended months appear as <strong>Suspended</strong> in the Billing Calendar.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSuspendModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleSuspension()}
                  disabled={isSubmittingSuspension}
                  className="px-5 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingSuspension ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PauseCircle className="w-3.5 h-3.5" />}
                  <span>Confirm Suspension</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ─── Super Admin Reactivate / Lift Suspension Modal ─── */}
        {isReinstateModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md">
            <div className="w-full max-w-md rounded-3xl glass-panel bg-white/95 dark:bg-slate-950/90 border border-slate-200 dark:border-white/15 p-6 space-y-4 shadow-2xl">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-500 flex items-center justify-center">
                  <PlayCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Reactivate Client &amp; Resume Billing
                  </h3>
                  <p className="text-xs text-slate-500">
                    Lift suspension and restart monthly billing from reactivation month
                  </p>
                </div>
              </div>

              {client.suspension && (
                <div className="p-3 rounded-2xl bg-slate-100/70 dark:bg-white/[0.04] text-xs space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Suspended On:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200 text-right">
                      {formatDayDateTime(client.suspension.from)}
                    </span>
                  </div>
                  {client.suspension.until && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Scheduled Auto-Activation:</span>
                      <span className="font-bold text-cyan-600 dark:text-cyan-400 text-right">
                        {formatDayDateTime(client.suspension.until)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Manual Activation Date &amp; Time:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 text-right">
                      {formatDayDateTime(suspendActionNow)} (Auto)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/60 dark:border-white/5">
                    Reason: {client.suspension.reason}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Reactivation Note (Optional)
                </label>
                <textarea
                  rows={2}
                  value={reinstateNote}
                  onChange={(e) => setReinstateNote(e.target.value)}
                  placeholder="e.g. Client returned and requested reconnection..."
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-white/60 dark:bg-slate-900 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
                />
              </div>

              <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-700 dark:text-emerald-300">
                Client status will immediately become <strong>ACTIVE</strong> with today&apos;s date &amp; day registered automatically. Monthly billing will restart from{' '}
                <strong>
                  {new Date().toLocaleDateString('en-IN', {
                    month: 'long',
                    year: 'numeric',
                  })}
                </strong>{' '}
                while passed suspended months remain <strong>Suspended</strong> (₹0.00).
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsReinstateModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleSuspension()}
                  disabled={isSubmittingSuspension}
                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmittingSuspension ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlayCircle className="w-3.5 h-3.5" />}
                  <span>Confirm Reactivation</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
