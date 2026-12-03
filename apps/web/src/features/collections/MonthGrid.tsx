'use client';

import React from 'react';
import { formatMinor } from '@/components/Money';
import { CheckCircle2, AlertCircle, MinusCircle, ShieldCheck, PauseCircle } from 'lucide-react';

export interface MonthGridItem {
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
  dueDate?: string | Date;
  isCurrentMonth?: boolean;
  isBeforeActivation?: boolean;
  isFuture?: boolean;
}

interface MonthGridProps {
  year: number;
  months: MonthGridItem[];
  selectedMonth?: number;
  onSelectMonth?: (month: number) => void;
}

export function MonthGrid({ year, months, selectedMonth, onSelectMonth }: MonthGridProps) {
  const getStatusConfig = (status: MonthGridItem['status']) => {
    switch (status) {
      case 'PAID':
        return {
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />,
          label: 'Paid',
          bg: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400',
        };
      case 'PARTIAL':
        return {
          icon: <AlertCircle className="w-3.5 h-3.5 text-amber-500" />,
          label: 'Partial',
          bg: 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400',
        };
      case 'UNPAID':
        return {
          icon: <AlertCircle className="w-3.5 h-3.5 text-rose-500" />,
          label: 'Due',
          bg: 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400',
        };
      case 'WAIVED':
        return {
          icon: <ShieldCheck className="w-3.5 h-3.5 text-violet-500" />,
          label: 'Waived',
          bg: 'bg-violet-500/10 border-violet-500/30 text-violet-600 dark:text-violet-400',
        };
      case 'SUSPENDED':
        return {
          icon: <PauseCircle className="w-3.5 h-3.5 text-amber-500" />,
          label: 'Suspended',
          bg: 'bg-amber-500/10 border-dashed border-amber-500/40 text-amber-600 dark:text-amber-400',
        };
      case 'NOT_ACTIVE':
        return {
          icon: <MinusCircle className="w-3.5 h-3.5 text-slate-400 opacity-60" />,
          label: 'Not Active',
          bg: 'bg-slate-500/5 border-dashed border-slate-300 dark:border-white/10 text-slate-400 opacity-60',
        };
      case 'UNBILLED':
        return {
          icon: <MinusCircle className="w-3.5 h-3.5 text-slate-400" />,
          label: 'Unbilled',
          bg: 'bg-slate-500/10 border-slate-500/20 text-slate-500 dark:text-slate-400',
        };
      case 'FUTURE':
      case 'UPCOMING':
      default:
        return {
          icon: <MinusCircle className="w-3.5 h-3.5 text-cyan-400" />,
          label: 'Upcoming',
          bg: 'bg-cyan-500/10 border-cyan-500/20 text-cyan-600 dark:text-cyan-400',
        };
    }
  };

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-3">
        <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
          Billing Calendar ({year})
        </h4>
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Paid
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-rose-500"></span> Due
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-500"></span> Partial
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-amber-400 border border-amber-500"></span> Suspended
          </span>
        </div>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
        {months.map((m) => {
          const cfg = getStatusConfig(m.status);
          const isSelected = selectedMonth === m.month;

          return (
            <button
              key={m.month}
              type="button"
              onClick={() => onSelectMonth?.(m.month)}
              className={`flex flex-col p-2.5 rounded-xl border text-left transition-all ${cfg.bg} ${
                isSelected
                  ? 'ring-2 ring-blue-500 border-blue-500 shadow-md scale-[1.02]'
                  : 'hover:border-slate-400 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between w-full mb-1">
                <span className="font-semibold text-xs tracking-tight">
                  {m.monthName.slice(0, 3)}
                </span>
                {cfg.icon}
              </div>

              <div className="text-[11px] font-medium mt-0.5">
                {(m.billedMinor ?? 0) > 0 ? formatMinor(m.billedMinor) : '—'}
              </div>

              {m.status === 'PARTIAL' && (
                <div className="text-[9px] text-rose-500 mt-0.5 font-semibold">
                  Due: {formatMinor(m.outstandingMinor)}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
