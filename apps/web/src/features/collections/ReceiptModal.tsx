'use client';

import React, { useState } from 'react';
import { useBrand } from '@/lib/brand-context';
import { tokenManager } from '@/lib/api-client';
import {
  X,
  Printer,
  Download,
  Copy,
  Check,
  ShieldCheck,
  Receipt,
  Tv,
  Loader2,
  Calendar,
  CreditCard,
  AlertTriangle,
} from 'lucide-react';
import { formatMinor } from '@/components/Money';
import { toast } from 'sonner';

export interface ReceiptPaymentData {
  _id: string;
  receiptNo: string;
  amountReceivedMinor?: number;
  amountMinor?: number;
  method?: string;
  paymentMethod?: string;
  referenceNo?: string;
  source?: string;
  collectedAt?: string | Date;
  createdAt?: string | Date;
  agentId?: { _id?: string; name?: string; role?: string } | string;
  receivedBy?: { _id?: string; name?: string; role?: string } | string;
  targetMonth?: { year: number; month: number };
  allocations?: Array<{
    monthlyDueId?: string;
    year: number;
    month: number;
    amountMinor: number;
    billedAmountMinor?: number;
    paidAmountMinor?: number;
    waivedAmountMinor?: number;
  }>;
  walletCreditedMinor?: number;
  walletUsedMinor?: number;
  remarks?: string;
  status?: string;
}

export interface ReceiptClientData {
  _id?: string;
  name: string;
  clientCode: string;
  phone: string;
  address: string;
  macId?: string;
  monthlyAmountMinor?: number;
  packageName?: string;
  outstandingBalanceMinor?: number;
  walletBalanceMinor?: number;
}

interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  payment: ReceiptPaymentData | null;
  client: ReceiptClientData | null;
}

