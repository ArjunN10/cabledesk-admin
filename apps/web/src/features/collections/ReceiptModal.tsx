'use client';

import React, { useState } from 'react';
import { useBrand } from '@/lib/brand-context';
import { tokenManager } from '@/lib/api-client';
import { X, Printer, Download, Copy, Check, Receipt, Tv, Loader2 } from 'lucide-react';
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
  const dateFormatted = paymentDate.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeFormatted = paymentDate.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const lineItems =
    payment.allocations && payment.allocations.length > 0
      ? payment.allocations.map((alloc, idx) => {
          const billedMinor = alloc.billedAmountMinor ?? packageAmountMinor;
          const rowDueMinor =
            alloc.billedAmountMinor !== undefined
              ? Math.max(
                  0,
                  alloc.billedAmountMinor -
                    (alloc.paidAmountMinor ?? alloc.amountMinor) -
                    (alloc.waivedAmountMinor ?? 0)
                )
              : remainingDueMinor;
          const mLabel = `${MONTH_NAMES[(alloc.month || baseMonth) - 1]} ${alloc.year || baseYear}`;
          return {
            index: String(idx + 1).padStart(2, '0'),
            title: `Monthly Subscription — ${mLabel}`,
            sub: client.packageName || 'Monthly Cable / Broadband Tariff',
            billedMinor,
            paidMinor: alloc.amountMinor,
            dueMinor: rowDueMinor,
          };
        })
      : [
          {
            index: '01',
            title: `Monthly Subscription — ${paidCycleLabel}`,
            sub: client.packageName || 'Monthly Cable / Broadband Tariff',
            billedMinor: packageAmountMinor,
            paidMinor: totalPaidMinor,
            dueMinor: remainingDueMinor,
          },
        ];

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
      `*${brandTitle} — Official Invoice*`,
      `Invoice No: ${payment.receiptNo}`,
      `Invoice Date: ${dateFormatted} ${timeFormatted}`,
      `Client: ${client.name} (${client.clientCode})`,
      `Phone: ${client.phone}`,
      `Address: ${client.address}`,
      client.packageName ? `Package: ${client.packageName}` : undefined,
      `Monthly Package Amount: ${formatMinor(packageAmountMinor)}`,
      `Paid Cycle: ${paidCycleLabel}`,
      `Amount Paid: ${formatMinor(totalPaidMinor)}`,
      `Payment Method: ${getMethodDisplay(paymentMethod)}${
        payment.referenceNo ? ` (Ref: ${payment.referenceNo})` : ''
      }`,
      `Collected By: ${collectorName} (${payment.source || 'WEB'})`,
      `Overdue / Balance Due: ${
        remainingDueMinor > 0 ? formatMinor(remainingDueMinor) : '₹0.00 (Settled)'
      }`,
      `Next Month (${nextMonthLabel}) Payable: ${formatMinor(nextMonthTotalPayableMinor)}${
        remainingDueMinor > 0
          ? ` (Due ${formatMinor(remainingDueMinor)} + Package ${formatMinor(packageAmountMinor)})`
          : ' (Package Amount)'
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-md">
      <div className="w-full max-w-2xl max-h-[94vh] overflow-y-auto rounded-2xl bg-slate-900/95 border border-white/15 shadow-2xl p-3 sm:p-5 print:p-0 print:bg-white print:border-none print:shadow-none print:max-h-none">
        {/* Top Control Bar (Hidden during print) */}
        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-white/10 print:hidden">
          <div className="flex items-center gap-2 text-white">
            <span className="w-7 h-7 rounded-lg bg-cyan-500/20 text-cyan-300 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-xs font-black tracking-wide uppercase">
                Payment Invoice Preview
              </h2>
              <p className="text-[10px] text-slate-400">
                Print-ready commercial invoice format • {payment.receiptNo}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handlePrint}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-cyan-300" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={isDownloadingPdf}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black transition cursor-pointer disabled:opacity-60"
            >
              {isDownloadingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>PDF</span>
            </button>
            <button
              type="button"
              aria-label="Close invoice"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ─── CRISP WHITE PAPER DOCUMENT INVOICE SHEET ─── */}
        <div
          id="printable-receipt"
          className="bg-white text-slate-900 rounded-xl shadow-xl border border-slate-200 overflow-hidden print:rounded-none print:shadow-none print:border-none"
        >
          {/* Top Brand Accent Bar */}
          <div className="h-2 bg-gradient-to-r from-[#0B192C] via-[#0284C7] to-[#06B6D4]" />

          <div className="p-5 sm:p-8 space-y-6">
            {/* 1. Classic Split Invoice Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-slate-200">
              {/* Brand Identity */}
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                  {brandLogo ? (
                    <img
                      src={brandLogo}
                      alt={brandTitle}
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <Tv className="w-6 h-6 text-[#0284C7]" />
                  )}
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 leading-tight">
                    {brandTitle}
                  </h1>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Digital Cable TV &amp; High-Speed Broadband Services
                  </p>
                </div>
              </div>

              {/* Invoice Title & Meta */}
              <div className="sm:text-right space-y-1 shrink-0">
                <div className="flex sm:justify-end items-center gap-2">
                  <span className="text-xl sm:text-2xl font-black tracking-widest text-slate-800 uppercase">
                    INVOICE
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                      isVoided
                        ? 'bg-rose-100 text-rose-700 border border-rose-200'
                        : 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                    }`}
                  >
                    {isVoided ? 'VOIDED' : 'PAID'}
                  </span>
                </div>
                <table className="text-xs sm:ml-auto">
                  <tbody>
                    <tr>
                      <td className="text-slate-500 font-medium pr-3 py-0.5">Invoice No:</td>
                      <td className="font-mono font-bold text-slate-900">{payment.receiptNo}</td>
                    </tr>
                    <tr>
                      <td className="text-slate-500 font-medium pr-3 py-0.5">Date Paid:</td>
                      <td className="font-semibold text-slate-900">
                        {dateFormatted}, {timeFormatted}
                      </td>
                    </tr>
                    <tr>
                      <td className="text-slate-500 font-medium pr-3 py-0.5">Billing Cycle:</td>
                      <td className="font-semibold text-slate-900">{paidCycleLabel}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* 2. Bill To & Payment Details (Clean Borderless Aligned Columns) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-5 border-b border-slate-200 text-xs">
              {/* Subscriber Details */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Billed To
                </p>
                <p className="text-base font-black text-slate-900 leading-snug">{client.name}</p>
                <div className="space-y-1 text-slate-600">
                  <p>
                    <span className="font-semibold text-slate-700">Client ID:</span>{' '}
                    <span className="font-mono font-bold text-[#0284C7]">{client.clientCode}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-700">Phone:</span>{' '}
                    <span className="font-mono text-slate-900">{client.phone}</span>
                  </p>
                  <p className="leading-relaxed">
                    <span className="font-semibold text-slate-700">Address:</span> {client.address}
                  </p>
                  {client.macId && (
                    <p>
                      <span className="font-semibold text-slate-700">MAC / STB ID:</span>{' '}
                      <span className="font-mono text-slate-800">{client.macId}</span>
                    </p>
                  )}
                  <p>
                    <span className="font-semibold text-slate-700">Active Package:</span>{' '}
                    <span className="font-semibold text-slate-900">
                      {client.packageName || 'Monthly Subscription'}
                    </span>{' '}
                    ({formatMinor(packageAmountMinor)}/mo)
                  </p>
                </div>
              </div>

              {/* Payment Method & Collection Info */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Payment Information
                </p>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 font-medium">Payment Method:</span>
                    <span className="font-bold text-slate-900 text-right">
                      {getMethodDisplay(paymentMethod)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 font-medium">Ref / UTR No:</span>
                    <span className="font-mono font-semibold text-slate-800 text-right">
                      {payment.referenceNo || 'Counter / Direct'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 font-medium">Channel:</span>
                    <span className="font-semibold text-slate-800 text-right">
                      {payment.source || 'WEB'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500 font-medium">Collected By:</span>
                    <span className="font-bold text-slate-900 text-right">{collectorName}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Formal Line-Item Accounting Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#0B192C] text-white text-[10px] uppercase tracking-wider">
                    <th className="py-2.5 px-3 text-left rounded-tl-md w-10">#</th>
                    <th className="py-2.5 px-3 text-left">Description / Billing Cycle</th>
                    <th className="py-2.5 px-3 text-right">Package Amount</th>
                    <th className="py-2.5 px-3 text-right">Amount Paid</th>
                    <th className="py-2.5 px-3 text-right rounded-tr-md">Due Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 border-x border-b border-slate-200">
                  {lineItems.map((row) => (
                    <tr key={row.index} className="bg-white">
                      <td className="py-3 px-3 font-mono text-slate-400 align-top">{row.index}</td>
                      <td className="py-3 px-3 align-top">
                        <p className="font-bold text-slate-900">{row.title}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{row.sub}</p>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-700 align-top whitespace-nowrap">
                        {formatMinor(row.billedMinor)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 align-top whitespace-nowrap">
                        {formatMinor(row.paidMinor)}
                      </td>
                      <td className="py-3 px-3 text-right font-bold align-top whitespace-nowrap">
                        {row.dueMinor > 0 ? (
                          <span className="text-rose-600 font-mono">
                            Due {formatMinor(row.dueMinor)}
                          </span>
                        ) : (
                          <span className="text-emerald-600">Settled</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 4. Classic Bottom Grid: Next Month Schedule (Left) + Financial Totals (Right) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 pt-1 items-start">
              {/* Left: Next Month Payment Schedule & Remarks */}
              <div className="sm:col-span-6 space-y-3">
                <div
                  className={`rounded-lg border p-3.5 text-xs space-y-2 ${
                    remainingDueMinor > 0
                      ? 'bg-rose-50/70 border-rose-200'
                      : 'bg-sky-50/70 border-sky-200'
                  }`}
                >
                  <p
                    className={`text-[10px] font-black uppercase tracking-wider ${
                      remainingDueMinor > 0 ? 'text-rose-700' : 'text-sky-800'
                    }`}
                  >
                    Next Month Payment Schedule — {nextMonthLabel}
                  </p>
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between gap-2 text-slate-600">
                      <span>Next Month Package Tariff:</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatMinor(packageAmountMinor)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 text-slate-600">
                      <span>Unpaid Overdue Balance:</span>
                      <span
                        className={`font-mono font-semibold ${
                          remainingDueMinor > 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {remainingDueMinor > 0
                          ? `+ ${formatMinor(remainingDueMinor)}`
                          : '₹0.00 (None)'}
                      </span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-300/60 flex justify-between items-center gap-2">
                    <span className="font-bold text-slate-900 text-xs">
                      {remainingDueMinor > 0
                        ? 'Total Needed Next Month:'
                        : 'Next Month Payable:'}
                    </span>
                    <span
                      className={`font-mono font-black text-sm ${
                        remainingDueMinor > 0 ? 'text-rose-600' : 'text-[#0284C7]'
                      }`}
                    >
                      {formatMinor(nextMonthTotalPayableMinor)}
                    </span>
                  </div>
                </div>

                {payment.remarks && (
                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
                    <span className="font-bold text-slate-800">Notes:</span> {payment.remarks}
                  </div>
                )}
              </div>

              {/* Right: Clean Right-Aligned Accounting Totals */}
              <div className="sm:col-span-6">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-4 text-slate-600">
                    <span>Monthly Package Tariff</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatMinor(packageAmountMinor)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-slate-600">
                    <span>Amount Paid ({paidCycleLabel})</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {formatMinor(totalPaidMinor)}
                    </span>
                  </div>
                  <div className="pt-2.5 mt-1 border-t-2 border-slate-300 flex items-center justify-between gap-4">
                    <span className="font-black text-slate-900 uppercase tracking-wide text-[11px]">
                      {remainingDueMinor > 0 ? 'Balance Due (Overdue)' : 'Total Paid'}
                    </span>
                    <span
                      className={`font-mono font-black text-base ${
                        remainingDueMinor > 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {remainingDueMinor > 0
                        ? formatMinor(remainingDueMinor)
                        : formatMinor(totalPaidMinor)}
                    </span>
                  </div>
                  {remainingDueMinor > 0 && (
                    <p className="text-[10px] text-rose-600 font-semibold text-right">
                      Includes {formatMinor(remainingDueMinor)} unpaid balance carried forward
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* 5. Footer Sign-off */}
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[10px] text-slate-500">
              <div>
                <p className="font-bold text-slate-700">
                  Thank you for choosing {brandTitle}!
                </p>
                <p>Computer-generated official invoice • No physical signature required.</p>
              </div>
              <div className="sm:text-right font-mono text-[9px] text-slate-400">
                Transaction Ref: {payment._id}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Action Bar (Always accessible on mobile & desktop, hidden in print) */}
        <div className="flex flex-col sm:flex-row items-center gap-2 pt-3 mt-3 print:hidden">
          <button
            type="button"
            onClick={handlePrint}
            className="w-full sm:flex-1 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-cyan-300" />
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
            <span>Download A4 PDF</span>
          </button>

          <button
            type="button"
            onClick={handleCopyText}
            className="w-full sm:w-auto px-4 h-10 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.5]" />
                <span className="text-emerald-400 font-bold">Copied</span>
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
