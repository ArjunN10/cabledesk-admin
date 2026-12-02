'use client';

import React from 'react';
import { formatMinor } from '@/components/Money';
import { useAuth } from '@/lib/auth-context';
import { UserRole, generateWhatsAppReminderUrl, type ReminderTemplatesConfig } from '@cabledesk/shared';
import { Phone, MessageCircle, MapPin, Wifi, Tv, ChevronRight, CreditCard } from 'lucide-react';

export interface ClientCardProps {
  client: {
    _id: string;
    clientCode: string;
    name: string;
    phone: string;
    whatsapp?: string;
    address: string;
    monthlyAmountMinor: number;
    outstandingBalanceMinor: number;
    walletBalanceMinor: number;
    macId?: string;
    subscriptions?: Array<{ serviceType: string; macId?: string }>;
  };
  whatsappTemplate?: string;
  reminderTemplates?: ReminderTemplatesConfig;
  onCollect: (client: ClientCardProps['client']) => void;
  onView360?: (clientId: string) => void;
}

export function ClientCard({
  client,
  whatsappTemplate,
  reminderTemplates,
  onCollect,
  onView360,
}: ClientCardProps) {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === UserRole.SUPER_ADMIN;
  const hasDue = client.outstandingBalanceMinor > 0;
  const hasWallet = client.walletBalanceMinor > 0;

  const hasInternet = client.subscriptions?.some((s) => s.serviceType === 'INTERNET');
  const hasCable = client.subscriptions?.some((s) => s.serviceType === 'CABLE_TV');

  return (
    <div className="rounded-3xl glass-card p-5 hover:border-cyan-400/40 transition-all duration-300 group">
      {/* Top Header: Code, Badges, Name */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div>
          <div className="flex items-center gap-1.5 mb-1.5">
            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
              {client.clientCode}
            </span>
            {hasInternet && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/25 flex items-center gap-1">
                <Wifi className="w-2.5 h-2.5" /> Net
              </span>
            )}
            {hasCable && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/25 flex items-center gap-1">
                <Tv className="w-2.5 h-2.5" /> TV
              </span>
            )}
          </div>
          <h3
            onClick={() => onView360?.(client._id)}
            className="text-base font-bold text-slate-900 dark:text-[#F8FAFC] cursor-pointer hover:text-cyan-500 dark:hover:text-cyan-400 transition-colors"
          >
            {client.name}
          </h3>
        </div>

        {/* Balance Badge */}
        <div className="text-right">
          {hasDue ? (
            <div className="inline-flex flex-col items-end">
              <span className="text-sm font-black text-rose-500 dark:text-rose-400">
                {formatMinor(client.outstandingBalanceMinor)}
              </span>
              <span className="text-[10px] text-rose-500/80 dark:text-rose-400/80 font-bold">Pending Due</span>
            </div>
          ) : hasWallet ? (
            <div className="inline-flex flex-col items-end">
              <span className="text-sm font-black text-cyan-600 dark:text-cyan-400">
                {formatMinor(client.walletBalanceMinor)}
              </span>
              <span className="text-[10px] text-cyan-600/80 dark:text-cyan-400/80 font-bold">In Wallet</span>
            </div>
          ) : (
            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 border border-emerald-500/25 px-2.5 py-0.5 rounded-full">
              Paid Up
            </span>
          )}
        </div>
      </div>

      {/* Address */}
      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-4">
        <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" />
        <span className="truncate">{client.address}</span>
      </div>

      {/* Action Buttons: Call, WhatsApp, Collect */}
      <div className="flex items-center gap-2 pt-3 border-t border-slate-200/80 dark:border-white/10">
        <a
          href={`tel:${client.phone}`}
          className="p-2 rounded-full glass-pill text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition"
          title="Call Client"
        >
          <Phone className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
        </a>

        {isSuperAdmin && client.whatsapp && (
          <a
            href={generateWhatsAppReminderUrl({
              template: whatsappTemplate,
              templates: reminderTemplates,
              phone: client.whatsapp,
              clientName: client.name,
              clientCode: client.clientCode,
              macId: client.macId || client.subscriptions?.[0]?.macId,
              amountMinor: client.outstandingBalanceMinor,
              monthlyAmountMinor: client.monthlyAmountMinor,
              serviceType: client.subscriptions?.[0]?.serviceType,
              address: client.address,
            })}
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 rounded-full glass-pill text-emerald-400 hover:text-emerald-300 hover:border-emerald-500/40 transition"
            title="Chat on WhatsApp"
          >
            <MessageCircle className="w-4 h-4" />
          </a>
        )}

        <button
          type="button"
          onClick={() => onCollect(client)}
          className="flex-1 inline-flex items-center justify-center gap-2 py-2 px-4 rounded-full bg-gradient-to-r from-cyan-400 to-teal-400 hover:from-cyan-300 hover:to-teal-300 text-slate-950 font-black text-xs shadow-md shadow-cyan-400/25 transition cursor-pointer"
        >
          <CreditCard className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>Collect {hasDue ? formatMinor(client.outstandingBalanceMinor) : 'Payment'}</span>
          <ChevronRight className="w-3.5 h-3.5 ml-auto stroke-[2.5]" />
        </button>
      </div>
    </div>
  );
}
