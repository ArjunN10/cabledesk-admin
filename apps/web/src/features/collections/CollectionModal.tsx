'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  toMinor,
  calculateAllocation,
  PaymentMethod,
  PaymentSource,
  UserRole,
  generateWhatsAppReceiptUrl,
  type AllocationPreview,
  type ClientStatus,
  type ServiceType,
} from '@cabledesk/shared';
import { useAuth } from '@/lib/auth-context';
import { useBrand } from '@/lib/brand-context';
import { formatMinor } from '@/components/Money';
import { apiClient } from '../../lib/api-client';
import { enqueueOfflinePayment } from '../../lib/offline-queue';
import {
  X,
  CreditCard,
  QrCode,
  Banknote,
  CheckCircle,
  Share2,
  Download,
  WifiOff,
  Loader2,
  Sparkles,
  Wallet,
  Tv,
  Clock,
  AlertTriangle,
  Check,
  CheckCircle2,
  Receipt,
  Unlock,
  Printer,
  Send,
} from 'lucide-react';
import {
  ReceiptModal,
  downloadPaymentInvoicePdf,
  type ReceiptPaymentData,
} from './ReceiptModal';
import { toast } from 'sonner';

export interface CollectionClient {
  _id: string;
  clientCode: string;
  name: string;
  phone: string;
  whatsapp?: string;
  address: string;
  macId?: string;
  additionalProviderIds?: (string | { _id: string; name: string })[];
  subscriptions?: Array<{
    serviceType: ServiceType;
    providerId?: string | { _id?: string; name?: string };
    planId?: string | { _id?: string; name?: string; amountMinor?: number };
    planName?: string;
    macId?: string;
    boxNumber?: string;
  }>;
  status?: ClientStatus;
  suspension?: {
    type: string;
    reason: string;
    from: string;
    until?: string;
    preActivationNotifiedAt?: string;
  };
  collectionType?: 'ONLINE' | 'AGENT';
  assignedAgentId?: string | { _id: string; name: string; email?: string; phone?: string; role?: string };
  hasCycleCollected?: boolean;
  monthlyAmountMinor: number;
  outstandingBalanceMinor: number;
  walletBalanceMinor: number;
  periodCollectedMinor?: number;
  periodPaymentsCount?: number;
  lastCollectedAt?: string;
  createdAt?: string;
  notes?: string;
  collectionEditUnlock?: {
    isUnlocked: boolean;
    targetMonth?: { year: number; month: number };
    paymentId?: string;
    unlockedBy?: string | { _id: string; name: string };
    unlockedAt?: string;
    reason?: string;
    requestedBy?: string;
    requestedAt?: string;
    requestNote?: string;
  };
  remarks?: Array<{
    _id: string;
    text: string;
    createdBy?: { _id: string; name: string; role?: string } | string;
    createdAt: string;
  }>;
}

