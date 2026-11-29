'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { useBrand } from '@/lib/brand-context';
import { apiClient } from '@/lib/api-client';
import { AppShell } from '@/components/AppShell';
import {
  Tv,
  Users,
  Bell,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Calendar,
  Sparkles,
  Smartphone,
  Receipt,
  Search,
  Wifi,
  ExternalLink,
  UserCheck,
  CreditCard,
  Layers,
  Database,
  Radio,
} from 'lucide-react';
import Link from 'next/link';

export default function AgentHomePage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();
  const { businessName, logo: brandLogo } = useBrand();
  const [clientCount, setClientCount] = useState<number | null>(null);
  const [unreadNotifs, setUnreadNotifs] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentDateFormatted, setCurrentDateFormatted] = useState<string>('');

  // Authentication check
  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.replace('/auth/login');
    }
  }, [user, isAuthLoading, router]);

  // Formatted date
  useEffect(() => {
    const now = new Date();
    setCurrentDateFormatted(
      now.toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    );
  }, []);

  // Time-aware greeting
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  // Fetch quick counts for assigned clients & unread notifications
  useEffect(() => {
    if (!user) return;
    const fetchQuickMeta = async () => {
      try {
        const [clientsRes, notifsRes] = await Promise.allSettled([
          apiClient<unknown[]>('/api/v1/clients'),
          apiClient<unknown[]>('/api/v1/notifications?limit=1'),
        ]);
        if (clientsRes.status === 'fulfilled' && clientsRes.value.data) {
          setClientCount(clientsRes.value.data.length);
        }
        if (notifsRes.status === 'fulfilled' && notifsRes.value.unreadCount !== undefined) {
          setUnreadNotifs(notifsRes.value.unreadCount);
        }
      } catch {
        // Non-blocking
      }
    };
    void fetchQuickMeta();
  }, [user]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/clients?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      router.push('/clients');
    }
  };

  const agentInitials = useMemo(() => {
    if (!user?.name) return 'AG';
    const parts = user.name.trim().split(/\s+/);
    const p0 = parts[0];
    const p1 = parts[1];
    if (p0 && p1) {
      return `${p0.charAt(0)}${p1.charAt(0)}`.toUpperCase();
    }
    return user.name.slice(0, 2).toUpperCase();
  }, [user?.name]);

  return (
    <AppShell>
      <div className="space-y-6 max-w-6xl mx-auto pb-12">
        {/* Top Status & Live Shift Indicator Bar */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-2xl glass-panel shadow-sm">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
              Shift Active • Field Operations Live
            </span>
            <span className="hidden sm:inline text-slate-300 dark:text-white/20">|</span>
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 font-medium">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{currentDateFormatted || 'Today'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="px-3 py-1 rounded-full font-bold bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20 flex items-center gap-1.5">
              <Database className="w-3 h-3 text-cyan-500" />
              <span>Atlas Replica Set Online</span>
            </span>
          </div>
        </div>

        {/* ─── Hero Welcoming Section with Brand & Logo ─── */}
        <div className="relative overflow-hidden rounded-3xl p-6 sm:p-10 glass-panel shadow-xl border border-white/40 dark:border-white/10">
          {/* Ambient Glows */}
          <div className="absolute -top-24 -right-24 w-80 h-80 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-80 h-80 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col md:flex-row items-center md:items-start gap-8">
            {/* Brand Logo Container */}
            <div className="relative group shrink-0">
              <div className="absolute -inset-1.5 rounded-3xl bg-gradient-to-r from-cyan-500 via-teal-500 to-indigo-600 opacity-80 blur-lg group-hover:opacity-100 transition duration-500 animate-pulse" />
              <div className="relative flex items-center justify-center w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-gradient-to-tr from-cyan-600 via-teal-600 to-indigo-700 p-[2px] shadow-2xl overflow-hidden">
                <div className="w-full h-full bg-white/95 dark:bg-slate-950/90 rounded-[22px] flex flex-col items-center justify-center gap-1 text-center p-2 overflow-hidden">
                  {brandLogo ? (
                    <img
                      src={brandLogo}
                      alt={businessName}
                      className="w-full h-full object-contain p-1 rounded-xl"
                    />
                  ) : (
                    <>
                      <Tv className="w-10 h-10 sm:w-12 sm:h-12 text-cyan-600 dark:text-cyan-400 stroke-[2.2] drop-shadow-sm" />
                      <span className="text-[10px] font-black uppercase tracking-wider text-cyan-700 dark:text-cyan-300 truncate max-w-[90px]">
                        {businessName}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Welcoming Content */}
            <div className="flex-1 text-center md:text-left space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border border-cyan-500/25">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Field Collection Agent Workspace</span>
              </div>

              <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-white">
                {greeting},{' '}
                <span className="bg-gradient-to-r from-cyan-500 via-teal-500 to-indigo-600 bg-clip-text text-transparent">
                  {user?.name || 'Field Agent'}
                </span>
                !
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                Welcome to <strong className="text-slate-900 dark:text-white font-bold">{businessName}</strong> — the next-generation Telecom &amp; ISP client operations platform. Your field session is active with verified collection privileges.
              </p>

              {/* Agent Profile & Credential Strip */}
              <div className="pt-2 flex flex-wrap items-center justify-center md:justify-start gap-2.5 text-xs">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                  <div className="w-5 h-5 rounded-full bg-cyan-500 text-white font-black text-[10px] flex items-center justify-center">
                    {agentInitials}
                  </div>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{user?.name}</span>
                </div>

                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Collection Agent Verified</span>
                </div>

                <div className="px-3 py-1.5 rounded-xl bg-slate-100/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 font-mono">
                  {user?.email}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ─── Fast Action Launchpad (Permitted Workflows) ─── */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <span>Field Collection Launchpad</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Direct access to your assigned client directory and operational bulletins
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1: Client Directory */}
            <Link
              href="/clients"
              className="group relative p-6 rounded-3xl glass-panel hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-all duration-300 border border-slate-200/80 dark:border-white/10 shadow-lg hover:shadow-cyan-500/10 flex flex-col justify-between cursor-pointer"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="p-3 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-600 dark:text-cyan-400 group-hover:scale-105 group-hover:bg-cyan-500 group-hover:text-white transition-all">
                    <Users className="w-6 h-6" />
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/25">
                    {clientCount !== null ? `${clientCount} Assigned Clients` : 'Client Directory'}
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white group-hover:text-cyan-600 dark:group-hover:text-cyan-400 transition-colors flex items-center gap-2">
                    <span>Client Directory</span>
                    <ArrowRight className="w-4 h-4 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    Search clients by Name, CBL Code, or MAC ID. Inspect 360 monthly subscription histories, verify wallet balance credits with next-month offsets, and record instant cash or digital collections.
                  </p>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-200/60 dark:border-white/5 flex items-center justify-between text-xs font-bold text-cyan-600 dark:text-cyan-400">
                <span>Open Client Directory</span>
                <span className="group-hover:translate-x-1 transition-transform">→</span>
              </div>
            </Link>

            {/* Card 2: Notifications & Bulletins */}
            <Link
              href="/notifications"
              className="group relative p-6 rounded-3xl glass-panel hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-all duration-300 border border-slate-200/80 dark:border-white/10 shadow-lg hover:shadow-indigo-500/10 flex flex-col justify-between cursor-pointer"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="p-3 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 group-hover:scale-105 group-hover:bg-indigo-500 group-hover:text-white transition-all">
                    <Bell className="w-6 h-6" />
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25">
                    {unreadNotifs > 0 ? `${unreadNotifs} Unread Updates` : 'System Updates'}
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors flex items-center gap-2">
                    <span>Notifications &amp; Alerts</span>
                    <ArrowRight className="w-4 h-4 opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    Review administrative announcements, client connection changes, payment receipts, and automated reconciliation alerts delivered directly from management.
                  </p>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-200/60 dark:border-white/5 flex items-center justify-between text-xs font-bold text-indigo-600 dark:text-indigo-400">
                <span>View All Notifications</span>
                <span className="group-hover:translate-x-1 transition-transform">→</span>
              </div>
            </Link>
          </div>
        </div>

        {/* ─── Quick Client Search Launcher ─── */}
        <div className="p-6 rounded-3xl glass-panel border border-slate-200/80 dark:border-white/10 shadow-md">
          <form onSubmit={handleSearchSubmit} className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Quick Client Lookup
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Enter client name, phone number, CBL code, or MAC ID..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-100/70 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-600 active:scale-95 text-white font-bold text-xs sm:text-sm shadow-md shadow-cyan-500/20 transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>Search Directory</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>

        {/* ─── Brand Operational Guarantees & Standards ─── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
          <div className="p-4 rounded-2xl glass-panel border border-slate-200/60 dark:border-white/5 flex items-start gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">ACID Financial Ledger</h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Zero rounding drift with integer paise calculations and immutable audit records.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl glass-panel border border-slate-200/60 dark:border-white/5 flex items-start gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">Instant Digital Receipts</h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Automatic payment confirmation with verified PDF receipt issuance for clients.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl glass-panel border border-slate-200/60 dark:border-white/5 flex items-start gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">Replica Set Resilient</h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                High-availability MongoDB cluster synchronization across all collection points.
              </p>
            </div>
          </div>
        </div>

        {/* Brand Copyright Footer */}
        <div className="pt-4 text-center text-xs text-slate-400 dark:text-slate-500 font-medium">
          <p>© {new Date().getFullYear()} {businessName} • Telecom &amp; ISP Operations Suite • All rights reserved</p>
        </div>
      </div>
    </AppShell>
  );
}