const MONTH_NAMES = [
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

function getMethodDisplay(method: string): string {
  switch (method) {
    case 'CASH':
      return 'Cash Payment';
    case 'UPI':
      return 'UPI / Digital Transfer';
    case 'BANK':
      return 'Bank / NEFT Transfer';
    case 'CARD':
      return 'POS / Card Swipe';
    default:
      return method || 'Cash Payment';
  }
}

export async function downloadPaymentInvoicePdf(paymentId: string, receiptNo?: string): Promise<void> {
  const rawBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
  const baseWithoutV1 = rawBase.endsWith('/api/v1') ? rawBase.slice(0, -7) : rawBase;
  const url = `${baseWithoutV1}/api/v1/payments/${paymentId}/receipt-pdf`;
  const token = tokenManager.getAccessToken();

  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const toastId = toast.loading('Generating Digital Cable Vision PDF invoice...');
  try {
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers,
    });
    if (!res.ok) {
      throw new Error(`Failed to download invoice PDF (${res.status})`);
    }
    const blob = await res.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `${receiptNo || `invoice-${paymentId}`}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 15000);
    toast.success('Invoice PDF downloaded!', { id: toastId });
  } catch (err: unknown) {
    toast.error(err instanceof Error ? err.message : 'Could not download invoice PDF', {
      id: toastId,
    });
  }
}

export function ReceiptModal({ isOpen, onClose, payment, client }: ReceiptModalProps) {
  const [copied, setCopied] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const { businessName, logo: brandLogo } = useBrand();

  if (!isOpen || !payment || !client) return null;

  const brandTitle =
    !businessName?.trim() || businessName.trim() === 'CableDesk CRM'
      ? 'Digital Cable Vision'
      : businessName.trim();

  const totalPaidMinor = payment.amountReceivedMinor ?? payment.amountMinor ?? 0;
  const paymentDate = new Date(payment.collectedAt || payment.createdAt || Date.now());
  const paymentMethod = payment.paymentMethod || payment.method || 'CASH';
  const collectorName =
    typeof payment.agentId === 'object' && payment.agentId !== null
      ? payment.agentId.name
      : typeof payment.receivedBy === 'object' && payment.receivedBy !== null
      ? payment.receivedBy.name
      : 'Authorized Field Staff';

  const packageAmountMinor = client.monthlyAmountMinor ?? 0;
  const remainingDueMinor = Math.max(0, client.outstandingBalanceMinor ?? 0);

  const latestAlloc =
    payment.allocations && payment.allocations.length > 0
      ? payment.allocations[payment.allocations.length - 1]
      : undefined;
  const baseYear =
    latestAlloc?.year || payment.targetMonth?.year || paymentDate.getFullYear();
  const baseMonth =
    latestAlloc?.month || payment.targetMonth?.month || paymentDate.getMonth() + 1;
  const nextYear = baseMonth === 12 ? baseYear + 1 : baseYear;
  const nextMonth = baseMonth === 12 ? 1 : baseMonth + 1;

  const paidCycleLabel = `${MONTH_NAMES[baseMonth - 1]} ${baseYear}`;
  const nextMonthLabel = `${MONTH_NAMES[nextMonth - 1]} ${nextYear}`;
  const nextMonthTotalPayableMinor =
    remainingDueMinor > 0 ? packageAmountMinor + remainingDueMinor : packageAmountMinor;

  const isVoided = payment.status === 'VOIDED';

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    try {
      await downloadPaymentInvoicePdf(payment._id, payment.receiptNo);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleCopyText = async () => {
    const summaryLines = [
      `*${brandTitle} — Official Payment Invoice*`,
      `Invoice / Receipt No: ${payment.receiptNo}`,
      `Date & Time Paid: ${paymentDate.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })} ${paymentDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`,
      `Client: ${client.name} (${client.clientCode})`,
      `Phone: ${client.phone}`,
      `Address: ${client.address}`,
      client.packageName ? `Package: ${client.packageName}` : undefined,
      `Monthly Package Amount: ${formatMinor(packageAmountMinor)}`,
      `Paid For Cycle: ${paidCycleLabel}`,
      `Amount Paid: ${formatMinor(totalPaidMinor)}`,
      `Payment Method: ${getMethodDisplay(paymentMethod)}${
        payment.referenceNo ? ` (Ref/UTR: ${payment.referenceNo})` : ''
      }`,
      `Collected By: ${collectorName}`,
      `Pending / Overdue Due: ${
        remainingDueMinor > 0 ? formatMinor(remainingDueMinor) : '₹0.00 (Settled)'
      }`,
      `Next Month (${nextMonthLabel}) Payable: ${formatMinor(nextMonthTotalPayableMinor)}${
        remainingDueMinor > 0
          ? ` (Due ${formatMinor(remainingDueMinor)} + Package ${formatMinor(packageAmountMinor)})`
          : ' (Monthly Package)'
      }`,
      `Thank you for choosing ${brandTitle}!`,
    ].filter((l): l is string => Boolean(l));

    try {
      await navigator.clipboard.writeText(summaryLines.join('\n'));
      setCopied(true);
      toast.success('Invoice summary copied to clipboard!');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Failed to copy');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-2xl p-5 sm:p-7 relative print:p-0 print:border-none print:shadow-none print:bg-white print:text-black">
        {/* Top Control Bar (Hidden during print) */}
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200/80 dark:border-white/10 print:hidden">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </span>
            <span className="text-xs font-black tracking-tight text-slate-900 dark:text-white uppercase">
              Official Payment Invoice
            </span>
          </div>
          <button
            type="button"
            aria-label="Close invoice"
            onClick={onClose}
            className="w-8 h-8 rounded-full glass-pill flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ─── PRINTABLE EXECUTIVE INVOICE TEMPLATE ─── */}
        <div id="printable-receipt" className="space-y-4">
          {/* Brand Header Banner */}
          <div className="rounded-2xl bg-[#0B192C] text-white p-4 sm:p-5 border-b-4 border-cyan-400 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-white/10 border border-cyan-400/40 flex items-center justify-center text-cyan-300 font-black overflow-hidden shrink-0">
                {brandLogo ? (
                  <img
                    src={brandLogo}
                    alt={brandTitle}
                    className="w-full h-full object-contain p-1 rounded-lg bg-white"
                  />
                ) : (
                  <Tv className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-black tracking-tight text-white truncate">
                  {brandTitle}
                </h1>
                <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                  Digital Cable TV &amp; High-Speed Broadband Services
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 mt-0.5">
                  Official Payment Invoice
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  isVoided
                    ? 'bg-rose-500/20 border border-rose-400/40 text-rose-300'
                    : 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
                }`}
              >
                <ShieldCheck className="w-3 h-3 stroke-[2.5]" />
                <span>{isVoided ? 'Voided' : 'Paid & Verified'}</span>
              </span>
              <p className="font-mono text-xs font-bold text-white mt-1.5">
                {payment.receiptNo}
              </p>
            </div>
          </div>

          {/* 2-Column Info Cards: Billed To & How Paid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {/* Client Details */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 space-y-1">
              <span className="text-[10px] font-black text-cyan-600 dark:text-cyan-400 uppercase tracking-wider block">
                Billed To (Client Details)
              </span>
              <p className="font-black text-sm text-slate-900 dark:text-white print:text-black">
                {client.name}
              </p>
              <p className="font-mono text-[11px] font-bold text-cyan-600 dark:text-cyan-400">
                Client ID: {client.clientCode}
              </p>
              <p className="text-[11px] text-slate-700 dark:text-slate-300">
                Phone: <span className="font-mono">{client.phone}</span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Address: {client.address}
              </p>
              {client.macId && (
                <p className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400">
                  MAC / Box ID: {client.macId}
                </p>
              )}
              <div className="pt-1.5 mt-1 border-t border-slate-200/70 dark:border-white/10">
                <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                  Package: {client.packageName || 'Monthly Subscription'}
                </p>
                <p className="text-[11px] font-black text-cyan-600 dark:text-cyan-400 font-mono">
                  Package Amount: {formatMinor(packageAmountMinor)} / month
                </p>
              </div>
            </div>

            {/* Payment Details */}
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 space-y-1.5">
              <span className="text-[10px] font-black text-cyan-600 dark:text-cyan-400 uppercase tracking-wider block">
                Payment Details (How Paid)
              </span>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="text-slate-500">Date Paid:</span>
                <span className="font-semibold text-slate-900 dark:text-white text-right">
                  {paymentDate.toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                  {' • '}
                  {paymentDate.toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="text-slate-500">Billing Cycle:</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">
                  {paidCycleLabel}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="text-slate-500">Payment Mode:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400 text-right inline-flex items-center gap-1">
                  <CreditCard className="w-3 h-3" />
                  <span>{getMethodDisplay(paymentMethod)}</span>
                </span>
              </div>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="text-slate-500">Ref / UTR / Channel:</span>
                <span className="font-mono text-slate-700 dark:text-slate-300 text-right">
                  {payment.referenceNo || 'Direct'} • {payment.source || 'WEB'}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="text-slate-500">Collected By:</span>
                <span className="font-bold text-slate-900 dark:text-white text-right">
                  {collectorName}
                </span>
              </div>
            </div>
          </div>

          {/* Itemized Cycle & Payment Table */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden">
            <div className="bg-slate-100 dark:bg-white/[0.05] px-3.5 py-2.5 grid grid-cols-12 text-[10px] font-black uppercase text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-white/10">
              <span className="col-span-5">Month / Description</span>
              <span className="col-span-2 text-right">Package</span>
              <span className="col-span-3 text-right">Paid Now</span>
              <span className="col-span-2 text-right">Status</span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
              {payment.allocations && payment.allocations.length > 0 ? (
                payment.allocations.map((alloc, idx) => {
                  const rowBilled = alloc.billedAmountMinor ?? packageAmountMinor;
                  const rowRem =
                    alloc.billedAmountMinor !== undefined
                      ? Math.max(
                          0,
                          alloc.billedAmountMinor -
                            (alloc.paidAmountMinor ?? alloc.amountMinor) -
                            (alloc.waivedAmountMinor ?? 0)
                        )
                      : remainingDueMinor;
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-12 items-center px-3.5 py-2.5 text-slate-700 dark:text-slate-300"
                    >
                      <span className="col-span-5 font-semibold truncate pr-2">
                        {MONTH_NAMES[(alloc.month || baseMonth) - 1]} {alloc.year || baseYear}
                      </span>
                      <span className="col-span-2 text-right font-mono text-slate-500">
                        {formatMinor(rowBilled)}
                      </span>
                      <span className="col-span-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatMinor(alloc.amountMinor)}
                      </span>
                      <span
                        className={`col-span-2 text-right font-bold text-[10px] ${
                          rowRem > 0 ? 'text-rose-500' : 'text-emerald-500'
                        }`}
                      >
                        {rowRem > 0 ? `Due ${formatMinor(rowRem)}` : 'SETTLED'}
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="grid grid-cols-12 items-center px-3.5 py-2.5 text-slate-700 dark:text-slate-300">
                  <span className="col-span-5 font-semibold truncate pr-2">
                    Subscription — {paidCycleLabel}
                  </span>
                  <span className="col-span-2 text-right font-mono text-slate-500">
                    {formatMinor(packageAmountMinor)}
                  </span>
                  <span className="col-span-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {formatMinor(totalPaidMinor)}
                  </span>
                  <span
                    className={`col-span-2 text-right font-bold text-[10px] ${
                      remainingDueMinor > 0 ? 'text-rose-500' : 'text-emerald-500'
                    }`}
                  >
                    {remainingDueMinor > 0 ? `Due ${formatMinor(remainingDueMinor)}` : 'SETTLED'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 2-Card Summary: Amount Paid & Overdue vs Next Month Projected Payable */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {/* Total Paid & Current Overdue Due */}
            <div className="p-3.5 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/30 space-y-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300 block">
                Payment &amp; Overdue Status
              </span>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  Total Paid ({paidCycleLabel}):
                </span>
                <span className="text-base font-black text-emerald-600 dark:text-emerald-400 font-mono print:text-black">
                  {formatMinor(totalPaidMinor)}
                </span>
              </div>
              <div className="pt-2 border-t border-emerald-500/20 flex items-center justify-between">
                <span className="font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1">
                  {remainingDueMinor > 0 && <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />}
                  <span>Pending / Overdue Due:</span>
                </span>
                <span
                  className={`font-mono font-black ${
                    remainingDueMinor > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {remainingDueMinor > 0 ? formatMinor(remainingDueMinor) : '₹0.00 (Settled)'}
                </span>
              </div>
            </div>

            {/* Next Month Payment Amount Card */}
            <div
              className={`p-3.5 rounded-2xl border space-y-1.5 ${
                remainingDueMinor > 0
                  ? 'bg-rose-500/[0.08] border-rose-500/30'
                  : 'bg-indigo-500/[0.08] border-indigo-500/30'
              }`}
            >
              <span
                className={`text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${
                  remainingDueMinor > 0
                    ? 'text-rose-600 dark:text-rose-300'
                    : 'text-indigo-600 dark:text-indigo-300'
                }`}
              >
                <Calendar className="w-3 h-3" />
                <span>Next Month Bill ({nextMonthLabel})</span>
              </span>

              <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300">
                <span>Next Month Package:</span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {formatMinor(packageAmountMinor)}
                </span>
              </div>

              <div className="flex justify-between text-[11px]">
                <span className="text-slate-600 dark:text-slate-300">Pending Due Carried:</span>
                <span
                  className={`font-mono font-bold ${
                    remainingDueMinor > 0 ? 'text-rose-500' : 'text-emerald-500'
                  }`}
                >
                  {remainingDueMinor > 0 ? `+ ${formatMinor(remainingDueMinor)}` : '₹0.00'}
                </span>
              </div>

              <div className="pt-1.5 border-t border-slate-300/60 dark:border-white/10 flex items-center justify-between">
                <span className="font-black text-slate-900 dark:text-white text-[11px]">
                  {remainingDueMinor > 0 ? 'Total To Pay (Due + Pkg):' : 'Estimated Next Bill:'}
                </span>
                <span
                  className={`text-sm font-black font-mono ${
                    remainingDueMinor > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-indigo-600 dark:text-indigo-300'
                  }`}
                >
                  {formatMinor(nextMonthTotalPayableMinor)}
                </span>
              </div>
            </div>
          </div>

          {/* Remarks (if any) */}
          {payment.remarks && (
            <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/60 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="font-bold text-slate-700 dark:text-slate-200">Payment Note:</span>{' '}
              {payment.remarks}
            </div>
          )}

          {/* Computer Generated Notice & Sign-off */}
          <div className="pt-3 border-t border-slate-200 dark:border-white/10 text-center space-y-1">
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
              Thank you for choosing {brandTitle} • Computer-generated official invoice
            </p>
            <p className="text-[9px] text-slate-400/80 font-mono">
              Transaction ID: {payment._id} • No physical signature required.
            </p>
          </div>
        </div>

        {/* Action Controls (Hidden during print) */}
        <div className="flex flex-col sm:flex-row items-center gap-2 pt-5 mt-5 border-t border-slate-200 dark:border-white/10 print:hidden">
          <button
            type="button"
            onClick={handlePrint}
            className="w-full sm:flex-1 h-10 rounded-full glass-pill text-slate-800 dark:text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:border-cyan-400/40 transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-cyan-500" />
            <span>Print Invoice</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={isDownloadingPdf}
            className="w-full sm:flex-1 h-10 rounded-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-md shadow-cyan-500/20 disabled:opacity-60 transition cursor-pointer"
          >
            {isDownloadingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5 stroke-[2.5]" />
            )}
            <span>Download PDF</span>
          </button>

          <button
            type="button"
            onClick={handleCopyText}
            className="w-full sm:w-auto px-4 h-10 rounded-full glass-pill text-slate-600 dark:text-slate-300 text-xs font-semibold flex items-center justify-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-500 stroke-[2.5]" />
                <span className="text-emerald-500 font-bold">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                <span>Copy Summary</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
