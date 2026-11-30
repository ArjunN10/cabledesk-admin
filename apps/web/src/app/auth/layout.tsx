'use client';

import React from 'react';
import { Tv, Shield, Database } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useBrand } from '@/lib/brand-context';

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { businessName, logo: brandLogo } = useBrand();
  return (
    <div className="relative min-h-screen flex flex-col justify-center items-center p-4 sm:p-6 overflow-hidden bg-[var(--canvas-bg)] text-slate-900 dark:text-[#F8FAFC] transition-colors duration-300">
      {/* 4 Dynamic Animated Ambient Light Orbs for Specular Glass Refraction */}
      <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[42rem] h-[30rem] bg-gradient-to-tr from-indigo-600/30 via-purple-600/25 to-cyan-500/20 rounded-full blur-[120px] pointer-events-none ambient-orb-1" />
      <div className="absolute -bottom-24 -left-20 w-[30rem] h-[30rem] bg-indigo-500/20 rounded-full blur-[110px] pointer-events-none ambient-orb-2" />
      <div className="absolute top-1/3 -right-20 w-[28rem] h-[28rem] bg-cyan-500/20 rounded-full blur-[100px] pointer-events-none ambient-orb-3" />

      {/* Top Navigation Floating Glass Bar */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-8 z-30 flex items-center gap-3">
        <div className="hidden sm:flex items-center gap-2 px-3.5 py-1.5 rounded-full glass-pill text-xs font-medium text-emerald-600 dark:text-emerald-400">
          <Database className="w-3.5 h-3.5" />
          <span>Atlas Replica Set Online</span>
        </div>
        <ThemeToggle />
      </div>

      {/* Center Auth Console Container */}
      <div className="relative z-10 w-full max-w-md">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center mb-6">
          {/* Logo badge with glowing gradient ring */}
          <div className="relative group mb-3">
            <div className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-indigo-500 via-purple-500 to-cyan-400 opacity-70 blur-md group-hover:opacity-100 transition duration-500" />
            <div className="relative flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-700 to-slate-900 border border-white/20 text-white shadow-xl overflow-hidden p-1">
              {brandLogo ? (
                <img src={brandLogo} alt={businessName} className="w-full h-full object-contain rounded-xl" />
              ) : (
                <Tv className="w-7 h-7 text-white stroke-[2.2]" />
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC]">
              {businessName}
            </h1>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30">
              PRO
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium tracking-wide">
            Next-Gen Cable TV &amp; Broadband Operator Platform
          </p>
          <div className="mt-1.5 px-3 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-[10px] text-cyan-600 dark:text-cyan-400 font-semibold tracking-wide">
            Owned &amp; Operated by Rajesh N • Located in Puthukode
          </div>
        </div>

        {/* Translucent Glass Card */}
        <div className="relative rounded-3xl p-6 sm:p-8 glass-panel shadow-2xl">
          {children}
        </div>

        {/* Security & Copyright Footer */}
        <div className="mt-6 flex flex-col items-center gap-2 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
          <div className="flex items-center gap-2 text-[11px]">
            <Shield className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
            <span>Fintech-Grade ACID Ledger • AES-256 Backups • Argon2id</span>
          </div>
          <p className="text-[11px] opacity-75">
            © {new Date().getFullYear()} Digital Cable Vision • Puthukode. All rights reserved.
          </p>
        </div>
      </div>
    </div>
  );
}
