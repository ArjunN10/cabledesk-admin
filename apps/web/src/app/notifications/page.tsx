'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';
import { UserRole, format, type NotificationCategoryType } from '@cabledesk/shared';
import { toast } from 'sonner';
import {
  Bell,
  AlertTriangle,
  AlertOctagon,
  UserX,
  UserCheck,
  Clock,
  CreditCard,
  CheckCircle2,
  Trash2,
  Search,
  Sparkles,
  RefreshCw,
  ExternalLink,
  ShieldAlert,
  Calendar,
  Layers,
  CheckCheck,
  RotateCcw,
  Wallet,
  LogIn,
  LogOut,
  FileEdit,
  Settings,
} from 'lucide-react';

export interface NotificationPendingClientMeta {
  clientId: string;
  clientCode: string;
  name: string;
  phone?: string;
  pendingMinor: number;
  status?: string;
  agentName?: string;
}

export interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  type: NotificationCategoryType;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | 'SUCCESS';
  metadata?: {
    clientId?: string;
    clientCode?: string;
    clientName?: string;
    amountMinor?: number;
    pendingMinor?: number;
    totalOutstandingMinor?: number;
    totalPendingMinor?: number;
    pendingCount?: number;
    pendingClients?: NotificationPendingClientMeta[];
    collectedAmountMinor?: number;
    creditedToWalletMinor?: number;
    walletBalanceAfterMinor?: number;
    receiptNo?: string;
    agentName?: string;
    agentEmail?: string;
    monthLabel?: string;
    unpaidMonthsCount?: number;
    unpaidMonths?: string[];
    suspensionType?: string;
    reason?: string;
    dueDate?: string;
    daysOverdue?: number;
    phone?: string;
  };
  read: boolean;
  readAt?: string;
  createdAt: string;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [isScanningMonthEnd, setIsScanningMonthEnd] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const isSuperAdmin = user?.role === UserRole.SUPER_ADMIN;

  const fetchNotifications = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (unreadOnly) params.set('unreadOnly', 'true');
      if (selectedType !== 'ALL') params.set('type', selectedType);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      params.set('page', String(page));
      params.set('limit', '25');

      const res = await apiClient<NotificationItem[]>(`/api/v1/notifications?${params.toString()}`);
      if (res.success && res.data) {
        const sorted = [...res.data].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        setNotifications(sorted);
        setUnreadCount(res.unreadCount ?? 0);
        setTotalCount(res.meta?.total ?? res.data.length);
        setTotalPages(res.meta?.totalPages ?? 1);
      }
    } catch {
      toast.error('Failed to load notifications');
    } finally {
      setIsLoading(false);
    }
  }, [unreadOnly, selectedType, searchQuery, page]);

  useEffect(() => {
    if (user) {
      void fetchNotifications();
    }
  }, [user, fetchNotifications]);

  // Real-time SSE listener: append incoming live notifications cleanly without page reload
  useEffect(() => {
    const handleLiveNotif = (event: Event) => {
      const incoming = (event as CustomEvent<NotificationItem>).detail;
      if (!incoming?._id) return;

      setUnreadCount((prev) => prev + (incoming.read ? 0 : 1));
      setTotalCount((prev) => prev + 1);

      const matchesFilter =
        (selectedType === 'ALL' || incoming.type === selectedType) &&
        (!unreadOnly || !incoming.read) &&
        page === 1;

      if (matchesFilter) {
        setNotifications((prev) => {
          if (prev.some((n) => n._id === incoming._id)) return prev;
          return [incoming, ...prev].slice(0, 25);
        });
      }
    };

    window.addEventListener('cabledesk:notification_received', handleLiveNotif);
    return () => {
      window.removeEventListener('cabledesk:notification_received', handleLiveNotif);
    };
  }, [selectedType, unreadOnly, page]);

  // Run on-demand Month-End pending collection check (Super Admin only)
  const handleRunMonthEndScan = async () => {
    setIsScanningMonthEnd(true);
    try {
      const res = await apiClient<{ pendingCount: number; reason?: string }>(
        '/api/v1/notifications/month-end-scan',
        { method: 'POST' }
      );
      if (res.success) {
        if (res.data.pendingCount > 0) {
          toast.success(
            res.message || `Month-end alert generated for ${res.data.pendingCount} unpaid client(s).`
          );
          void fetchNotifications();
        } else {
          toast.info(res.data.reason || 'All active clients have paid for this month!');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Month-end scan failed';
      toast.error(msg);
    } finally {
      setIsScanningMonthEnd(false);
    }
  };

  // Run on-demand delinquency and dues scanner
  const handleRunScan = async () => {
    setIsScanning(true);
    try {
      const res = await apiClient<{
        checkedClients: number;
        currentMonthDueAlerts: number;
        multiMonthOverdueAlerts: number;
        graceOverdueAlerts: number;
      }>('/api/v1/notifications/scan', { method: 'POST' });

      if (res.success) {
        toast.success(
          res.message ||
            `Scanned ${res.data.checkedClients} clients: Found ${res.data.multiMonthOverdueAlerts} multi-month delinquencies, ${res.data.currentMonthDueAlerts} current dues.`
        );
        void fetchNotifications();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Scan failed';
      toast.error(msg);
    } finally {
      setIsScanning(false);
    }
  };

  const handleMarkAsRead = async (id: string) => {
    try {
      const res = await apiClient<NotificationItem>(`/api/v1/notifications/${id}/read`, {
        method: 'PATCH',
      });
      if (res.success) {
        setNotifications((prev) =>
          prev.map((item) => (item._id === id ? { ...item, read: true, readAt: new Date().toISOString() } : item))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch {
      toast.error('Failed to mark notification as read');
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      const res = await apiClient<{ modifiedCount: number }>('/api/v1/notifications/read-all', {
        method: 'POST',
      });
      if (res.success) {
        setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
        setUnreadCount(0);
        toast.success(`Marked ${res.data.modifiedCount} notifications as read`);
      }
    } catch {
      toast.error('Failed to mark all as read');
    }
  };

  const handleDeleteNotification = async (id: string) => {
    try {
      const res = await apiClient<{ deleted: boolean }>(`/api/v1/notifications/${id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        setNotifications((prev) => prev.filter((item) => item._id !== id));
        toast.success('Notification removed');
      }
    } catch {
      toast.error('Failed to delete notification');
    }
  };

  const handleClearRead = async () => {
    try {
      const res = await apiClient<{ deletedCount: number }>('/api/v1/notifications/clear-all?onlyRead=true', {
        method: 'POST',
      });
      if (res.success) {
        toast.success(`Cleared ${res.data.deletedCount} read notifications`);
        void fetchNotifications();
      }
    } catch {
      toast.error('Failed to clear notifications');
    }
  };

  // Metric counts for quick badges
  const metrics = useMemo(() => {
    let multiMonthCount = 0;
    let suspensionCount = 0;
    let dueCount = 0;
    for (const n of notifications) {
      if (n.type === 'MULTI_MONTH_OVERDUE') multiMonthCount++;
      if (n.type === 'SUSPENSION' || n.type === 'REINSTATEMENT') suspensionCount++;
      if (n.type === 'MONTHLY_DUE_UNPAID' || n.type === 'OVERDUE') dueCount++;
    }
    return { multiMonthCount, suspensionCount, dueCount };
  }, [notifications]);

  // Visual helper per type
  const getTypeConfig = (item: NotificationItem) => {
    switch (item.type) {
      case 'MULTI_MONTH_OVERDUE':
        return {
          icon: AlertOctagon,
          badgeText: 'MULTI-MONTH OVERDUE',
          badgeColor: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
          borderAccent: 'border-l-4 border-l-rose-500',
          glow: 'shadow-rose-500/5',
        };
      case 'SUSPENSION':
        return {
          icon: UserX,
          badgeText: 'CLIENT SUSPENDED',
          badgeColor: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
          borderAccent: 'border-l-4 border-l-amber-500',
          glow: 'shadow-amber-500/5',
        };
      case 'REINSTATEMENT':
        return {
          icon: UserCheck,
          badgeText: 'CLIENT REACTIVATED',
          badgeColor: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
          borderAccent: 'border-l-4 border-l-emerald-500',
          glow: 'shadow-emerald-500/5',
        };
      case 'MONTHLY_DUE_UNPAID':
        return {
          icon: Clock,
          badgeText: 'CURRENT MONTH DUE',
          badgeColor: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
          borderAccent: 'border-l-4 border-l-cyan-500',
          glow: 'shadow-cyan-500/5',
        };
      case 'OVERDUE':
        return {
          icon: AlertTriangle,
          badgeText: 'GRACE OVERDUE',
          badgeColor: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
          borderAccent: 'border-l-4 border-l-amber-400',
          glow: 'shadow-amber-500/5',
        };
      case 'BACKUP_SUCCESS':
      case 'BACKUP_FAILURE':
        return {
          icon: Layers,
          badgeText: item.type === 'BACKUP_SUCCESS' ? 'BACKUP SUCCESS' : 'BACKUP FAILED',
          badgeColor:
            item.type === 'BACKUP_SUCCESS'
              ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
              : 'bg-rose-500/15 text-rose-600 border-rose-500/30',
          borderAccent:
            item.type === 'BACKUP_SUCCESS'
              ? 'border-l-4 border-l-emerald-500'
              : 'border-l-4 border-l-rose-500',
          glow: '',
        };
      case 'AGENT_LOGIN':
        return {
          icon: LogIn,
          badgeText: 'AGENT SIGNED IN',
          badgeColor: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
          borderAccent: 'border-l-4 border-l-indigo-500',
          glow: 'shadow-indigo-500/5',
        };
      case 'AGENT_LOGOUT':
        return {
          icon: LogOut,
          badgeText: 'AGENT SIGNED OUT',
          badgeColor: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-400/30',
          borderAccent: 'border-l-4 border-l-slate-400',
          glow: '',
        };
      case 'WALLET_CREDIT':
        return {
          icon: Wallet,
          badgeText: 'WALLET CREDITED',
          badgeColor: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
          borderAccent: 'border-l-4 border-l-emerald-500',
          glow: 'shadow-emerald-500/5',
        };
      case 'COLLECTION_EDIT_REQUEST':
        return {
          icon: FileEdit,
          badgeText: 'COLLECTION EDIT REQUEST',
          badgeColor: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
          borderAccent: 'border-l-4 border-l-amber-500',
          glow: 'shadow-amber-500/5',
        };
      case 'MONTH_END_PENDING':
        return {
          icon: Calendar,
          badgeText: 'MONTH-END PENDING CLIENTS',
          badgeColor: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
          borderAccent: 'border-l-4 border-l-rose-500',
          glow: 'shadow-rose-500/5',
        };
      case 'SYSTEM':
      default:
        return {
          icon: Bell,
          badgeText: 'SYSTEM ALERT',
          badgeColor: 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300 border-slate-300/60 dark:border-white/10',
          borderAccent: 'border-l-4 border-l-slate-400',
          glow: '',
        };
    }
  };

  return (
    <AppShell>
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        {/* Header with Title & Quick Global Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-3xl glass-panel shadow-lg">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500 shadow-sm">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                  Alerts & Notification Center
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Real-time client lifecycle events, automated delinquency detection, and multi-month overdue warnings
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Scan Now Button */}
            <button
              type="button"
              onClick={() => void handleRunScan()}
              disabled={isScanning}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-md shadow-cyan-500/20 transition cursor-pointer disabled:opacity-50"
              title="Inspect all clients and dues for current dues and multi-month delinquencies"
            >
              {isScanning ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Scanning Subscriptions...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Scan for Delinquencies Now</span>
                </>
              )}
            </button>

            {isSuperAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => void handleRunMonthEndScan()}
                  disabled={isScanningMonthEnd}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  title="Check all clients not yet collected for the current month"
                >
                  {isScanningMonthEnd ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Calendar className="w-3.5 h-3.5" />
                  )}
                  <span>Month-End Pending Check</span>
                </button>

                <Link
                  href="/settings?tab=alerts"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl glass-pill text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-cyan-500 transition"
                  title="Configure notification toggles & custom alert sounds"
                >
                  <Settings className="w-3.5 h-3.5 text-cyan-500" />
                  <span>Tone &amp; Alert Settings</span>
                </Link>
              </>
            )}

            {/* Mark All as Read */}
            <button
              type="button"
              onClick={() => void handleMarkAllAsRead()}
              disabled={unreadCount === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl glass-pill text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition disabled:opacity-40 cursor-pointer"
            >
              <CheckCheck className="w-4 h-4 text-emerald-500" />
              <span>Mark All Read</span>
            </button>

            {/* Clear Read Button */}
            <button
              type="button"
              onClick={() => void handleClearRead()}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl glass-pill text-xs font-semibold text-slate-500 hover:text-rose-500 transition cursor-pointer"
              title="Clear all read alerts from list"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Read</span>
            </button>
          </div>
        </div>

        {/* 4 Stat Overview Pillars */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* 1. Total Notifications */}
          <div className="p-4 rounded-2xl glass-card flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Total Alerts
              </span>
              <span className="text-xl font-black text-slate-900 dark:text-[#F8FAFC]">
                {totalCount}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">System-wide event log</span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-slate-200/60 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-slate-300">
              <Layers className="w-4 h-4" />
            </div>
          </div>

          {/* 2. Unread Alerts */}
          <div className="p-4 rounded-2xl glass-card flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Unread Alerts
              </span>
              <span className={`text-xl font-black ${unreadCount > 0 ? 'text-amber-500' : 'text-slate-900 dark:text-white'}`}>
                {unreadCount}
              </span>
              <span className="text-[10px] text-amber-500/80 block mt-0.5">
                {unreadCount > 0 ? 'Awaiting acknowledgement' : 'All clear'}
              </span>
            </div>
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${unreadCount > 0 ? 'bg-amber-500/20 text-amber-500 animate-pulse' : 'bg-slate-200/60 dark:bg-white/10 text-slate-400'}`}>
              <Bell className="w-4 h-4" />
            </div>
          </div>

          {/* 3. Multi-Month Overdue (Severe Delinquency) */}
          <div className="p-4 rounded-2xl glass-card flex items-center justify-between border-rose-500/20">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500 block">
                  &gt; 1 Month Due
                </span>
                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-rose-500/20 text-rose-600 dark:text-rose-400">
                  Critical
                </span>
              </div>
              <span className="text-xl font-black text-rose-600 dark:text-rose-400">
                {metrics.multiMonthCount}
              </span>
              <span className="text-[10px] text-rose-500/80 block mt-0.5">Multiple unpaid cycles</span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 flex items-center justify-center text-rose-500">
              <AlertOctagon className="w-4 h-4" />
            </div>
          </div>

          {/* 4. Client Suspensions / Reactivations */}
          <div className="p-4 rounded-2xl glass-card flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Suspension Events
              </span>
              <span className="text-xl font-black text-slate-900 dark:text-[#F8FAFC]">
                {metrics.suspensionCount}
              </span>
              <span className="text-[10px] text-slate-400 block mt-0.5">Status modifications</span>
            </div>
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 flex items-center justify-center text-indigo-500">
              <ShieldAlert className="w-4 h-4" />
            </div>
          </div>
        </div>

        {/* Filter Toolbar & Search */}
        <div className="p-4 rounded-3xl glass-panel space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search client name, code (e.g. CL-001041), alert..."
                className="w-full pl-10 pr-4 py-2 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
              />
            </div>

            {/* Read / Unread Switch */}
            <div className="flex items-center gap-2 self-start md:self-auto">
              <div className="flex items-center p-0.5 rounded-xl bg-slate-200/60 dark:bg-white/[0.04] border border-slate-300/60 dark:border-white/10 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setUnreadOnly(false);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    !unreadOnly
                      ? 'bg-cyan-500 text-white font-bold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  All Alerts
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnreadOnly(true);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1 ${
                    unreadOnly
                      ? 'bg-cyan-500 text-white font-bold shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>Unread Only</span>
                  {unreadCount > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => void fetchNotifications()}
                disabled={isLoading}
                className="p-2.5 rounded-xl glass-pill text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 transition cursor-pointer"
                title="Refresh notifications"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Type Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/60 dark:border-white/5">
            {[
              { id: 'ALL', label: 'All Alerts' },
              { id: 'COLLECTION_EDIT_REQUEST', label: 'Edit Requests', color: 'text-amber-500' },
              { id: 'WALLET_CREDIT', label: 'Wallet Credits', color: 'text-emerald-500' },
              { id: 'MONTH_END_PENDING', label: 'Month-End Pending', color: 'text-rose-500' },
              { id: 'AGENT_LOGIN', label: 'Agent Sign-In', color: 'text-indigo-500' },
              { id: 'AGENT_LOGOUT', label: 'Agent Sign-Out', color: 'text-slate-500' },
              { id: 'MULTI_MONTH_OVERDUE', label: 'Multi-Month Overdue', color: 'text-rose-500' },
              { id: 'MONTHLY_DUE_UNPAID', label: 'Current Month Dues', color: 'text-cyan-500' },
              { id: 'SUSPENSION', label: 'Client Suspensions', color: 'text-amber-500' },
              { id: 'REINSTATEMENT', label: 'Reactivations', color: 'text-emerald-500' },
              { id: 'OVERDUE', label: 'Grace Overdue' },
              { id: 'SYSTEM', label: 'System' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSelectedType(tab.id);
                  setPage(1);
                }}
                className={`text-[11px] font-semibold px-3 py-1.5 rounded-xl border transition cursor-pointer ${
                  selectedType === tab.id
                    ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/40 font-bold shadow-xs'
                    : 'bg-slate-100/70 dark:bg-white/[0.03] text-slate-600 dark:text-slate-400 border-slate-200/80 dark:border-white/10 hover:border-cyan-400/30'
                }`}
              >
                <span className={tab.color}>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Notification Cards List */}
        <div className="space-y-3">
          {isLoading && notifications.length === 0 ? (
            <div className="p-12 text-center rounded-3xl glass-panel space-y-3">
              <RefreshCw className="w-8 h-8 text-cyan-500 animate-spin mx-auto" />
              <p className="text-xs text-slate-500">Loading system notifications and alerts...</p>
            </div>
          ) : notifications.length === 0 ? (
            <div className="p-16 text-center rounded-3xl glass-panel space-y-3">
              <div className="w-14 h-14 rounded-3xl glass-icon-circle flex items-center justify-center text-cyan-500 mx-auto">
                <CheckCircle2 className="w-7 h-7 text-emerald-500" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                No Notifications Found
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {unreadOnly
                  ? 'All notifications have been read. There are no pending unread alerts.'
                  : 'No alerts match your current filter parameters.'}
              </p>
              <button
                type="button"
                onClick={() => void handleRunScan()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-white text-xs font-bold transition shadow-md shadow-cyan-500/20 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Run System Scan Now</span>
              </button>
            </div>
          ) : (
            notifications.map((item) => {
              const config = getTypeConfig(item);
              const Icon = config.icon;

              return (
                <div
                  key={item._id}
                  className={`p-4 rounded-2xl glass-card transition relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    config.borderAccent
                  } ${!item.read ? 'bg-cyan-500/[0.03] dark:bg-cyan-500/[0.05]' : ''}`}
                >
                  {/* Left Content */}
                  <div className="flex items-start gap-3.5 flex-1 min-w-0">
                    <div className="w-9 h-9 rounded-xl glass-icon-circle flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4 text-cyan-500 dark:text-cyan-300" />
                    </div>

                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Category Badge */}
                        <span
                          className={`text-[9px] font-mono uppercase tracking-wider font-bold px-2 py-0.5 rounded-full border ${config.badgeColor}`}
                        >
                          {config.badgeText}
                        </span>

                        {/* Unread indicator */}
                        {!item.read && (
                          <span className="flex items-center gap-1 text-[10px] font-bold text-cyan-600 dark:text-cyan-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
                            <span>NEW</span>
                          </span>
                        )}

                        {/* Timestamp */}
                        <span className="text-[10px] text-slate-400 font-mono ml-auto md:ml-0">
                          {new Date(item.createdAt).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>

                      {/* Title & Message */}
                      <h4 className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC] leading-snug">
                        {item.title}
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.message}
                      </p>

                      {/* Metadata Highlights: Client Code, Outstanding Dues, Multi-Month Breakdown */}
                      {item.metadata && (
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                          {/* Client Tag */}
                          {item.metadata.clientCode && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/10 font-mono text-[10px] font-bold text-slate-800 dark:text-slate-200">
                              <span>ID: {item.metadata.clientCode}</span>
                              {item.metadata.clientName && <span>• {item.metadata.clientName}</span>}
                            </span>
                          )}

                          {/* Multi-Month Count */}
                          {item.metadata.unpaidMonthsCount && item.metadata.unpaidMonthsCount > 1 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/25 font-bold font-mono text-[10px]">
                              <AlertOctagon className="w-3 h-3" />
                              <span>{item.metadata.unpaidMonthsCount} Unpaid Cycles</span>
                              {item.metadata.unpaidMonths && (
                                <span className="opacity-80">({item.metadata.unpaidMonths.join(', ')})</span>
                              )}
                            </span>
                          )}

                          {/* Amount Minor */}
                          {(typeof item.metadata.totalOutstandingMinor === 'number' ||
                            typeof item.metadata.pendingMinor === 'number') && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-mono font-bold text-[10px]">
                              <span>
                                {format(item.metadata.totalOutstandingMinor ?? item.metadata.pendingMinor ?? 0)} Pending
                              </span>
                            </span>
                          )}

                          {/* Due Date */}
                          {item.metadata.dueDate && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400 font-mono text-[10px]">
                              <Calendar className="w-3 h-3" />
                              <span>
                                Due:{' '}
                                {new Date(item.metadata.dueDate).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </span>
                            </span>
                          )}

                          {/* Suspension Reason */}
                          {item.metadata.reason && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 text-[10px] italic">
                              <span>Reason: &quot;{item.metadata.reason}&quot;</span>
                            </span>
                          )}

                          {/* Wallet Excess Credit Highlight */}
                          {typeof item.metadata.creditedToWalletMinor === 'number' &&
                            item.metadata.creditedToWalletMinor > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-mono font-bold text-[10px]">
                                <Wallet className="w-3 h-3" />
                                <span>
                                  +{format(item.metadata.creditedToWalletMinor)} to Wallet
                                  {typeof item.metadata.walletBalanceAfterMinor === 'number'
                                    ? ` (Bal: ${format(item.metadata.walletBalanceAfterMinor)})`
                                    : ''}
                                </span>
                              </span>
                            )}

                          {/* Agent & Receipt Highlights */}
                          {item.metadata.agentName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20 font-semibold text-[10px]">
                              <UserCheck className="w-3 h-3" />
                              <span>Agent: {item.metadata.agentName}</span>
                            </span>
                          )}
                          {item.metadata.receiptNo && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20 font-mono text-[10px]">
                              <CreditCard className="w-3 h-3" />
                              <span>{item.metadata.receiptNo}</span>
                            </span>
                          )}
                        </div>
                      )}

                      {/* Month-End Unpaid Clients List Breakdown */}
                      {item.type === 'MONTH_END_PENDING' &&
                        Array.isArray(item.metadata?.pendingClients) &&
                        item.metadata.pendingClients.length > 0 && (
                          <div className="mt-2 p-3 rounded-xl bg-rose-500/5 border border-rose-500/20 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-bold text-rose-700 dark:text-rose-300">
                              <span>
                                Uncollected Clients ({item.metadata.pendingClients.length})
                              </span>
                              {typeof item.metadata.totalPendingMinor === 'number' && (
                                <span className="font-mono">
                                  Total Pending: {format(item.metadata.totalPendingMinor)}
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pr-1">
                              {item.metadata.pendingClients.map((pc) => (
                                <Link
                                  key={pc.clientId}
                                  href={`/clients/${pc.clientId}`}
                                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/70 dark:bg-slate-900/60 border border-rose-500/15 hover:border-cyan-500/40 transition text-[11px]"
                                >
                                  <div className="min-w-0">
                                    <span className="font-bold text-slate-900 dark:text-white truncate block">
                                      {pc.name}
                                    </span>
                                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                                      {pc.clientCode}
                                    </span>
                                  </div>
                                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                                    {format(pc.pendingMinor)}
                                  </span>
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center pt-2 md:pt-0 border-t md:border-t-0 border-slate-200/60 dark:border-white/5 w-full md:w-auto justify-end">
                    {/* Link to 360 Client Profile */}
                    {item.metadata?.clientId && (
                      <Link
                        href={`/clients/${item.metadata.clientId}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-cyan-500/10 hover:bg-cyan-500 text-cyan-600 dark:text-cyan-400 hover:text-white transition cursor-pointer border border-cyan-500/20"
                        title="Open client profile and billing history"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>View Client Profile</span>
                      </Link>
                    )}

                    {/* Mark Read Button */}
                    {!item.read && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAsRead(item._id)}
                        className="p-1.5 rounded-xl glass-pill text-slate-500 hover:text-emerald-500 transition cursor-pointer"
                        title="Mark as read"
                      >
                        <CheckCheck className="w-4 h-4" />
                      </button>
                    )}

                    {/* Delete Alert Button */}
                    <button
                      type="button"
                      onClick={() => void handleDeleteNotification(item._id)}
                      className="p-1.5 rounded-xl glass-pill text-slate-400 hover:text-rose-500 transition cursor-pointer"
                      title="Dismiss alert"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between p-4 rounded-2xl glass-panel text-xs">
            <span className="text-slate-500 font-mono">
              Page {page} of {totalPages} ({totalCount} total alerts)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-3 py-1.5 rounded-xl glass-pill font-semibold disabled:opacity-40 transition cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="px-3 py-1.5 rounded-xl glass-pill font-semibold disabled:opacity-40 transition cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}

