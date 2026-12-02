'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  UserCheck,
  ShieldCheck,
  Smartphone,
  ShieldAlert,
  Lock,
  Eye,
  EyeOff,
  Mail,
  Phone,
  Sparkles,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';
import { UserRole } from '@cabledesk/shared';
import { toast } from 'sonner';

export default function NewUserPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>(UserRole.ADMIN);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Route protection: SUPER_ADMIN only
  useEffect(() => {
    if (!isAuthLoading && (!user || user.role !== UserRole.SUPER_ADMIN)) {
      router.replace('/');
    }
  }, [user, isAuthLoading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      toast.error('Staff name is required');
      return;
    }

    if (!email.trim() || !email.includes('@')) {
      toast.error('Please enter a valid email address');
      return;
    }

    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      toast.error('Please enter a valid 10-digit mobile number');
      return;
    }

    if (password.length < 10) {
      toast.error('Security policy requires password of at least 10 characters');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiClient('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: cleanPhone,
          password,
          role,
        }),
      });

      if (res.success) {
        toast.success(`Staff account for ${name} created successfully!`);
        window.dispatchEvent(new CustomEvent('cabledesk:counts_updated'));
        router.push('/users');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create user account';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6 pb-16">
        {/* Top Header & Breadcrumbs */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#94A3B8] mb-1 font-semibold">
              <Link href="/users" className="hover:text-cyan-500 transition">
                User Management
              </Link>
              <span>/</span>
              <span className="text-cyan-600 dark:text-cyan-400">Add Staff Member</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC]">
              Add Staff Member
            </h1>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium">
              Create and provision operator, administrator, or field agent accounts with role-based access control
            </p>
          </div>

          <Link
            href="/users"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full glass-pill text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition cursor-pointer self-start sm:self-auto"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Staff Directory</span>
          </Link>
        </div>

        {/* User Creation Form */}
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
          {/* Card 1: Staff Identity & Credentials */}
          <div className="rounded-3xl glass-panel p-6 sm:p-8 space-y-6">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-200/80 dark:border-white/10">
              <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                  1. Staff Identity & Credentials
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Basic profile details and secure console sign-in credentials
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Suresh Nair"
                  className="w-full px-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 transition"
                />
              </div>

              {/* Email Address */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Email Address (Login Identity) *
                </label>
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="suresh@cabledesk.com"
                    className="w-full pl-11 pr-4 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 transition"
                  />
                </div>
              </div>

              {/* Phone Number */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Mobile Number (10 Digits) *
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

              {/* Initial Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Initial Password (Min 10 Characters) *
                </label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={10}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-11 pr-11 py-3 rounded-2xl bg-white/60 dark:bg-slate-950/60 border border-slate-300 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-400 placeholder:text-slate-400 dark:placeholder:text-slate-600 transition font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 dark:hover:text-white transition p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Role & Privilege Level */}
          <div className="rounded-3xl glass-panel p-6 sm:p-8 space-y-6">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-200/80 dark:border-white/10">
              <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-indigo-500">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                  2. Role & System Privileges
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Select permissions scope and console operational capabilities
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Operator */}
              <button
                type="button"
                onClick={() => setRole(UserRole.ADMIN)}
                className={`p-5 rounded-2xl text-left border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  role === UserRole.ADMIN
                    ? 'bg-cyan-500/15 border-cyan-500/50 shadow-lg shadow-cyan-500/10 ring-2 ring-cyan-500/30'
                    : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      role === UserRole.ADMIN
                        ? 'bg-cyan-500 text-slate-950 font-bold'
                        : 'bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  {role === UserRole.ADMIN && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 border border-cyan-500/40">
                      Selected
                    </span>
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">Operator</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Day-to-day console operations, billing dues, client onboarding & collections
                  </p>
                </div>
              </button>

              {/* Collection Agent */}
              <button
                type="button"
                onClick={() => setRole(UserRole.COLLECTION_AGENT)}
                className={`p-5 rounded-2xl text-left border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  role === UserRole.COLLECTION_AGENT
                    ? 'bg-emerald-500/15 border-emerald-500/50 shadow-lg shadow-emerald-500/10 ring-2 ring-emerald-500/30'
                    : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      role === UserRole.COLLECTION_AGENT
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Smartphone className="w-5 h-5" />
                  </div>
                  {role === UserRole.COLLECTION_AGENT && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/40">
                      Selected
                    </span>
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">Collection Agent</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Field agent mobile PWA access, QR collections, and assigned beat client scoping
                  </p>
                </div>
              </button>

              {/* Super Admin */}
              <button
                type="button"
                onClick={() => setRole(UserRole.SUPER_ADMIN)}
                className={`p-5 rounded-2xl text-left border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                  role === UserRole.SUPER_ADMIN
                    ? 'bg-indigo-500/15 border-indigo-500/50 shadow-lg shadow-indigo-500/10 ring-2 ring-indigo-500/30'
                    : 'bg-white/40 dark:bg-white/[0.03] border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      role === UserRole.SUPER_ADMIN
                        ? 'bg-indigo-500 text-white font-bold'
                        : 'bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  {role === UserRole.SUPER_ADMIN && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/40">
                      Selected
                    </span>
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-[#F8FAFC]">Super Admin</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Full platform governance, security tokens, ledger audit logs, and user management
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Form Action Controls */}
          <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-3 pt-4">
            <Link
              href="/users"
              className="w-full sm:w-auto px-6 py-3 rounded-2xl glass-pill text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-center transition cursor-pointer"
            >
              Cancel
            </Link>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-indigo-700 hover:from-cyan-400 hover:to-indigo-600 text-white text-xs font-bold shadow-xl shadow-cyan-500/25 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Creating Staff Account...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Create Staff Account</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
