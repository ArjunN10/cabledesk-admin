'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Tv,
  Wifi,
  Zap,
  UserCheck,
  CreditCard,
  Plus,
  Trash2,
  CheckCircle2,
  Loader2,
  Sparkles,
  Save,
  Pencil,
  MapPin,
  Clock,
  ShieldCheck,
  Users,
  Globe,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/lib/auth-context';
import { apiClient, formatErrorMessage } from '@/lib/api-client';
import { formatMinor } from '@/components/Money';
import { ServiceType, CollectionType, toMinor } from '@cabledesk/shared';
import { toast } from 'sonner';

interface ProviderItem {
  _id: string;
  name: string;
  serviceType: ServiceType;
  contact?: string;
  isActive: boolean;
}

interface NewClientPageProps {
  editClientId?: string;
}

function ClientFormContent({ editClientId: directEditId }: NewClientPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading: isAuthLoading } = useAuth();

  const editClientId = directEditId || searchParams.get('edit') || null;
  const isEditMode = Boolean(editClientId);

  // Catalog state
  const [providers, setProviders] = useState<ProviderItem[]>([]);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);

  // Existing client state for Edit mode
  const [existingClient, setExistingClient] = useState<{
    _id: string;
    clientCode: string;
    status: string;
    name: string;
    outstandingBalanceMinor?: number;
    walletBalanceMinor?: number;
  } | null>(null);
  const [isLoadingExisting, setIsLoadingExisting] = useState(false);

  // Form Fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [sameAsMobile, setSameAsMobile] = useState(true);
  const [address, setAddress] = useState('');

  // Collection Mode & Agent Assignment
  const [collectionType, setCollectionType] = useState<CollectionType>(CollectionType.AGENT);
  const [assignedAgentId, setAssignedAgentId] = useState('');
  const [agents, setAgents] = useState<Array<{ _id: string; name: string; phone?: string; email: string }>>([]);
  const [isLoadingAgents, setIsLoadingAgents] = useState(false);

  // Service Configuration
  const [serviceCategory, setServiceCategory] = useState<ServiceType>(ServiceType.CABLE_TV);
  const [cableProviderId, setCableProviderId] = useState('');
  const [macId, setMacId] = useState('');
  const [primaryInternetProviderId, setPrimaryInternetProviderId] = useState('');
  const [secondaryProviders, setSecondaryProviders] = useState<string[]>([]);

  // Rates & Package Descriptions
  const [monthlyAmountRupees, setMonthlyAmountRupees] = useState('350');
  const [cableAmountRupees, setCableAmountRupees] = useState('300');
  const [internetAmountRupees, setInternetAmountRupees] = useState('350');

  const [planName, setPlanName] = useState('Asianet Digital Cable');
  const [cablePlanName, setCablePlanName] = useState('Asianet Digital Cable');
  const [internetPlanName, setInternetPlanName] = useState('Broadband Internet');

  const [initialPaymentRupees, setInitialPaymentRupees] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Auth Guard
  useEffect(() => {
    if (!isAuthLoading && !user) {
      router.replace('/auth/login');
    }
  }, [user, isAuthLoading, router]);

  // Load Catalog (Providers / Subcategories)
  useEffect(() => {
    async function loadCatalog() {
      setIsCatalogLoading(true);
      try {
        const provRes = await apiClient<ProviderItem[]>('/api/v1/providers');
        if (provRes.success && provRes.data) {
          const provs = provRes.data;
          setProviders(provs);

          if (!isEditMode) {
            // Default cable provider to Asianet
            const cableList = provs.filter((p) => p.serviceType === ServiceType.CABLE_TV);
            const asianet = cableList.find((p) => p.name.toLowerCase().includes('asianet')) || cableList[0];
            if (asianet) {
              setCableProviderId(asianet._id);
            }

            // Default primary internet provider
            const netList = provs.filter((p) => p.serviceType === ServiceType.INTERNET);
            if (netList.length > 0 && netList[0]) {
              setPrimaryInternetProviderId(netList[0]._id);
            }
          }
        }
      } catch {
        toast.error('Failed to load service providers');
      } finally {
        setIsCatalogLoading(false);
      }
    }

    if (user) {
      void loadCatalog();
    }
  }, [user, isEditMode]);

  // Load Active Collection Agents
  useEffect(() => {
    async function loadAgents() {
      setIsLoadingAgents(true);
      try {
        const res = await apiClient<Array<{ _id?: string; id?: string; name: string; phone?: string; email: string }>>(
          '/api/v1/users?role=COLLECTION_AGENT&status=ACTIVE&limit=100'
        );
        if (res.data && Array.isArray(res.data)) {
          const list = res.data.map((u) => ({
            _id: u._id || u.id || '',
            name: u.name,
            phone: u.phone,
            email: u.email,
          }));
          setAgents(list);
          if (!isEditMode && list.length > 0) {
            setAssignedAgentId((prev) => prev || list[0]!._id);
          }
        }
      } catch (err) {
        console.error('Failed to load agents', err);
      } finally {
        setIsLoadingAgents(false);
      }
    }

    if (user) {
      void loadAgents();
    }
  }, [user, isEditMode]);

  // Load Existing Client Details in Edit Mode
  useEffect(() => {
    if (!editClientId || !user) return;

    async function loadExistingClient() {
      setIsLoadingExisting(true);
      try {
        const res = await apiClient<{
          _id: string;
          clientCode: string;
          name: string;
          phone: string;
          whatsapp?: string;
          address: string;
          macId?: string;
          status: string;
          monthlyAmountMinor: number;
          collectionType?: CollectionType;
          assignedAgentId?: { _id?: string; name?: string } | string;
          outstandingBalanceMinor?: number;
          walletBalanceMinor?: number;
          additionalProviderIds?: Array<{ _id: string } | string>;
          subscriptions?: Array<{
            serviceType: ServiceType;
            providerId: { _id: string; name: string } | string;
            planName?: string;
            macId?: string;
            boxNumber?: string;
            additionalProviderIds?: Array<{ _id: string } | string>;
            amountMinor?: number;
          }>;
        }>(`/api/v1/clients/${editClientId}`);

        if (res.data) {
          const c = res.data;
          setExistingClient({
            _id: c._id,
            clientCode: c.clientCode,
            status: c.status,
            name: c.name,
            outstandingBalanceMinor: c.outstandingBalanceMinor,
            walletBalanceMinor: c.walletBalanceMinor,
          });

          setName(c.name || '');
          setPhone(c.phone || '');
          const wApp = c.whatsapp || c.phone || '';
          setWhatsapp(wApp);
          setSameAsMobile(!c.whatsapp || c.whatsapp === c.phone);
          setAddress(c.address || '');

          if (c.collectionType) {
            setCollectionType(c.collectionType);
          }
          if (c.assignedAgentId) {
            const rawAgent = c.assignedAgentId;
            const aId = typeof rawAgent === 'object' && rawAgent !== null && '_id' in rawAgent
              ? String((rawAgent as { _id?: unknown })._id || '')
              : String(rawAgent);
            if (aId) setAssignedAgentId(aId);
          }

          const cableSub = c.subscriptions?.find((s) => s.serviceType === ServiceType.CABLE_TV);
          const internetSub = c.subscriptions?.find((s) => s.serviceType === ServiceType.INTERNET);
          const bothSub = c.subscriptions?.find((s) => s.serviceType === ServiceType.BOTH_BUNDLE);
          const isBoth = (Boolean(cableSub) && Boolean(internetSub)) || Boolean(bothSub);

          if (isBoth) {
            setServiceCategory(ServiceType.BOTH_BUNDLE);
            const targetCable = cableSub || bothSub;
            if (targetCable) {
              const rawProvId = targetCable.providerId;
              const pId = typeof rawProvId === 'object' && rawProvId !== null ? rawProvId._id : rawProvId;
              if (pId) setCableProviderId(pId);
              setMacId(c.macId || targetCable.macId || targetCable.boxNumber || '');
              if (targetCable.planName) setCablePlanName(targetCable.planName);
              if (targetCable.amountMinor !== undefined) {
                setCableAmountRupees((targetCable.amountMinor / 100).toFixed(2));
              }
            }
            if (internetSub) {
              const rawProvId = internetSub.providerId;
              const pId = typeof rawProvId === 'object' && rawProvId !== null ? rawProvId._id : rawProvId;
              if (pId) setPrimaryInternetProviderId(pId);
              if (internetSub.planName) setInternetPlanName(internetSub.planName);
              if (internetSub.amountMinor !== undefined) {
                setInternetAmountRupees((internetSub.amountMinor / 100).toFixed(2));
              }
              const secondaries = internetSub.additionalProviderIds || c.additionalProviderIds || [];
              const secondaryIds = secondaries
                .map((item) => (typeof item === 'object' && item !== null ? item._id : item))
                .filter(Boolean) as string[];
              if (secondaryIds.length > 0) {
                setSecondaryProviders(secondaryIds);
              }
            } else {
              const secondaries = c.additionalProviderIds || [];
              const secondaryIds = secondaries
                .map((item) => (typeof item === 'object' && item !== null ? item._id : item))
                .filter(Boolean) as string[];
              if (secondaryIds.length > 0) {
                setSecondaryProviders(secondaryIds);
              }
            }
          } else if (cableSub || c.macId) {
            setServiceCategory(ServiceType.CABLE_TV);
            const targetSub = cableSub || c.subscriptions?.[0];
            const rawProvId = targetSub?.providerId;
            const pId = typeof rawProvId === 'object' && rawProvId !== null ? rawProvId._id : rawProvId;
            if (pId) setCableProviderId(pId);
            setMacId(c.macId || targetSub?.macId || targetSub?.boxNumber || '');
            if (targetSub?.planName) setPlanName(targetSub.planName);
          } else {
            setServiceCategory(ServiceType.INTERNET);
            const targetSub = internetSub || c.subscriptions?.[0];
            const rawProvId = targetSub?.providerId;
            const pId = typeof rawProvId === 'object' && rawProvId !== null ? rawProvId._id : rawProvId;
            if (pId) setPrimaryInternetProviderId(pId);
            if (targetSub?.planName) setPlanName(targetSub.planName);
            const secondaries = c.additionalProviderIds || targetSub?.additionalProviderIds || [];
            const secondaryIds = secondaries
              .map((item) => (typeof item === 'object' && item !== null ? item._id : item))
              .filter(Boolean) as string[];
            if (secondaryIds.length > 0) {
              setSecondaryProviders(secondaryIds);
            }
          }

          if (c.monthlyAmountMinor !== undefined) {
            setMonthlyAmountRupees((c.monthlyAmountMinor / 100).toFixed(2));
          }
        }
      } catch {
        toast.error('Failed to load client details for editing');
      } finally {
        setIsLoadingExisting(false);
      }
    }

    void loadExistingClient();
  }, [editClientId, user]);

  // Sync WhatsApp with mobile when sameAsMobile is checked
  useEffect(() => {
    if (sameAsMobile) {
      setWhatsapp(phone);
    }
  }, [phone, sameAsMobile]);

  // Suggest package name when category changes in create mode
  useEffect(() => {
    if (isEditMode) return;
    if (serviceCategory === ServiceType.CABLE_TV) {
      if (!planName || planName === 'Broadband Internet' || planName === 'Cable TV & Broadband Combo') {
        setPlanName('Asianet Digital Cable');
      }
    } else if (serviceCategory === ServiceType.INTERNET) {
      if (!planName || planName === 'Asianet Digital Cable' || planName === 'Cable TV & Broadband Combo') {
        setPlanName('Broadband Internet');
      }
    } else if (serviceCategory === ServiceType.BOTH_BUNDLE) {
      if (!planName || planName === 'Asianet Digital Cable' || planName === 'Broadband Internet') {
        setPlanName('Cable TV & Broadband Combo');
      }
    }
  }, [serviceCategory, planName, isEditMode]);

  // Filter providers
  const cableProviders = useMemo(() => {
    return providers.filter((p) => p.isActive && p.serviceType === ServiceType.CABLE_TV);
  }, [providers]);

  const internetProviders = useMemo(() => {
    return providers.filter((p) => p.isActive && p.serviceType === ServiceType.INTERNET);
  }, [providers]);

  // Multi-provider helpers
  const handleAddSecondaryProvider = () => {
    if (secondaryProviders.length >= 4) {
      toast.error('Maximum of 5 providers (1 primary + 4 secondary) allowed');
      return;
    }
    const unused = internetProviders.find(
      (ip) => ip._id !== primaryInternetProviderId && !secondaryProviders.includes(ip._id)
    );
    setSecondaryProviders((prev) => [...prev, unused ? unused._id : (internetProviders[0]?._id ?? '')]);
  };

  const handleUpdateSecondaryProvider = (index: number, val: string) => {
    setSecondaryProviders((prev) => {
      const next = [...prev];
      next[index] = val;
      return next;
    });
  };

  const handleRemoveSecondaryProvider = (index: number) => {
    setSecondaryProviders((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      toast.error('Client name is required');
      return;
    }

    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      toast.error('Please enter a valid 10-digit mobile number');
      return;
    }

    if (!address.trim()) {
      toast.error('Installation address is required');
      return;
    }

    let subscriptions: Array<{
      serviceType: ServiceType;
      providerId: string;
      amountMinor: number;
      planName?: string;
      macId?: string;
      boxNumber?: string;
      additionalProviderIds?: string[];
    }> = [];

    let totalMonthlyMinor = 0;
    const cleanSecondary = secondaryProviders.filter(Boolean);

    if (serviceCategory === ServiceType.BOTH_BUNDLE) {
      if (!macId.trim()) {
        toast.error('STB / Box MAC ID is required for Digital Cable provisioning');
        return;
      }
      const activeCableProv = cableProviderId || cableProviders[0]?._id;
      if (!activeCableProv) {
        toast.error('Please select an active Cable Provider');
        return;
      }
      const activeInternetProv = primaryInternetProviderId || internetProviders[0]?._id;
      if (!activeInternetProv) {
        toast.error('Please select a Primary Internet Provider');
        return;
      }

      const parsedCable = parseFloat(cableAmountRupees || '0');
      const parsedInternet = parseFloat(internetAmountRupees || '0');
      if (isNaN(parsedCable) || parsedCable < 0 || isNaN(parsedInternet) || parsedInternet < 0) {
        toast.error('Please enter valid monthly amounts for Cable and Internet');
        return;
      }
      if (parsedCable === 0 && parsedInternet === 0) {
        toast.error('Total monthly subscription amount must be greater than zero');
        return;
      }

      const cableMinor = toMinor(parsedCable);
      const internetMinor = toMinor(parsedInternet);
      totalMonthlyMinor = cableMinor + internetMinor;

      subscriptions = [
        {
          serviceType: ServiceType.CABLE_TV,
          providerId: activeCableProv,
          amountMinor: cableMinor,
          planName: cablePlanName.trim() || 'Asianet Digital Cable',
          macId: macId.trim(),
          boxNumber: macId.trim(),
        },
        {
          serviceType: ServiceType.INTERNET,
          providerId: activeInternetProv,
          amountMinor: internetMinor,
          planName: internetPlanName.trim() || 'Broadband Internet',
          additionalProviderIds: cleanSecondary,
        },
      ];
    } else if (serviceCategory === ServiceType.CABLE_TV) {
      if (!macId.trim()) {
        toast.error('STB / Box MAC ID is required for Digital Cable provisioning');
        return;
      }
      const activeCableProv = cableProviderId || cableProviders[0]?._id;
      if (!activeCableProv) {
        toast.error('Please select an active Cable Provider');
        return;
      }
      const parsedMonthly = parseFloat(monthlyAmountRupees || '0');
      if (isNaN(parsedMonthly) || parsedMonthly <= 0) {
        toast.error('Please enter a valid monthly subscription amount (₹)');
        return;
      }
      totalMonthlyMinor = toMinor(parsedMonthly);

      subscriptions = [
        {
          serviceType: ServiceType.CABLE_TV,
          providerId: activeCableProv,
          amountMinor: totalMonthlyMinor,
          planName: planName.trim() || 'Asianet Digital Cable',
          macId: macId.trim(),
          boxNumber: macId.trim(),
        },
      ];
    } else {
      // INTERNET
      const activeInternetProv = primaryInternetProviderId || internetProviders[0]?._id;
      if (!activeInternetProv) {
        toast.error('Please select a Primary Internet Provider');
        return;
      }
      const parsedMonthly = parseFloat(monthlyAmountRupees || '0');
      if (isNaN(parsedMonthly) || parsedMonthly <= 0) {
        toast.error('Please enter a valid monthly subscription amount (₹)');
        return;
      }
      totalMonthlyMinor = toMinor(parsedMonthly);

      subscriptions = [
        {
          serviceType: ServiceType.INTERNET,
          providerId: activeInternetProv,
          amountMinor: totalMonthlyMinor,
          planName: planName.trim() || 'Broadband Internet',
          additionalProviderIds: cleanSecondary,
        },
      ];
    }

    setIsSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        phone: cleanPhone,
        whatsapp: sameAsMobile ? cleanPhone : whatsapp.replace(/\D/g, '') || cleanPhone,
        address: address.trim(),
        collectionType,
        assignedAgentId: collectionType === CollectionType.AGENT && assignedAgentId ? assignedAgentId : null,
        macId: macId.trim() || undefined,
        additionalProviderIds: cleanSecondary.length > 0 ? cleanSecondary : undefined,
        monthlyAmountMinor: totalMonthlyMinor,
        subscriptions,
      };

      if (isEditMode) {
        // Edit Mode: PATCH
        const res = await apiClient<{ _id: string; clientCode: string }>(`/api/v1/clients/${editClientId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });

        if (res.success) {
          toast.success(
            `Client ${name} (${existingClient?.clientCode || 'profile'}) updated successfully!`
          );
          router.push('/clients');
        }
      } else {
        // Create Mode: POST
        if (initialPaymentRupees && parseFloat(initialPaymentRupees) > 0) {
          payload.initialPaymentMinor = toMinor(parseFloat(initialPaymentRupees));
        }

        const res = await apiClient<{ _id: string; clientCode: string }>('/api/v1/clients', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        if (res.success) {
          toast.success(`Client ${name} (${res.data?.clientCode || 'onboarded'}) created successfully!`);
          window.dispatchEvent(new CustomEvent('cabledesk:counts_updated'));
          router.push('/clients');
        }
      }
    } catch (err: unknown) {
      const formatted = formatErrorMessage(
        err,
        isEditMode ? 'Failed to update client configuration' : 'Failed to onboard client'
      );
      toast.error(formatted.title, {
        description: formatted.suggestion
          ? `${formatted.message} ${formatted.suggestion}`
          : formatted.message,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto space-y-6 pb-16">
        {/* Top Header & Breadcrumb */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#94A3B8] mb-1 font-semibold">
              <Link href="/clients" className="hover:text-cyan-500 transition">
                Client Management
              </Link>
              <span>/</span>
              <span className="text-cyan-600 dark:text-cyan-400">
                {isEditMode ? 'Edit Client Profile' : 'Onboard New Client'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                {isEditMode ? 'Edit Client Profile' : 'Onboard New Client'}
              </h1>
              {isEditMode && existingClient && (
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-xl font-mono text-xs font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30">
                    {existingClient.clientCode}
                  </span>
                  <span className="px-2.5 py-1 rounded-xl text-xs font-bold uppercase bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                    {existingClient.status || 'ACTIVE'}
                  </span>
                </div>
              )}
            </div>

            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium">
              {isEditMode
                ? 'Update Asianet Digital Cable STB hardware, multi-ISP broadband redundancy lines, and tariff settings'
                : 'Configure Asianet Digital Cable, Broadband Multi-ISP lines, and assign tariff plans'}
            </p>
          </div>

          <Link
            href="/clients"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full glass-pill text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer self-start sm:self-auto"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Directory</span>
          </Link>
        </div>

        {/* Existing Client Loading State */}
        {isLoadingExisting ? (
          <div className="rounded-3xl glass-panel p-16 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Loading client profile and hardware configuration...
            </p>
          </div>
        ) : (
          /* Main Onboarding / Edit Form */
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
            {/* Card 1: Client Identity & Contact */}
            <div className="rounded-3xl glass-panel p-6 sm:p-8 space-y-6">
              <div className="flex items-center gap-3 pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    1. Client Identity & Contact
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Basic client profile and physical installation coordinates
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Full Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Client Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rajesh Kumar"
                    className="w-full px-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 transition"
                  />
                </div>

                {/* Mobile Number */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Primary Mobile Number (10 Digits) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                      +91
                    </span>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                      placeholder="9876543210"
                      className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 transition"
                    />
                  </div>
                </div>

                {/* WhatsApp Number */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      WhatsApp Number
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-cyan-600 dark:text-cyan-400 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sameAsMobile}
                        onChange={(e) => setSameAsMobile(e.target.checked)}
                        className="rounded accent-cyan-500 w-3.5 h-3.5 cursor-pointer"
                      />
                      <span>Same as Mobile</span>
                    </label>
                  </div>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                      +91
                    </span>
                    <input
                      type="tel"
                      disabled={sameAsMobile}
                      maxLength={10}
                      value={sameAsMobile ? phone : whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value.replace(/\D/g, ''))}
                      placeholder="9876543210"
                      className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 disabled:opacity-50 transition"
                    />
                  </div>
                </div>

                {/* Installation Address */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Installation Address & Landmark *
                  </label>
                  <div className="relative">
                    <MapPin className="absolute left-4 top-3.5 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="House/Flat No., Street, Landmark..."
                      className="w-full pl-11 pr-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 transition"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Card 2: Collection Mode & Agent Assignment */}
            <div className="rounded-3xl glass-panel p-6 sm:p-8 space-y-6">
              <div className="flex items-center gap-3 pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-emerald-500">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    2. Collection Mode & Agent Assignment
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Configure monthly payment collection: Doorstep agent collection vs. direct online payment
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Option 1: Agent Collection */}
                <button
                  type="button"
                  onClick={() => setCollectionType(CollectionType.AGENT)}
                  className={`p-5 rounded-2xl text-left border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    collectionType === CollectionType.AGENT
                      ? 'bg-emerald-500/15 border-emerald-500/50 shadow-lg shadow-emerald-500/10 ring-2 ring-emerald-500/30'
                      : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        collectionType === CollectionType.AGENT
                          ? 'bg-emerald-500 text-slate-950 font-bold'
                          : 'bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <UserCheck className="w-5 h-5" />
                    </div>
                    {collectionType === CollectionType.AGENT && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/40">
                        Active Mode
                      </span>
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">Agent Collection (Doorstep)</h3>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
                      Assigned field collection agent collects monthly dues directly from client doorstep. Client appears in the assigned agent's collection list.
                    </p>
                  </div>
                </button>

                {/* Option 2: Online Collection */}
                <button
                  type="button"
                  onClick={() => setCollectionType(CollectionType.ONLINE)}
                  className={`p-5 rounded-2xl text-left border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    collectionType === CollectionType.ONLINE
                      ? 'bg-purple-500/15 border-purple-500/50 shadow-lg shadow-purple-500/10 ring-2 ring-purple-500/30'
                      : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        collectionType === CollectionType.ONLINE
                          ? 'bg-purple-500 text-white font-bold'
                          : 'bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Globe className="w-5 h-5" />
                    </div>
                    {collectionType === CollectionType.ONLINE && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-600 dark:text-purple-300 border border-purple-500/40">
                        Active Mode
                      </span>
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">Online Collection (Direct / Admin)</h3>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
                      Direct online payments, QR, or office collections managed by Super Admin/Admins. Completely hidden from field collection agents.
                    </p>
                  </div>
                </button>
              </div>

              {/* Agent Assignment Dropdown (Shown only when collectionType === AGENT) */}
              {collectionType === CollectionType.AGENT ? (
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      Assigned Collection Agent *
                    </label>
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {isLoadingAgents ? 'Loading agents...' : `${agents.length} collection agent${agents.length === 1 ? '' : 's'} available`}
                    </span>
                  </div>
                  {agents.length === 0 && !isLoadingAgents ? (
                    <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs">
                      No active collection agents found. You can add collection agents in Staff Directory.
                    </div>
                  ) : (
                    <select
                      value={assignedAgentId}
                      onChange={(e) => setAssignedAgentId(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl bg-white/80 dark:bg-slate-950/80 border border-emerald-500/30 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-400 transition"
                    >
                      <option value="">-- Select Field Collection Agent --</option>
                      {agents.map((agent) => (
                        <option key={agent._id} value={agent._id}>
                          {agent.name} {agent.phone ? `(${agent.phone})` : ''} — {agent.email}
                        </option>
                      ))}
                    </select>
                  )}
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Multiple agents can be active in the system. The selected agent will see this client on their mobile collection list, and all collections made by them will be credited and audited specifically under their name.
                  </p>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-purple-500 shrink-0" />
                  <p className="text-xs text-purple-700 dark:text-purple-300">
                    <strong>Online Collection Secured:</strong> This client is marked for direct online/portal billing. Field collection agents will have no access to this client's profile, balance, or collection operations.
                  </p>
                </div>
              )}
            </div>

            {/* Card 3: Subscription Service Category Selection */}
            <div className="rounded-3xl glass-panel p-6 sm:p-8 space-y-6">
              <div className="flex items-center gap-3 pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-indigo-500">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    3. Subscription Service Category
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Select the core service type: Digital Cable TV, High-speed Internet, or Dual Bundle Combo
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Cable TV Pill Card */}
                <button
                  type="button"
                  onClick={() => setServiceCategory(ServiceType.CABLE_TV)}
                  className={`p-5 rounded-2xl text-left border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    serviceCategory === ServiceType.CABLE_TV
                      ? 'bg-amber-500/15 border-amber-500/50 shadow-lg shadow-amber-500/10 ring-2 ring-amber-500/30'
                      : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        serviceCategory === ServiceType.CABLE_TV
                          ? 'bg-amber-500 text-slate-950 font-bold'
                          : 'bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Tv className="w-5 h-5" />
                    </div>
                    {serviceCategory === ServiceType.CABLE_TV && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/40">
                        Active Choice
                      </span>
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">Cable TV</h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Asianet & digital MSO lines with Set-Top Box MAC ID binding
                    </p>
                  </div>
                </button>

                {/* Internet Pill Card */}
                <button
                  type="button"
                  onClick={() => setServiceCategory(ServiceType.INTERNET)}
                  className={`p-5 rounded-2xl text-left border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    serviceCategory === ServiceType.INTERNET
                      ? 'bg-cyan-500/15 border-cyan-500/50 shadow-lg shadow-cyan-500/10 ring-2 ring-cyan-500/30'
                      : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        serviceCategory === ServiceType.INTERNET
                          ? 'bg-cyan-500 text-slate-950 font-bold'
                          : 'bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Wifi className="w-5 h-5" />
                    </div>
                    {serviceCategory === ServiceType.INTERNET && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border border-cyan-500/40">
                        Active Choice
                      </span>
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">Internet</h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Broadband FTTH with Primary ISP and up to 5 multi-provider links
                    </p>
                  </div>
                </button>

                {/* Both (Cable + Internet) Pill Card */}
                <button
                  type="button"
                  onClick={() => setServiceCategory(ServiceType.BOTH_BUNDLE)}
                  className={`p-5 rounded-2xl text-left border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    serviceCategory === ServiceType.BOTH_BUNDLE
                      ? 'bg-indigo-500/15 border-indigo-500/50 shadow-lg shadow-indigo-500/10 ring-2 ring-indigo-500/30'
                      : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        serviceCategory === ServiceType.BOTH_BUNDLE
                          ? 'bg-indigo-500 text-white font-bold'
                          : 'bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Zap className="w-5 h-5" />
                    </div>
                    {serviceCategory === ServiceType.BOTH_BUNDLE && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/40">
                        Both Services Enabled
                      </span>
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">Both (Cable + Internet)</h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Simultaneous provisioning of Cable TV Set-Top Box and Broadband Internet lines
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Card 4: Dynamic Hardware & Subcategory Provisioning */}
            <div className="rounded-3xl glass-panel p-6 sm:p-8 space-y-6">
              <div className="flex items-center gap-3 pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-amber-500">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    4. Hardware & Subcategory Routing
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Hardware identifier authorization, MSO routing, and ISP failover configuration
                  </p>
                </div>
              </div>

              {/* Both Services Notice Banner */}
              {serviceCategory === ServiceType.BOTH_BUNDLE && (
                <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex items-center gap-3 text-xs text-indigo-700 dark:text-indigo-300">
                  <Sparkles className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span>
                    <strong>Both Services Enabled:</strong> Both Cable TV Set-Top Box and Broadband Internet routing are active and required below.
                  </span>
                </div>
              )}

              {/* 3A: CABLE TV HARDWARE & SUBCATEGORY SECTION */}
              {(serviceCategory === ServiceType.CABLE_TV || serviceCategory === ServiceType.BOTH_BUNDLE) && (
                <div className="p-5 rounded-2xl bg-amber-500/[0.06] border border-amber-500/20 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-2">
                      <Tv className="w-4 h-4" />
                      <span>Cable TV Hardware & Subcategory</span>
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                      Default: Asianet
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Cable Provider Dropdown */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Cable Provider (Subcategory) *
                      </label>
                      <select
                        value={cableProviderId}
                        onChange={(e) => setCableProviderId(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                      >
                        {cableProviders.map((prov) => (
                          <option key={prov._id} value={prov._id} className="dark:bg-slate-900">
                            {prov.name} {prov.name.toLowerCase().includes('asianet') ? '(Default)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* STB MAC ID */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        STB / Box MAC ID (Activated) *
                      </label>
                      <input
                        type="text"
                        required
                        value={macId}
                        onChange={(e) => setMacId(e.target.value.toUpperCase())}
                        placeholder="e.g. 00:1A:2B:3C:4D:5E"
                        className="w-full px-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400 placeholder:text-slate-400 dark:placeholder:text-slate-600"
                      />
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Required for digital set-top box conditional access authorization.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* 3B: BROADBAND INTERNET SERVICE PROVIDERS SECTION */}
              {(serviceCategory === ServiceType.INTERNET || serviceCategory === ServiceType.BOTH_BUNDLE) && (
                <div className="p-5 rounded-2xl bg-cyan-500/[0.06] border border-cyan-500/20 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span className="text-xs font-bold text-cyan-600 dark:text-cyan-400 uppercase tracking-wider flex items-center gap-2">
                      <Wifi className="w-4 h-4" />
                      <span>
                        Internet Service Providers ({secondaryProviders.length + 1}/5 Configured)
                      </span>
                    </span>

                    {secondaryProviders.length < 4 && (
                      <button
                        type="button"
                        onClick={handleAddSecondaryProvider}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300 text-xs font-bold transition cursor-pointer self-start sm:self-auto"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Secondary Provider</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Primary Internet Provider */}
                    <div className="md:col-span-2 sm:md:col-span-1">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Primary Internet Provider *
                      </label>
                      <select
                        value={primaryInternetProviderId}
                        onChange={(e) => setPrimaryInternetProviderId(e.target.value)}
                        className="w-full px-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                      >
                        {internetProviders.map((prov) => (
                          <option key={prov._id} value={prov._id} className="dark:bg-slate-900">
                            {prov.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Secondary Providers List */}
                  {secondaryProviders.length > 0 && (
                    <div className="pt-2 border-t border-cyan-500/20 space-y-3">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block">
                        Secondary / Multi-ISP Redundancy Links (Up to 5 total)
                      </span>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {secondaryProviders.map((provId, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-2 p-2.5 rounded-2xl bg-white/50 dark:bg-slate-950/40 border border-slate-200 dark:border-white/10"
                          >
                            <span className="text-xs font-bold text-slate-500 w-6">#{idx + 2}</span>
                            <select
                              value={provId}
                              onChange={(e) => handleUpdateSecondaryProvider(idx, e.target.value)}
                              className="flex-1 px-3 py-2 rounded-xl bg-transparent border border-slate-300 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                            >
                              {internetProviders.map((prov) => (
                                <option key={prov._id} value={prov._id} className="dark:bg-slate-900">
                                  {prov.name}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleRemoveSecondaryProvider(idx)}
                              className="p-2 rounded-xl text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                              title="Remove secondary provider"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Card 4: Plan Tariff & Upfront Payment */}
            <div className="rounded-3xl glass-panel p-6 sm:p-8 space-y-6">
              <div className="flex items-center gap-3 pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-emerald-500">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    4. Subscription Rate & Financial Allocation
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    {isEditMode
                      ? 'Adjust the monthly recurring subscription amount (₹) and package description'
                      : 'Enter the monthly recurring subscription amount (₹) and record any optional advance collection'}
                  </p>
                </div>
              </div>

              {serviceCategory === ServiceType.BOTH_BUNDLE ? (
                /* Both Services Dual Tariff Allocation */
                <div className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* Cable TV Rate & Plan */}
                    <div className="p-4 rounded-2xl bg-amber-500/[0.06] border border-amber-500/20 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400">
                        <Tv className="w-4 h-4" />
                        <span>Cable TV Tariff & Plan</span>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Cable Monthly Rate (₹) *
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-500">₹</span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={cableAmountRupees}
                            onChange={(e) => setCableAmountRupees(e.target.value)}
                            placeholder="300"
                            className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-white/70 dark:bg-slate-900 border border-slate-300 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Cable Package Description
                        </label>
                        <input
                          type="text"
                          value={cablePlanName}
                          onChange={(e) => setCablePlanName(e.target.value)}
                          placeholder="e.g. Asianet Digital Cable 150 Channels"
                          className="w-full px-3 py-2 rounded-xl bg-white/70 dark:bg-slate-900 border border-slate-300 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      </div>
                    </div>

                    {/* Broadband Internet Rate & Plan */}
                    <div className="p-4 rounded-2xl bg-cyan-500/[0.06] border border-cyan-500/20 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-bold text-cyan-600 dark:text-cyan-400">
                        <Wifi className="w-4 h-4" />
                        <span>Broadband Internet Tariff & Plan</span>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Internet Monthly Rate (₹) *
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-cyan-500">₹</span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={internetAmountRupees}
                            onChange={(e) => setInternetAmountRupees(e.target.value)}
                            placeholder="350"
                            className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-white/70 dark:bg-slate-900 border border-slate-300 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Internet Package Description
                        </label>
                        <input
                          type="text"
                          value={internetPlanName}
                          onChange={(e) => setInternetPlanName(e.target.value)}
                          placeholder="e.g. 100 Mbps Unlimited Fiber"
                          className="w-full px-3 py-2 rounded-xl bg-white/70 dark:bg-slate-900 border border-slate-300 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Total Combined Rate Banner */}
                  <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                      <Zap className="w-4 h-4 text-indigo-500 shrink-0" />
                      <span>Combined Monthly Recurring Billing Amount:</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-slate-500 font-mono">
                        (₹{(parseFloat(cableAmountRupees || '0')).toFixed(2)} Cable + ₹{(parseFloat(internetAmountRupees || '0')).toFixed(2)} Internet)
                      </span>
                      <span className="text-base font-black text-indigo-600 dark:text-indigo-400">
                        ₹{(parseFloat(cableAmountRupees || '0') + parseFloat(internetAmountRupees || '0')).toFixed(2)} / mo
                      </span>
                    </div>
                  </div>

                  {/* Initial Upfront Payment (Only shown during new client onboarding) */}
                  {!isEditMode ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Initial Upfront Payment (₹) (Optional)
                      </label>
                      <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                          ₹
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={initialPaymentRupees}
                          onChange={(e) => setInitialPaymentRupees(e.target.value)}
                          placeholder="0.00"
                          className="w-full pl-9 pr-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 transition"
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Optional cash/UPI received during installation. Auto-credited to client wallet.
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 flex flex-col justify-center">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        <ShieldCheck className="w-4 h-4 text-emerald-500" />
                        <span>Ledger Balance Status</span>
                      </div>
                      <div className="flex items-center gap-4 text-xs font-mono">
                        <div>
                          <span className="text-slate-500">Pending Dues: </span>
                          <span className="font-bold text-rose-500">
                            {formatMinor(existingClient?.outstandingBalanceMinor ?? 0)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">Wallet Credit: </span>
                          <span className="font-bold text-cyan-500">
                            {formatMinor(existingClient?.walletBalanceMinor ?? 0)}
                          </span>
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1.5">
                        Payments & billing adjustments are tracked via the 360° Profile & Ledger module.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Monthly Subscription Rate Input (Manual Entry) */}
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Monthly Subscription Amount (₹) *
                    </label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-black text-cyan-600 dark:text-cyan-400">
                        ₹
                      </span>
                      <input
                        type="number"
                        required
                        min="0"
                        step="1"
                        value={monthlyAmountRupees}
                        onChange={(e) => setMonthlyAmountRupees(e.target.value)}
                        placeholder="e.g. 350.00"
                        className="w-full pl-9 pr-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 transition"
                      />
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-xs font-semibold text-cyan-600 dark:text-cyan-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        Monthly recurring rate: ₹{monthlyAmountRupees ? parseFloat(monthlyAmountRupees || '0').toFixed(2) : '0.00'} / mo
                      </span>
                    </div>
                  </div>

                  {/* Initial Upfront Payment (Only shown during new client onboarding) */}
                  {!isEditMode ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Initial Upfront Payment (₹) (Optional)
                      </label>
                      <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                          ₹
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={initialPaymentRupees}
                          onChange={(e) => setInitialPaymentRupees(e.target.value)}
                          placeholder="0.00"
                          className="w-full pl-9 pr-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 transition"
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Optional cash/UPI received during installation. Auto-credited to client wallet.
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 flex flex-col justify-center">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        <ShieldCheck className="w-4 h-4 text-emerald-500" />
                        <span>Ledger Balance Status</span>
                      </div>
                      <div className="flex items-center gap-4 text-xs font-mono">
                        <div>
                          <span className="text-slate-500">Pending Dues: </span>
                          <span className="font-bold text-rose-500">
                            {formatMinor(existingClient?.outstandingBalanceMinor ?? 0)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">Wallet Credit: </span>
                          <span className="font-bold text-cyan-500">
                            {formatMinor(existingClient?.walletBalanceMinor ?? 0)}
                          </span>
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1.5">
                        Payments & billing adjustments are tracked via the 360° Profile & Ledger module.
                      </p>
                    </div>
                  )}

                  {/* Optional Package / Plan Description */}
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Plan / Package Description (Optional)
                    </label>
                    <input
                      type="text"
                      value={planName}
                      onChange={(e) => setPlanName(e.target.value)}
                      placeholder="e.g. Standard Asianet Cable 150 Channels, 100 Mbps Fiber Unlimited..."
                      className="w-full px-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 transition"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Form Action Controls */}
            <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-4">
              <Link
                href="/clients"
                className="w-full sm:w-auto px-6 py-3 rounded-2xl glass-pill text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-center transition cursor-pointer"
              >
                Cancel
              </Link>

              <button
                type="submit"
                disabled={isSubmitting || isCatalogLoading || isLoadingExisting}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-2xl text-white text-xs font-bold shadow-xl transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  isEditMode
                    ? 'bg-gradient-to-r from-indigo-500 via-indigo-600 to-cyan-600 hover:from-indigo-400 hover:to-cyan-500 shadow-indigo-500/25'
                    : 'bg-gradient-to-r from-cyan-500 via-indigo-600 to-indigo-700 hover:from-cyan-400 hover:to-indigo-600 shadow-cyan-500/25'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-white" />
                    <span>{isEditMode ? 'Saving Changes...' : 'Onboarding Client...'}</span>
                  </>
                ) : isEditMode ? (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Save Client Changes</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Confirm & Onboard Client</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}

export default function NewClientPage(props: NewClientPageProps) {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="max-w-5xl mx-auto p-12 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
            <p className="text-xs text-slate-500 dark:text-slate-400">Loading form...</p>
          </div>
        </AppShell>
      }
    >
      <ClientFormContent {...props} />
    </Suspense>
  );
}
