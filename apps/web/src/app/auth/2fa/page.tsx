'use client';

import React, { useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { ApiError, formatErrorMessage, type FormattedError } from '@/lib/api-client';
import { toast } from 'sonner';
import { KeyRound, Loader2, ArrowRight, ArrowLeft, ShieldAlert } from 'lucide-react';
import Link from 'next/link';

function TwoFactorForm() {
  const searchParams = useSearchParams();
  const tempToken = searchParams.get('token') || '';
  const { verify2FA } = useAuth();

  const [code, setCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorInfo, setErrorInfo] = useState<FormattedError | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorInfo(null);

    const cleanCode = code.trim().replace(/\s+/g, '');
    if (!cleanCode || cleanCode.length < 6) {
      setErrorInfo({
        title: 'Incomplete Code',
        message: 'Please enter a valid 6-digit TOTP code or backup code.',
        suggestion: 'Check your Google Authenticator or authenticator app for the latest code.',
      });
      return;
    }

    if (!tempToken) {
      setErrorInfo({
        title: 'Session Expired',
        message: 'Your temporary authentication token has expired.',
        suggestion: 'Please return to sign in and enter your credentials again.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await verify2FA(tempToken, cleanCode);
      toast.success('Two-factor verification successful');
    } catch (err: unknown) {
      const formatted = formatErrorMessage(err, 'Invalid or expired 2FA code. Please try again.');
      setErrorInfo(formatted);
      toast.error(`${formatted.title}: ${formatted.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      <div className="mb-6 text-center">
        <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
          <KeyRound className="w-5 h-5" />
        </div>
        <h2 className="text-xl font-semibold tracking-tight">Two-Factor Authentication</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Enter the 6-digit verification code from your authenticator app
        </p>
      </div>

      {errorInfo && (
        <div className="mb-5 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs shadow-sm space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-rose-700 dark:text-rose-300">
            <ShieldAlert className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{errorInfo.title}</span>
          </div>
          <p className="pl-5 text-slate-700 dark:text-slate-300 font-normal leading-relaxed">{errorInfo.message}</p>
          {errorInfo.suggestion && (
            <p className="pl-5 text-slate-500 dark:text-slate-400 text-[11px] font-normal">{errorInfo.suggestion}</p>
          )}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-foreground/80 mb-1.5">
            Security Code / Backup Code
          </label>
          <input
            type="text"
            required
            autoFocus
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="123456"
            className="w-full text-center tracking-widest text-lg font-mono py-2.5 rounded-lg bg-background/50 border border-border placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition"
          />
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 px-4 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-sm shadow-md shadow-primary/25 flex items-center justify-center gap-2 transition disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying...</span>
              </>
            ) : (
              <>
                <span>Verify & Proceed</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </form>

      <div className="mt-6 pt-4 border-t border-border/50 text-center">
        <Link
          href="/auth/login"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to sign in</span>
        </Link>
      </div>
    </div>
  );
}

export default function TwoFactorPage() {
  return (
    <Suspense fallback={<div className="text-center py-8 text-sm text-muted-foreground">Loading...</div>}>
      <TwoFactorForm />
    </Suspense>
  );
}