interface CollectionModalProps {
  client: CollectionClient | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function CollectionModal({ client, isOpen, onClose, onSuccess }: CollectionModalProps) {
  const [amountRupees, setAmountRupees] = useState<string>('');
  const [method, setMethod] = useState<PaymentMethod>(PaymentMethod.CASH);
  const [referenceNo, setReferenceNo] = useState('');
  const [remarks, setRemarks] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Success state
  const [completedPayment, setCompletedPayment] = useState<{
    receiptNo: string;
    id: string;
    whatsAppUrl?: string;
    isOffline?: boolean;
    amountMinor: number;
    remainingOutstandingMinor?: number;
    allocations?: ReceiptPaymentData['allocations'];
  } | null>(null);

  // Generate unique idempotency key per modal session
  const idempotencyKey = useMemo(() => {
    return typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `idemp-${Date.now()}`;
  }, [client?._id, isOpen]);

  const { user } = useAuth();
  const { businessName } = useBrand();
  const isSuperAdmin = user?.role === UserRole.SUPER_ADMIN;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const monthlyPlanMinor = client?.monthlyAmountMinor ?? 0;
  const totalOutstandingMinor = client?.outstandingBalanceMinor ?? 0;
  const walletCreditMinor = client?.walletBalanceMinor ?? 0;

  // Previous month overdue / arrears (if total outstanding > current monthly plan)
  const previousArrearsMinor = Math.max(0, totalOutstandingMinor - monthlyPlanMinor);
  const thisMonthPlanDueMinor = monthlyPlanMinor;
  const grossPayableMinor =
    totalOutstandingMinor > 0 ? totalOutstandingMinor : monthlyPlanMinor;
  const walletOffsetMinor = Math.min(walletCreditMinor, grossPayableMinor);
  const netPayableMinor = Math.max(0, grossPayableMinor - walletCreditMinor);

  const isCollectionAgent = user?.role === UserRole.COLLECTION_AGENT;
  const isEditApproved = Boolean(client?.collectionEditUnlock?.isUnlocked);
  const isCycleAlreadyCollected = Boolean(client?.hasCycleCollected) || totalOutstandingMinor === 0;
  const isAlreadySettled = isCollectionAgent && isCycleAlreadyCollected && !isEditApproved;

  // 1-Hour Cooldown Calculation for Edit Requests
  const ONE_HOUR_MS = 60 * 60 * 1000;
  const lastRequestedTime = client?.collectionEditUnlock?.requestedAt
    ? new Date(client.collectionEditUnlock.requestedAt).getTime()
    : 0;
  const elapsedSinceRequestMs = lastRequestedTime > 0 ? Date.now() - lastRequestedTime : Infinity;
  const isCooldownActive = elapsedSinceRequestMs < ONE_HOUR_MS;
  const cooldownMinutesRemaining = isCooldownActive
    ? Math.max(1, Math.ceil((ONE_HOUR_MS - elapsedSinceRequestMs) / (60 * 1000)))
    : 0;

  // Receipt modal state
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);

