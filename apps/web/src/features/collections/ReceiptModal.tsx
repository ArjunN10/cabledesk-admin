'use client';

import React, { useState } from 'react';
import { useBrand } from '@/lib/brand-context';
import {
  X,
  Printer,
  Download,
  Copy,
  Check,
  ShieldCheck,
  Smartphone,
  MapPin,
  Calendar,
  Receipt,
  Sparkles,
  CreditCard,
  QrCode,
  Banknote,
  Tv,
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

export function ReceiptModal({ isOpen, onClose, payment, client }: ReceiptModalProps) {
  const [copied, setCopied] = useState(false);
  const { businessName, logo: brandLogo } = useBrand();

  if (!isOpen || !payment || !client) return null;

  const totalPaidMinor = payment.amountReceivedMinor ?? payment.amountMinor ?? 0;
  const paymentDate = new Date(payment.collectedAt || payment.createdAt || Date.now());
  const paymentMethod = payment.paymentMethod || payment.method || 'CASH';
  const collectorName =
    typeof payment.agentId === 'object' && payment.agentId !== null
      ? payment.agentId.name
      : typeof payment.receivedBy === 'object' && payment.receivedBy !== null
      ? payment.receivedBy.name
      : 'Authorized Field Staff';

  const handlePrint = () => {
    window.print();
  };

  const handleCopyText = async () => {
    const summary = `*${businessName} - Payment Receipt*\n` +
      `Receipt No: ${payment.receiptNo}\n` +
      `Date: ${paymentDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}\n` +
      `Client: ${client.name} (${client.clientCode})\n` +
      `Amount Paid: ${formatMinor(totalPaidMinor)}\n` +
      `Payment Mode: ${paymentMethod}\n` +
      (payment.referenceNo ? `UTR / Ref: ${payment.referenceNo}\n` : '') +
      `Remaining Due: ${formatMinor(client.outstandingBalanceMinor ?? 0)}\n` +
      `Thank you for your payment!`;

    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      toast.success('Receipt details copied to clipboard!');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Failed to copy');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-2xl p-5 sm:p-7 relative print:p-0 print:border-none print:shadow-none print:bg-white print:text-black">
        {/* Top Control Bar (Hidden during print) */}
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-200/80 dark:border-white/10 print:hidden">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </span>
            <span className="text-xs font-black tracking-tight text-slate-900 dark:text-white uppercase">
              Official Payment Receipt
            </span>
          </div>
          <button
            type="button"
            aria-label="Close receipt"
            onClick={onClose}
            className="w-8 h-8 rounded-full glass-pill flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ─── PRINTABLE RECEIPT TEMPLATE ─── */}
        <div id="printable-receipt" className="space-y-4">
          {/* Header & Logo */}
          <div className="flex items-start justify-between pb-4 border-b border-dashed border-slate-300 dark:border-white/15">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-cyan-500 flex items-center justify-center text-slate-950 font-black overflow-hidden shrink-0">
                  {brandLogo ? (
                    <img src={brandLogo} alt={businessName} className="w-full h-full object-contain p-0.5 rounded-lg" />
                  ) : (
                    <Tv className="w-4 h-4" />
                  )}
                </div>
                <h1 className="text-lg font-black tracking-tight text-slate-900 dark:text-white print:text-black truncate max-w-xs">
                  {businessName}
                </h1>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Digital Cable TV & High-Speed FTTH Operator
              </p>
            </div>

            <div className="text-right">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-[10px] font-black uppercase tracking-wider">
                <ShieldCheck className="w-3 h-3 stroke-[2.5]" />
                <span>Paid & Verified</span>
              </span>
              <p className="font-mono text-xs font-bold text-slate-900 dark:text-white print:text-black mt-1.5">
                {payment.receiptNo}
              </p>
            </div>
          </div>

          {/* 2-Column Info Grid */}
          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/5 text-xs">
            {/* Client Details */}
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Client Details
              </span>
              <p className="font-bold text-slate-900 dark:text-white print:text-black">
                {client.name}
              </p>
              <p className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400">
                ID: {client.clientCode}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {client.phone}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2">
                {client.address}
              </p>
              {client.macId && (
                <p className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400 pt-0.5">
                  MAC: {client.macId}
                </p>
              )}
            </div>

            {/* Payment Meta Details */}
            <div className="space-y-1 text-right">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Payment Information
              </span>
              <p className="text-[11px] text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Date:</span>{' '}
                {paymentDate.toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </p>
              <p className="text-[11px] text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Time:</span>{' '}
                {paymentDate.toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
              <p className="text-[11px] font-bold text-slate-900 dark:text-white print:text-black">
                Mode: <span className="uppercase">{paymentMethod}</span>
              </p>
              {payment.referenceNo && (
                <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  Ref/UTR: {payment.referenceNo}
                </p>
              )}
              <p className="text-[10px] text-slate-500 dark:text-slate-400 pt-0.5">
                Staff: {collectorName}
              </p>
            </div>
          </div>

          {/* Allocation Breakdown Table */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 overflow-hidden">
            <div className="bg-slate-100/80 dark:bg-white/[0.04] px-3.5 py-2 flex justify-between text-[10px] font-black uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
              <span>Item & Billing Cycle</span>
              <span>Amount (INR)</span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs p-1">
              {payment.allocations && payment.allocations.length > 0 ? (
                payment.allocations.map((alloc, idx) => (
                  <div key={idx} className="flex justify-between px-2.5 py-2 text-slate-700 dark:text-slate-300">
                    <span className="font-medium">
                      Subscription Tariff — {MONTH_NAMES[alloc.month - 1]} {alloc.year}
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white print:text-black">
                      {formatMinor(alloc.amountMinor)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="flex justify-between px-2.5 py-2 text-slate-700 dark:text-slate-300">
                  <span className="font-medium">Monthly Subscription Collection</span>
                  <span className="font-bold text-slate-900 dark:text-white print:text-black">
                    {formatMinor(totalPaidMinor)}
                  </span>
                </div>
              )}

              {/* Excess Credited to Wallet */}
              {(payment.walletCreditedMinor ?? 0) > 0 && (
                <div className="flex justify-between px-2.5 py-2 text-indigo-600 dark:text-indigo-400 bg-indigo-500/[0.04]">
                  <span className="font-semibold">Credited to Advance Stored Wallet</span>
                  <span className="font-bold">
                    + {formatMinor(payment.walletCreditedMinor ?? 0)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Total Amount Received Banner */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500/15 to-teal-500/15 border border-emerald-500/30 flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white print:text-black">
              Total Amount Received
            </span>
            <span className="text-lg font-black text-emerald-600 dark:text-emerald-400 print:text-black">
              {formatMinor(totalPaidMinor)}
            </span>
          </div>

          {/* Account Balances Summary */}
          <div className="grid grid-cols-2 gap-2 text-xs pt-1">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/5">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Remaining Due</span>
              <p className="font-bold text-slate-900 dark:text-white print:text-black mt-0.5">
                {(client.outstandingBalanceMinor ?? 0) <= 0 ? (
                  <span className="text-emerald-600 dark:text-emerald-400">₹0.00 (Fully Settled)</span>
                ) : (
                  formatMinor(client.outstandingBalanceMinor ?? 0)
                )}
              </p>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/5 text-right">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Advance Wallet</span>
              <p className="font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
                {formatMinor(client.walletBalanceMinor ?? 0)}
              </p>
            </div>
          </div>

          {/* Remarks (if any) */}
          {payment.remarks && (
            <div className="p-2.5 rounded-xl bg-slate-100/60 dark:bg-white/[0.03] text-[11px] text-slate-600 dark:text-slate-300">
              <span className="font-bold text-slate-500">Note:</span> {payment.remarks}
            </div>
          )}

          {/* Computer Generated Notice & Sign-off */}
          <div className="pt-3 border-t border-slate-200 dark:border-white/10 text-center space-y-1">
            <p className="text-[10px] text-slate-400 font-medium">
              This is a computer-generated receipt issued via {businessName} Fintech-Grade ACID Ledger.
            </p>
            <p className="text-[9px] text-slate-400/80">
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
            <span>Print Receipt</span>
          </button>

          <a
            href={`/api/v1/payments/${payment._id}/receipt-pdf`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:flex-1 h-10 rounded-full bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-md shadow-cyan-500/20 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Download PDF</span>
          </a>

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

