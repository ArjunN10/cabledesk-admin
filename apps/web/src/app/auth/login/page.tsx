'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { ApiError, formatErrorMessage, type FormattedError } from '@/lib/api-client';
import { toast } from 'sonner';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Smartphone,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import { UserRole } from '@cabledesk/shared';

export default function LoginPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading, login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorInfo, setErrorInfo] = useState<FormattedError | null>(null);

  // If already logged in, redirect to appropriate destination
  useEffect(() => {
    if (!isAuthLoading && user) {
      if (user.role === UserRole.COLLECTION_AGENT) {
        router.replace('/agent');
      } else {
        router.replace('/');
      }
    }
  }, [user, isAuthLoading, router]);

  const handleSubmit = async (e?: React.FormEvent, directEmail?: string, directPass?: string) => {
    if (e) e.preventDefault();
    setErrorInfo(null);

    const targetEmail = (directEmail || email).trim().toLowerCase();
    const targetPass = directPass || password;

    if (!targetEmail || !targetPass) {
      setErrorInfo({
        title: 'Missing Fields',
        message: 'Please provide both your operator email address and account password.',
        suggestion: 'You can use the 1-click test access buttons below to test instantly.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await login(targetEmail, targetPass);

      if (result.requires2FA && result.tempToken) {
        toast.info('Two-Factor Authentication required');
        router.push(`/auth/2fa?token=${encodeURIComponent(result.tempToken)}`);
        return;
      }

      toast.success('Signed in successfully! Redirecting...');
    } catch (err: unknown) {
      const formatted = formatErrorMessage(err, 'Unable to sign in. Please verify your credentials.');
      setErrorInfo(formatted);
      toast.error(`${formatted.title}: ${formatted.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickLogin = (quickEmail: string, quickPass: string) => {
    setEmail(quickEmail);
    setPassword(quickPass);
    void handleSubmit(undefined, quickEmail, quickPass);
  };

  return (
    <div>
      <div className="mb-6 text-center">
        <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Operator Console Sign In
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Enter credentials or choose a 1-click test role below
        </p>
      </div>

      {/* Professional, Actionable Error Alert Banner */}
      {errorInfo && (
        <div className="mb-5 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs shadow-sm space-y-1.5 animate-in fade-in duration-200">
          <div className="flex items-center gap-2 font-bold text-rose-700 dark:text-rose-300">
            <ShieldAlert className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{errorInfo.title}</span>
          </div>
          <p className="pl-6 text-slate-700 dark:text-slate-300 leading-relaxed font-normal">
            {errorInfo.message}
          </p>
          {errorInfo.suggestion && (
            <div className="pl-6 pt-0.5 flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-normal">
              <span className="font-semibold text-cyan-600 dark:text-cyan-400 shrink-0">Note:</span>
              <span>{errorInfo.suggestion}</span>
            </div>
          )}
          {errorInfo.code === 'NETWORK_ERROR' && (
            <div className="pl-6 pt-2">
              <button
                type="button"
                onClick={() => void handleSubmit(undefined, email, password)}
                disabled={isSubmitting}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSubmitting ? 'animate-spin' : ''}`} />
                <span>Retry Connection</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 1-Click Role Fillers */}
      <div className="mb-5 p-3 rounded-2xl bg-slate-100/70 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-2">
          <span className="flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
            <span>1-Click Test Access:</span>
          </span>
          <span className="text-[10px] text-indigo-500 dark:text-indigo-400 font-mono">Auto-fill & Submit</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleQuickLogin('admin@cabledesk.com', 'Admin@CableDesk123!')}
            className="p-2 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/25 text-left transition text-[11px] cursor-pointer group disabled:opacity-50"
          >
            <div className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center justify-between">
              <span>Super Admin</span>
              <UserCheck className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              Full System
            </div>
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleQuickLogin('operator@cabledesk.com', 'Operator@12345')}
            className="p-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25 text-left transition text-[11px] cursor-pointer group disabled:opacity-50"
          >
            <div className="font-bold text-cyan-700 dark:text-cyan-300 flex items-center justify-between">
              <span>Operator</span>
              <ShieldCheck className="w-3 h-3 text-cyan-500 dark:text-cyan-400" />
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              Admin Ops
            </div>
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleQuickLogin('agent@cabledesk.com', 'Agent@12345')}
            className="p-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-left transition text-[11px] cursor-pointer group disabled:opacity-50"
          >
            <div className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
              <span>Field Agent</span>
              <Smartphone className="w-3 h-3 text-emerald-500 dark:text-emerald-400" />
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              Mobile PWA
            </div>
          </button>
        </div>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5">
            Email Address
          </label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@cabledesk.com"
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-100/70 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 transition shadow-inner"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8]">
              Password
            </label>
          </div>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-slate-100/70 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500 text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:border-cyan-500 transition shadow-inner"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 dark:hover:text-white transition p-0.5 cursor-pointer"
              tabIndex={-1}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-600 to-indigo-700 hover:from-cyan-400 hover:to-indigo-600 text-white font-bold text-sm shadow-xl shadow-cyan-500/25 flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white" />
                <span>Verifying Security Token...</span>
              </>
            ) : (
              <>
                <span>Sign In to Console</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