  // Edit request state
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestReason, setRequestReason] = useState('');
  const [isRequesting, setIsRequesting] = useState(false);
  const [isApproving, setIsApproving] = useState(false);

  const amountMinor = useMemo(() => {
    const val = parseFloat(amountRupees);
    return isNaN(val) || val <= 0 ? 0 : toMinor(val);
  }, [amountRupees]);

  // Live client-side allocation calculation
  const livePreview: AllocationPreview | null = useMemo(() => {
    if (!client || amountMinor <= 0) return null;
    const dues = [
      {
        id: 'current-due',
        year: currentYear,
        month: currentMonth,
        billedMinor: client.monthlyAmountMinor,
        paidMinor: 0,
        waivedMinor: 0,
      },
    ];

    try {
      return calculateAllocation(
        dues,
        amountMinor,
        currentYear,
        currentMonth,
        client.walletBalanceMinor ?? 0
      );
    } catch {
      return null;
    }
  }, [amountMinor, client, currentYear, currentMonth]);

  useEffect(() => {
    if (isOpen && client) {
      const walletCredit = client.walletBalanceMinor ?? 0;
      const baseBill =
        (client.outstandingBalanceMinor ?? 0) > 0
          ? (client.outstandingBalanceMinor ?? 0)
          : (client.monthlyAmountMinor ?? 0);
      const net = Math.max(0, baseBill - walletCredit);
      const suggested = net > 0 ? net : (client.monthlyAmountMinor ?? 0);
      setAmountRupees((suggested / 100).toString());
      setMethod(PaymentMethod.CASH);
      setRemarks('');
      setReferenceNo('');
      setError(null);
      setCompletedPayment(null);
    }
  }, [isOpen, client?._id]);

  if (!isOpen || !client) return null;

  const handleQuickAmount = (valMinor: number) => {
    setAmountRupees((valMinor / 100).toString());
  };

  const handleRequestEdit = async () => {
    if (!client || !requestReason.trim()) return;
    setIsRequesting(true);
    try {
      await apiClient(`/api/v1/clients/${client._id}/request-collection-edit`, {
        method: 'POST',
        body: JSON.stringify({
          reason: requestReason.trim(),
        }),
      });
      toast.success('Collection correction request submitted to Super Admin!');
      setShowRequestForm(false);
      setRequestReason('');
      onSuccess?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to submit request');
    } finally {
      setIsRequesting(false);
    }
  };

  const handleApproveEdit = async () => {
    if (!client) return;
    setIsApproving(true);
    try {
      await apiClient(`/api/v1/clients/${client._id}/approve-collection-edit`, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Approved by Super Admin',
        }),
      });
      toast.success('Collection edit approved for field agent!');
      onSuccess?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to approve edit');
    } finally {
      setIsApproving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amountMinor <= 0) {
      setError('Please enter a valid payment amount');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

    // Handle Super Admin Approved Correction flow
    if (isEditApproved) {
      try {
        const res = await apiClient<{
          payment: { _id: string; receiptNo: string; amountReceivedMinor?: number; amountMinor?: number };
          client: CollectionClient;
          whatsAppUrl?: string;
        }>(`/api/v1/clients/${client._id}/correct-collection`, {
          method: 'POST',
          body: JSON.stringify({
            paymentId: client.collectionEditUnlock?.paymentId,
            amountMinor,
            method,
            referenceNo: referenceNo.trim() || undefined,
            remarks: remarks.trim() ? `[Correction]: ${remarks.trim()}` : '[Correction]',
          }),
        });

        const paymentData = res.data.payment;
        setCompletedPayment({
          receiptNo: paymentData.receiptNo,
          id: paymentData._id,
          whatsAppUrl: isSuperAdmin ? res.data.whatsAppUrl : undefined,
          isOffline: false,
          amountMinor,
        });

        toast.success('Collection corrected and ledger updated successfully!');
        onSuccess?.();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Correction submission failed');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!isOnline) {
      // Queue offline payment in IndexedDB
      try {
        const offlinePayment = await enqueueOfflinePayment({
          clientId: client._id,
          clientName: client.name,
          clientCode: client.clientCode,
          amountMinor,
          method,
          targetMonth: { year: currentYear, month: currentMonth },
          referenceNo: referenceNo.trim() || undefined,
          remarks: remarks.trim() || undefined,
          idempotencyKey,
        });

        setCompletedPayment({
          receiptNo: `OFFLINE-${offlinePayment.idempotencyKey.slice(0, 8).toUpperCase()}`,
          id: offlinePayment.idempotencyKey,
          isOffline: true,
          amountMinor,
        });
        onSuccess?.();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Offline storage failed');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    try {
      const res = await apiClient<{
        payment: {
          _id: string;
          receiptNo: string;
          allocations?: Array<{
            monthlyDueId?: string;
            year: number;
            month: number;
            amountMinor: number;
          }>;
        };
        remainingOutstandingMinor?: number;
        whatsAppUrl?: string;
      }>('/api/v1/payments', {
        method: 'POST',
        body: JSON.stringify({
          clientId: client._id,
          amountMinor,
          method,
          targetMonth: { year: currentYear, month: currentMonth },
          referenceNo: referenceNo.trim() || undefined,
          remarks: remarks.trim() || undefined,
          idempotencyKey,
          source: PaymentSource.MOBILE,
        }),
      });

      const remainingAfter =
        typeof res.data.remainingOutstandingMinor === 'number'
          ? res.data.remainingOutstandingMinor
          : Math.max(0, totalOutstandingMinor - amountMinor);
      const nextM = currentMonth === 12 ? 1 : currentMonth + 1;
      const nextY = currentMonth === 12 ? currentYear + 1 : currentYear;
      const nextMonthName = new Date(nextY, nextM - 1, 1).toLocaleString('en-IN', {
        month: 'short',
        year: 'numeric',
      });
      const nextMonthTotal =
        remainingAfter > 0 ? monthlyPlanMinor + remainingAfter : monthlyPlanMinor;

      const waUrl = isSuperAdmin
        ? res.data.whatsAppUrl ||
          generateWhatsAppReceiptUrl({
            businessName: businessName || 'Digital Cable Vision',
            receiptNo: res.data.payment.receiptNo,
            date: new Date(),
            clientName: client.name,
            clientCode: client.clientCode,
            phone: client.whatsapp || client.phone,
            address: client.address,
            amountMinor,
            packageAmountMinor: monthlyPlanMinor,
            paymentMethod: method,
            referenceNo: referenceNo.trim() || undefined,
            periodText: `${now.toLocaleString('default', { month: 'long' })} ${currentYear}`,
            outstandingBalanceMinor: remainingAfter,
            nextMonthLabel: nextMonthName,
            nextMonthPayableMinor: nextMonthTotal,
            collectorName: isSuperAdmin ? 'Admin' : user?.name,
          })
        : undefined;

      setCompletedPayment({
        receiptNo: res.data.payment.receiptNo,
        id: res.data.payment._id,
        whatsAppUrl: waUrl,
        isOffline: false,
        amountMinor,
        remainingOutstandingMinor: remainingAfter,
        allocations: res.data.payment.allocations,
      });

      if (remarks.trim() && isOnline) {
        try {
          await apiClient(`/api/v1/clients/${client._id}/remarks`, {
            method: 'POST',
            body: JSON.stringify({ text: `[Collection Note]: ${remarks.trim()}` }),
          });
        } catch {
          // Non-fatal, payment already posted
        }
      }

      onSuccess?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Payment collection failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl glass-panel bg-white/95 dark:bg-slate-950/90 border border-slate-200 dark:border-white/15 p-6 max-h-[92vh] overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200/80 dark:border-white/10">
          <div>
            <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
              {client.clientCode}
            </span>
            <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-[#F8FAFC] mt-1.5">
              {client.name}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="w-9 h-9 rounded-full glass-pill flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Completed View */}
        {completedPayment ? (
          <div className="py-6 flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center mb-3">
              <CheckCircle className="w-8 h-8" />
            </div>

            <h3 className="text-xl font-black text-slate-900 dark:text-[#F8FAFC]">
              Payment Collected!
            </h3>
            <p className="text-base font-black text-emerald-600 dark:text-emerald-400 mt-1">
              {formatMinor(completedPayment.amountMinor)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
              Receipt: {completedPayment.receiptNo}
            </p>

            {completedPayment.isOffline && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/25 text-xs mt-3">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Saved offline. Will auto-sync when back online.</span>
              </div>
            )}

            <div className="w-full flex flex-col gap-2.5 mt-6">
              {/* Professional Downloadable & Printable Receipt */}
              <button
                type="button"
                onClick={() => setIsReceiptModalOpen(true)}
                className="w-full h-11 px-4 rounded-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/25 transition-all cursor-pointer"
              >
                <Receipt className="w-4 h-4 stroke-[2.5]" />
                <span>View & Print Official Receipt</span>
              </button>

              {isSuperAdmin && completedPayment.whatsAppUrl && (
                <a
                  href={completedPayment.whatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-11 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition-all"
                >
                  <Share2 className="w-4 h-4 stroke-[2.5]" />
                  <span>Share Receipt on WhatsApp</span>
                </a>
              )}

              {!completedPayment.isOffline && (
                <button
                  type="button"
                  onClick={() =>
                    void downloadPaymentInvoicePdf(completedPayment.id, completedPayment.receiptNo)
                  }
                  className="w-full h-11 px-4 rounded-full glass-pill text-slate-900 dark:text-white text-xs font-bold flex items-center justify-center gap-2 hover:border-cyan-400/40 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
                  <span>Download PDF Invoice</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full h-10 rounded-full text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white font-semibold text-xs transition-colors mt-1 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        ) : isAlreadySettled ? (
          /* Collection Agent 1-Time Collection Lock: Cycle already paid & settled */
          <div className="py-6 flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center mb-3">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-black text-slate-900 dark:text-white">
              Cycle Already Collected & Settled
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mt-1.5 leading-relaxed">
              Field agents can only record collection once per billing cycle. This client has ₹0.00 pending dues for this cycle.
            </p>

            <div className="mt-4 p-4 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 w-full text-xs space-y-2">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Monthly Plan Rate:</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {formatMinor(monthlyPlanMinor)}
                </span>
              </div>
              {walletCreditMinor > 0 && (
                <div className="flex justify-between text-indigo-600 dark:text-indigo-400">
                  <span className="flex items-center gap-1">
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Advance Wallet Balance:</span>
                  </span>
                  <span className="font-bold">{formatMinor(walletCreditMinor)}</span>
                </div>
              )}
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold pt-1.5 border-t border-slate-200 dark:border-white/10">
                <span>Current Cycle Status:</span>
                <span className="flex items-center gap-1">
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>Fully Settled</span>
                </span>
              </div>
            </div>

            {/* Pending Correction Request Notice */}
            {client.collectionEditUnlock?.requestedAt && !client.collectionEditUnlock?.isUnlocked && (
              isCooldownActive ? (
                <div className="mt-4 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-left text-xs space-y-1.5 w-full">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-400">
                      <Clock className="w-4 h-4" />
                      <span>Edit Request Pending Super Admin Approval</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 font-mono text-[10px] font-bold">
                      {cooldownMinutesRemaining}m cooldown
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Your correction request is under review by Super Admin. Resend cooldown is active ({cooldownMinutesRemaining} minute{cooldownMinutesRemaining > 1 ? 's' : ''} remaining).
                  </p>
                  {client.collectionEditUnlock.requestNote && (
                    <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 pt-1 border-t border-amber-500/15">
                      Reason: &quot;{client.collectionEditUnlock.requestNote}&quot;
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-4 p-3.5 rounded-2xl bg-slate-100 dark:bg-white/[0.04] border border-amber-500/30 text-left text-xs space-y-1 w-full">
                  <div className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-400">
                    <Clock className="w-4 h-4" />
                    <span>Previous Edit Request Awaiting Review (&gt;1h ago)</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Over 1 hour has elapsed since your previous request. You may resubmit an updated correction request to Super Admin below.
                  </p>
                </div>
              )
            )}

            {/* Mistaken Entry Request Form for Collection Agent (Available initially or after 1-hour cooldown) */}
            {isCollectionAgent && !client.collectionEditUnlock?.isUnlocked && !isCooldownActive && (
              <div className="w-full mt-4">
                {!showRequestForm ? (
                  <button
                    type="button"
                    onClick={() => setShowRequestForm(true)}
                    className="w-full h-10 rounded-full bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-600 dark:text-amber-400 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>
                      {lastRequestedTime > 0
                        ? 'Resend Correction Request to Super Admin'
                        : 'Mistaken Entry? Request Edit from Super Admin'}
                    </span>
                  </button>
                ) : (
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-left w-full space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{lastRequestedTime > 0 ? 'Resend Payment Correction' : 'Request Payment Correction'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowRequestForm(false)}
                        className="text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      State what was mistakenly entered so Super Admin can review and unlock editing:
                    </p>
                    <textarea
                      rows={2}
                      placeholder="e.g. Entered ₹200 mistakenly instead of ₹550 in cash"
                      value={requestReason}
                      onChange={(e) => setRequestReason(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                    />
                    <button
                      type="button"
                      disabled={isRequesting || !requestReason.trim()}
                      onClick={handleRequestEdit}
                      className="w-full h-9 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-40 transition cursor-pointer"
                    >
                      {isRequesting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>Submit Request to Super Admin</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Super Admin Direct Approval Button */}
            {isSuperAdmin && (
              <div className="mt-4 p-3.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/25 text-left w-full space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-cyan-600 dark:text-cyan-300 text-xs">
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Super Admin Authorization</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  You can specifically approve and unlock collection editing for this client cycle.
                </p>
                <button
                  type="button"
                  disabled={isApproving}
                  onClick={handleApproveEdit}
                  className="w-full h-9 rounded-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
                >
                  {isApproving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  )}
                  <span>Approve Collection Edit for Agent</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="mt-5 w-full h-11 rounded-full glass-pill text-slate-800 dark:text-white font-bold text-xs hover:border-cyan-400/40 transition cursor-pointer"
            >
              Close
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              void handleSubmit(e);
            }}
            className="mt-4 space-y-4"
          >
            {error && (
              <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-semibold">
                {error}
              </div>
            )}

            {/* Super Admin Approved Correction Banner */}
            {isEditApproved && (
              <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300">
                  <Unlock className="w-4 h-4 text-amber-500" />
                  <span>Collection Edit Approved by Super Admin</span>
                </div>
                <p className="text-[11px] text-amber-700 dark:text-amber-300/90 leading-relaxed">
                  Super Admin has unlocked this billing cycle for collection amount correction. Enter the corrected amount and confirm to update financial dues, ledger, and advance wallet.
                </p>
                {client.collectionEditUnlock?.reason && (
                  <p className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                    Approval note: &quot;{client.collectionEditUnlock.reason}&quot;
                  </p>
                )}
              </div>
            )}

            {/* Financial Due Composition Breakdown */}
            <div className="p-4 rounded-2xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 space-y-2 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-white/10">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200 text-xs">
                  <Receipt className="w-3.5 h-3.5 text-cyan-500" />
                  <span>Billing & Due Breakdown</span>
                </div>
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {now.toLocaleString('default', { month: 'short' })} {currentYear} Cycle
                </span>
              </div>

              {/* 1. Monthly Plan Due */}
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>This Month Plan Due:</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {formatMinor(thisMonthPlanDueMinor)}
                </span>
              </div>

              {/* 2. Previous Month Overdue / Arrears */}
              {previousArrearsMinor > 0 && (
                <div className="flex justify-between text-rose-600 dark:text-rose-400">
                  <span>Previous Month Overdue / Arrears:</span>
                  <span className="font-bold">+ {formatMinor(previousArrearsMinor)}</span>
                </div>
              )}

              {/* 3. Gross Total Due if arrears present */}
              {previousArrearsMinor > 0 && (
                <div className="flex justify-between text-slate-700 dark:text-slate-300 font-semibold pt-1 border-t border-slate-200/60 dark:border-white/5">
                  <span>Gross Total Outstanding:</span>
                  <span>{formatMinor(grossPayableMinor)}</span>
                </div>
              )}

              {/* 4. Wallet Offset if advance wallet credit exists */}
              {walletCreditMinor > 0 && (
                <div className="flex justify-between text-indigo-600 dark:text-indigo-400 font-semibold">
                  <span className="flex items-center gap-1">
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Less: Advance Wallet Balance Credit:</span>
                  </span>
                  <span>- {formatMinor(walletOffsetMinor)}</span>
                </div>
              )}

              {/* 5. Net Total Payable to Collect */}
              <div className="pt-2 border-t border-slate-300 dark:border-white/10 flex justify-between items-center">
                <span className="font-black text-slate-900 dark:text-white text-xs">
                  Total Payable to Collect:
                </span>
                <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                  {formatMinor(netPayableMinor)}
                </span>
              </div>
            </div>

            {/* Quick Chips */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                Quick Select Amount
              </label>
              <div className="grid grid-cols-2 gap-2">
                {netPayableMinor > 0 && netPayableMinor !== monthlyPlanMinor && (
                  <button
                    type="button"
                    onClick={() => handleQuickAmount(netPayableMinor)}
                    className="col-span-2 p-3 text-xs font-bold rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-left transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                          <Sparkles className="w-3 h-3" /> Recommended (Net Payable)
                        </div>
                        <div className="text-slate-900 dark:text-white font-black mt-0.5">
                          Collect Net Payable
                        </div>
                      </div>
                      <div className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                        {formatMinor(netPayableMinor)}
                      </div>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleQuickAmount(monthlyPlanMinor)}
                  className="p-3 text-xs font-bold rounded-2xl glass-card hover:border-cyan-400/40 text-left transition cursor-pointer"
                >
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">Package Amount</div>
                  <div className="text-slate-900 dark:text-white mt-0.5">{formatMinor(monthlyPlanMinor)}</div>
                </button>

                <button
                  type="button"
                  onClick={() => handleQuickAmount(grossPayableMinor)}
                  className="p-3 text-xs font-bold rounded-2xl glass-card hover:border-cyan-400/40 text-left transition cursor-pointer"
                >
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">Total Outstanding</div>
                  <div className="text-rose-500 dark:text-rose-400 mt-0.5">
                    {formatMinor(grossPayableMinor)}
                  </div>
                </button>
              </div>
            </div>

            {/* Custom Amount Input */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                Amount Received (₹)
              </label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-cyan-600 dark:text-cyan-400 font-bold text-lg">
                  ₹
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  placeholder="0.00"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  className="w-full h-12 pl-10 pr-4 rounded-full bg-slate-100/80 dark:bg-white/[0.05] border border-slate-300 dark:border-white/10 text-slate-900 dark:text-white font-black text-xl focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition"
                />
              </div>
            </div>

            {/* Live Allocation Preview & Partial Rollover Warning */}
            {amountMinor > 0 && (
              <div className="p-3.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-600 dark:text-cyan-300">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400" />
                  <span>Live Allocation Preview</span>
                </div>

                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Applied to Dues:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {formatMinor(Math.min(amountMinor, grossPayableMinor))}
                  </span>
                </div>

                {/* Partial Payment: Unpaid amount rolls over */}
                {amountMinor < netPayableMinor && (
                  <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-700 dark:text-amber-300 text-[11px] leading-relaxed flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <div>
                      <span className="font-bold">Partial Payment:</span> Collecting{' '}
                      <span className="font-black">{formatMinor(amountMinor)}</span> of{' '}
                      <span className="font-black">{formatMinor(netPayableMinor)}</span>. Unpaid remaining{' '}
                      <span className="font-black underline">{formatMinor(netPayableMinor - amountMinor)}</span> will
                      automatically roll over as pending due into next month's billing.
                    </div>
                  </div>
                )}

                {/* Excess Payment: Overpayment stored in Advance Wallet */}
                {amountMinor > netPayableMinor && (
                  <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/25 text-cyan-700 dark:text-cyan-300 text-[11px] leading-relaxed flex items-start gap-2">
                    <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-cyan-600 dark:text-cyan-400" />
                    <div>
                      <span className="font-bold">Advance Wallet Credit:</span> Extra amount of{' '}
                      <span className="font-black underline">{formatMinor(amountMinor - netPayableMinor)}</span> will be
                      safely stored in client's Advance Wallet for upcoming cycles.
                    </div>
                  </div>
                )}

                {amountMinor === netPayableMinor && (
                  <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Exact amount. Fully clears current billing dues.</span>
                  </div>
                )}
              </div>
            )}

            {/* Payment Method Selector - ONLY Cash and UPI */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                Payment Mode
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { id: PaymentMethod.CASH, label: 'Cash', icon: Banknote },
                  { id: PaymentMethod.UPI, label: 'UPI', icon: QrCode },
                ].map((item) => {
                  const Icon = item.icon;
                  const isSelected = method === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMethod(item.id)}
                      className={`h-12 flex items-center justify-center gap-2 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                        isSelected
                          ? 'glass-pill-active ring-2 ring-cyan-400/50 shadow-md shadow-cyan-500/20'
                          : 'glass-pill text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Reference No for UPI */}
            {method === PaymentMethod.UPI && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  UPI Reference No / UTR / Transaction ID (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 402918291039"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  className="w-full h-10 px-4 rounded-full bg-slate-100/80 dark:bg-white/[0.05] border border-slate-300 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                />
              </div>
            )}

            {/* Remarks / Note (Optional) */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Remarks / Note (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Paid in cash at client residence"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full h-10 px-4 rounded-full bg-slate-100/80 dark:bg-white/[0.05] border border-slate-300 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
              />
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isSubmitting || amountMinor <= 0}
              className="w-full h-12 rounded-full bg-gradient-to-r from-cyan-400 to-teal-400 hover:from-cyan-300 hover:to-teal-300 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-400/25 disabled:opacity-40 disabled:cursor-not-allowed transition-all mt-6 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                  <span>{isEditApproved ? 'Processing Correction...' : 'Processing Collection...'}</span>
                </>
              ) : (
                <span>
                  {isEditApproved ? 'Confirm Corrected Collection ' : 'Confirm & Collect '}
                  {amountMinor > 0 ? formatMinor(amountMinor) : ''}
                </span>
              )}
            </button>
          </form>
        )}
      </div>

      {/* Professional Printable & Downloadable Digital Invoice Modal */}
      <ReceiptModal
        isOpen={isReceiptModalOpen}
        onClose={() => setIsReceiptModalOpen(false)}
        payment={
          completedPayment
            ? {
                _id: completedPayment.id,
                receiptNo: completedPayment.receiptNo,
                amountMinor: completedPayment.amountMinor,
                amountReceivedMinor: completedPayment.amountMinor,
                method,
                paymentMethod: method,
                referenceNo: referenceNo.trim() || undefined,
                source: completedPayment.isOffline ? 'OFFLINE' : 'MOBILE',
                collectedAt: new Date().toISOString(),
                receivedBy: user ? { _id: user.id, name: user.name, role: user.role } : undefined,
                agentId: user ? { _id: user.id, name: user.name, role: user.role } : undefined,
                targetMonth: { year: currentYear, month: currentMonth },
                allocations: completedPayment.allocations,
                remarks: remarks.trim() || undefined,
              }
            : null
        }
        client={
          client
            ? {
                _id: client._id,
                name: client.name,
                clientCode: client.clientCode,
                phone: client.phone,
                address: client.address,
                macId: client.macId,
                monthlyAmountMinor: client.monthlyAmountMinor,
                packageName:
                  (client.subscriptions || [])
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
                outstandingBalanceMinor:
                  completedPayment?.remainingOutstandingMinor ??
                  Math.max(0, totalOutstandingMinor - amountMinor),
              }
            : null
        }
      />
    </div>
  );
}
