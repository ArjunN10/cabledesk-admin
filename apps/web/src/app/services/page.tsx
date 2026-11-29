'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';
import { AppShell } from '@/components/AppShell';
import { Tooltip } from '@/components/Tooltip';
import { ServiceType, UserRole } from '@cabledesk/shared';
import { toast } from 'sonner';
import {
  Layers,
  Tv,
  Wifi,
  Building,
  Plus,
  Search,
  RefreshCw,
  X,
  Server,
  Sparkles,
  Phone,
  CheckCircle2,
  Trash2,
  Loader2,
} from 'lucide-react';

interface ProviderItem {
  _id: string;
  name: string;
  serviceType: ServiceType;
  contact?: string;
  isActive: boolean;
}

interface CategoryItem {
  _id: string;
  name: string;
  type: ServiceType;
  description?: string;
  isActive: boolean;
}

export default function ServicesPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [providers, setProviders] = useState<ProviderItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const isSuperAdmin = user?.role === UserRole.SUPER_ADMIN;

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [serviceFilter, setServiceFilter] = useState<'ALL' | ServiceType>('ALL');

  // Modal State
  const [isCreateSubcategoryOpen, setIsCreateSubcategoryOpen] = useState(false);
  const [providerToDelete, setProviderToDelete] = useState<ProviderItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form states for Subcategory / Provider
  const [provName, setProvName] = useState('');
  const [provServiceType, setProvServiceType] = useState<ServiceType>(ServiceType.CABLE_TV);
  const [provContact, setProvContact] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Handle Delete Subcategory (Super Admin only)
  const handleDeleteSubcategory = async () => {
    if (!providerToDelete) return;
    const target = providerToDelete;
    setIsDeleting(true);
    try {
      const res = await apiClient<{ deleted: boolean; id: string; name?: string }>(
        `/api/v1/providers/${target._id}`,
        { method: 'DELETE' }
      );
      if (res.success) {
        toast.success(`Subcategory "${target.name}" deleted successfully.`);
        setProviders((prev) => prev.filter((p) => p._id !== target._id));
        setProviderToDelete(null);
        void fetchCatalogData();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete subcategory';
      toast.error(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.replace('/auth/login');
    }
  }, [user, isAuthLoading, router]);

  const fetchCatalogData = async () => {
    setIsLoading(true);
    try {
      const [provRes, servicesRes] = await Promise.allSettled([
        apiClient<ProviderItem[]>('/api/v1/providers'),
        apiClient<CategoryItem[]>('/api/v1/services'),
      ]);

      if (provRes.status === 'fulfilled' && provRes.value.data) {
        setProviders(provRes.value.data);
      }
      if (servicesRes.status === 'fulfilled' && servicesRes.value.data) {
        setCategories(servicesRes.value.data);
      }
    } catch {
      toast.error('Failed to load services & providers');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      void fetchCatalogData();
    }
  }, [user]);

  // Handle Create Subcategory / Provider
  const handleCreateSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!provName.trim()) {
      toast.error('Please enter subcategory / provider name');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiClient<ProviderItem>('/api/v1/providers', {
        method: 'POST',
        body: JSON.stringify({
          name: provName.trim(),
          serviceType: provServiceType,
          contact: provContact.trim() || undefined,
        }),
      });

      if (res.success) {
        toast.success(`Subcategory "${provName}" added under ${provServiceType}!`);
        setIsCreateSubcategoryOpen(false);
        setProvName('');
        setProvContact('');
        void fetchCatalogData();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create subcategory';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filtered providers
  const filteredProviders = useMemo(() => {
    return providers.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.contact && p.contact.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesType = serviceFilter === 'ALL' || p.serviceType === serviceFilter;
      return matchesSearch && matchesType;
    });
  }, [providers, searchQuery, serviceFilter]);

  const cableSubcategories = useMemo(
    () =>
      providers.filter(
        (p) =>
          p.serviceType === ServiceType.CABLE_TV &&
          (!searchQuery.trim() ||
            p.name.toLowerCase().includes(searchQuery.toLowerCase().trim()) ||
            (p.contact && p.contact.toLowerCase().includes(searchQuery.toLowerCase().trim())))
      ),
    [providers, searchQuery]
  );

  const internetSubcategories = useMemo(
    () =>
      providers.filter(
        (p) =>
          p.serviceType === ServiceType.INTERNET &&
          (!searchQuery.trim() ||
            p.name.toLowerCase().includes(searchQuery.toLowerCase().trim()) ||
            (p.contact && p.contact.toLowerCase().includes(searchQuery.toLowerCase().trim())))
      ),
    [providers, searchQuery]
  );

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
                Service & Category Management
              </h1>
              <span className="shrink-0 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
                {providers.length} Subcategories Active
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium leading-relaxed">
              Cable TV MSOs (Asianet), Broadband FTTH ISPs, and Multi-Provider Routing Architecture
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
            <Tooltip content="Refresh subcategories & services">
              <button
                onClick={() => void fetchCatalogData()}
                disabled={isLoading}
                className="p-2 sm:p-2.5 rounded-full glass-pill text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition cursor-pointer"
                title="Refresh services"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
              </button>
            </Tooltip>

            <Tooltip content="Add new Cable or Internet Subcategory / Provider">
              <button
                onClick={() => {
                  setProvServiceType(ServiceType.CABLE_TV);
                  setIsCreateSubcategoryOpen(true);
                }}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>Add Subcategory</span>
              </button>
            </Tooltip>
          </div>
        </div>

        {/* ─── Metric Overview Cards ─── */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4">
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Total Subcategories</span>
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500 shrink-0">
                <Layers className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-[#F8FAFC]">{providers.length}</div>
              <p className="text-[10px] sm:text-[11px] text-cyan-600 dark:text-cyan-400 font-semibold mt-0.5 truncate">
                MSOs, ISPs & Partner Carriers
              </p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Cable Subcategories</span>
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-2xl glass-icon-circle flex items-center justify-center text-amber-500 shrink-0">
                <Tv className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-amber-600 dark:text-amber-400">
                {cableSubcategories.length}
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">Asianet & active cable MSOs</p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 truncate">Internet Subcategories</span>
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-2xl glass-icon-circle flex items-center justify-center text-indigo-500 shrink-0">
                <Wifi className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-indigo-600 dark:text-indigo-400">
                {internetSubcategories.length}
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">Fiber & Broadband ISPs (up to 5 addable)</p>
            </div>
          </div>
        </div>

        {/* ─── Search & Category Filter Toolbar ─── */}
        <div className="p-4 rounded-3xl glass-panel space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search subcategory or provider name..."
                className="w-full pl-10 pr-4 py-2 rounded-full bg-white/80 dark:bg-slate-950/80 border border-slate-300/80 dark:border-white/15 text-xs sm:text-sm text-slate-900 dark:text-[#F8FAFC] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              <button
                onClick={() => setServiceFilter('ALL')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                  serviceFilter === 'ALL'
                    ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/20'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                All Subcategories ({providers.length})
              </button>
              <button
                onClick={() => setServiceFilter(ServiceType.CABLE_TV)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                  serviceFilter === ServiceType.CABLE_TV
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-md shadow-amber-500/20'
                    : 'text-slate-600 dark:text-slate-400 hover:text-amber-500'
                }`}
              >
                Cable TV ({cableSubcategories.length})
              </button>
              <button
                onClick={() => setServiceFilter(ServiceType.INTERNET)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                  serviceFilter === ServiceType.INTERNET
                    ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/20'
                    : 'text-slate-600 dark:text-slate-400 hover:text-cyan-500'
                }`}
              >
                Broadband ({internetSubcategories.length})
              </button>
            </div>
          </div>
        </div>

        {/* ─── Categories & Subcategories Architecture View ─── */}
        <div className="space-y-6">
          {/* Category 1: Cable TV */}
          {(serviceFilter === 'ALL' || serviceFilter === ServiceType.CABLE_TV) && (
            <div className="rounded-3xl glass-panel p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200/80 dark:border-white/10 gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-amber-500">
                    <Tv className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-black text-slate-900 dark:text-[#F8FAFC]">
                        Cable TV Distribution
                      </h2>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                        Category: CABLE_TV
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                      Subcategories / MSOs configured for Set-Top Box MAC ID authorization. Default: Asianet.
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => {
                    setProvServiceType(ServiceType.CABLE_TV);
                    setIsCreateSubcategoryOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-xs font-bold border border-amber-500/30 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Cable Subcategory</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {cableSubcategories.length === 0 ? (
                  <div className="col-span-full py-8 text-center text-xs text-slate-400 font-medium bg-slate-100/40 dark:bg-white/[0.02] rounded-2xl border border-dashed border-slate-300 dark:border-white/10">
                    No Cable TV subcategories found matching your search.
                  </div>
                ) : (
                  cableSubcategories.map((sub) => (
                    <div
                      key={sub._id}
                      className="p-4 rounded-2xl bg-white/40 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 flex items-center justify-between group hover:border-amber-500/30 transition"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center font-black text-xs">
                          {sub.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{sub.name}</span>
                            {sub.name.toLowerCase().includes('asianet') && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-500 font-bold">
                                Default
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] font-mono text-slate-400">
                            {sub.contact || 'MSO Service'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-emerald-400/20" title="Active" />
                        {isSuperAdmin && (
                          <Tooltip content="Delete subcategory (Super Admin)">
                            <button
                              type="button"
                              onClick={() => setProviderToDelete(sub)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/15 border border-transparent hover:border-rose-500/25 transition cursor-pointer"
                              title="Delete Subcategory"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </Tooltip>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Category 2: Internet Connection */}
          {(serviceFilter === 'ALL' || serviceFilter === ServiceType.INTERNET) && (
            <div className="rounded-3xl glass-panel p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200/80 dark:border-white/10 gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500">
                    <Wifi className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-black text-slate-900 dark:text-[#F8FAFC]">
                        Broadband Internet & FTTH
                      </h2>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
                        Category: INTERNET
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                      Subcategories / ISPs for broadband lines. Allows multi-provider selection (up to 5 addable).
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => {
                    setProvServiceType(ServiceType.INTERNET);
                    setIsCreateSubcategoryOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-600 dark:text-cyan-300 text-xs font-bold border border-cyan-500/30 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Internet Subcategory</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {internetSubcategories.length === 0 ? (
                  <div className="col-span-full py-8 text-center text-xs text-slate-400 font-medium bg-slate-100/40 dark:bg-white/[0.02] rounded-2xl border border-dashed border-slate-300 dark:border-white/10">
                    No Broadband Internet subcategories found matching your search.
                  </div>
                ) : (
                  internetSubcategories.map((sub) => (
                    <div
                      key={sub._id}
                      className="p-4 rounded-2xl bg-white/40 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 flex items-center justify-between group hover:border-cyan-500/30 transition"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-cyan-500/10 text-cyan-500 flex items-center justify-center font-black text-xs">
                          {sub.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{sub.name}</span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-400">
                            {sub.contact || 'ISP Gateway'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-emerald-400/20" title="Active" />
                        {isSuperAdmin && (
                          <Tooltip content="Delete subcategory (Super Admin)">
                            <button
                              type="button"
                              onClick={() => setProviderToDelete(sub)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/15 border border-transparent hover:border-rose-500/25 transition cursor-pointer"
                              title="Delete Subcategory"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </Tooltip>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* ─── Modal: Create Subcategory / Provider ─── */}
        {isCreateSubcategoryOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md animate-in fade-in duration-200">
            <div className="w-full max-w-md rounded-3xl glass-panel bg-white/95 dark:bg-slate-950/90 border border-slate-200 dark:border-white/15 p-6 shadow-2xl">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                    <Building className="w-4 h-4" />
                  </div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Add Subcategory / Provider
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateSubcategoryOpen(false)}
                  className="p-1.5 rounded-full glass-pill text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleCreateSubcategory(e)} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Service Category *
                  </label>
                  <select
                    value={provServiceType}
                    onChange={(e) => setProvServiceType(e.target.value as ServiceType)}
                    className="w-full h-10 px-3 rounded-xl bg-slate-100/80 dark:bg-slate-900 border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC]"
                  >
                    <option value={ServiceType.CABLE_TV}>Cable TV (e.g. Asianet, Hathway, DEN)</option>
                    <option value={ServiceType.INTERNET}>Broadband Internet (e.g. Asianet Broadband, Airtel, Jio)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Subcategory / Provider Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={provName}
                    onChange={(e) => setProvName(e.target.value)}
                    placeholder="e.g. Asianet, Airtel Fiber, Jio Fiber"
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    This subcategory will immediately appear in client onboarding selection.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Support / Contact (Optional)
                  </label>
                  <input
                    type="text"
                    value={provContact}
                    onChange={(e) => setProvContact(e.target.value)}
                    placeholder="e.g. +91 800 100 200 or noc@provider.com"
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setIsCreateSubcategoryOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-400 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-amber-500/25 transition disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmitting ? 'Saving...' : 'Add Subcategory'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {/* ─── Modal: Delete Subcategory (Super Admin only) ─── */}
        {providerToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md animate-in fade-in duration-200">
            <div className="w-full max-w-md rounded-3xl glass-panel bg-white/95 dark:bg-slate-950/90 border border-slate-200 dark:border-white/15 p-6 shadow-2xl space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Delete Subcategory
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Super Admin Authorization Required
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-300 space-y-1">
                <p className="font-semibold">
                  Are you sure you want to delete <span className="font-black underline">&quot;{providerToDelete.name}&quot;</span>?
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Category: <span className="font-mono font-bold">{providerToDelete.serviceType}</span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  This will remove the subcategory and archive any associated plans from active onboarding and routing. Existing client billing records remain safely preserved.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setProviderToDelete(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => {
                    void handleDeleteSubcategory();
                  }}
                  className="px-5 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold shadow-lg shadow-rose-500/25 transition disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                >
                  {isDeleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>{isDeleting ? 'Deleting...' : 'Delete Subcategory'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
