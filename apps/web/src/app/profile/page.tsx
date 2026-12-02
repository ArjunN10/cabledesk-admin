'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { apiClient, formatErrorMessage } from '@/lib/api-client';
import { useAuth, type AuthUser } from '@/lib/auth-context';
import { UserRole } from '@cabledesk/shared';
import { toast } from 'sonner';
import {
  ShieldCheck,
  UserCheck,
  Mail,
  Phone,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  Save,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Calendar,
  ArrowLeft,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';

function formatTimestamp(iso?: string): string {
  if (!iso) return 'Current session';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Current session';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

export default function SuperAdminProfilePage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading, refreshUser, logout } = useAuth();

  // Credentials form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [emailConfirmPassword, setEmailConfirmPassword] = useState('');
  const [showEmailConfirmPass, setShowEmailConfirmPass] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Strict SUPER_ADMIN route guard
  useEffect(() => {
    if (!isAuthLoading) {
      if (!user) {
        router.replace('/auth/login');
      } else if (user.role !== UserRole.SUPER_ADMIN) {
        toast.error('Access restricted: Profile credential editing is exclusively for Super Admin.');
        router.replace(user.role === UserRole.COLLECTION_AGENT ? '/agent' : '/');
      }
    }
  }, [user, isAuthLoading, router]);

  // Fetch fresh /me details (phone, lastLoginAt, createdAt) on mount
  useEffect(() => {
    if (user?.role === UserRole.SUPER_ADMIN) {
      void refreshUser();
    }
  }, [user?.role, refreshUser]);

  // Sync form fields whenever user updates
  useEffect(() => {
    if (user && user.role === UserRole.SUPER_ADMIN) {
      setName(user.name || '');
      setEmail(user.email || '');
      setPhone(user.phone || '');
    }
  }, [user]);

  const emailChanged = useMemo(() => {
    if (!user) return false;
    return email.trim().toLowerCase() !== (user.email || '').trim().toLowerCase();
  }, [email, user]);

  const hasProfileChanges = useMemo(() => {
    if (!user) return false;
    return (
      name.trim() !== (user.name || '').trim() ||
      email.trim().toLowerCase() !== (user.email || '').trim().toLowerCase() ||
      phone.trim() !== (user.phone || '').trim()
    );
  }, [name, email, phone, user]);

  const passwordChecks = useMemo(() => {
    const lengthOk = newPassword.length >= 10;
    const differsFromCurrent = !currentPassword || newPassword !== currentPassword;
    const matchesConfirm = confirmPassword.length > 0 && newPassword === confirmPassword;
    const strongMix = /[A-Z]/.test(newPassword) && /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(newPassword);
    return { lengthOk, differsFromCurrent, matchesConfirm, strongMix };
  }, [newPassword, confirmPassword, currentPassword]);

  const handleResetProfile = () => {
    if (!user) return;
    setName(user.name || '');
    setEmail(user.email || '');
    setPhone(user.phone || '');
    setEmailConfirmPassword('');
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || user.role !== UserRole.SUPER_ADMIN) return;

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    if (cleanName.length < 2) {
      toast.error('Display name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error('Please enter a valid login email address.');
      return;
    }
    if (cleanPhone.length < 10) {
      toast.error('Phone number must be at least 10 digits.');
      return;
    }
    if (emailChanged && !emailConfirmPassword) {
      toast.error('Enter your current password to confirm changing your login email.');
      return;
    }

    setIsSavingProfile(true);
    try {
      const payload: {
        name: string;
        email: string;
        phone: string;
        currentPassword?: string;
      } = {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
      };
      if (emailChanged) {
        payload.currentPassword = emailConfirmPassword;
      }

      const res = await apiClient<{ user: AuthUser; message: string }>('/api/v1/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        toast.success(res.data.message || 'Super Admin credentials updated!');
        setEmailConfirmPassword('');
        await refreshUser();
      }
    } catch (err: unknown) {
      const formatted = formatErrorMessage(err, 'Failed to update Super Admin credentials.');
      toast.error(`${formatted.title}: ${formatted.message}`);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || user.role !== UserRole.SUPER_ADMIN) return;

    if (!currentPassword) {
      toast.error('Please enter your current password.');
      return;
    }
    if (newPassword.length < 10) {
      toast.error('New password must be at least 10 characters long.');
      return;
    }
    if (newPassword === currentPassword) {
      toast.error('New password must be different from your current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match.');
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await apiClient<{ message: string }>('/api/v1/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      if (res.success) {
        toast.success('Login password updated! Please sign in with your new password.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        await logout();
      }
    } catch (err: unknown) {
      const formatted = formatErrorMessage(err, 'Failed to update login password.');
      toast.error(`${formatted.title}: ${formatted.message}`);
    } finally {
      setIsChangingPassword(false);
    }
  };

  if (isAuthLoading || !user || user.role !== UserRole.SUPER_ADMIN) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[var(--canvas-bg)] p-4 text-center">
        <div className="w-10 h-10 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Verifying Super Admin clearance...
        </p>
      </div>
    );
  }

  return (
    <AppShell>
      <div className="max-w-[1200px] mx-auto space-y-5 sm:space-y-6">
        {/* Top Breadcrumb & Title */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-pill text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-300 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Dashboard</span>
              </Link>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/30">
                <ShieldCheck className="w-3 h-3" />
                <span>Super Admin Exclusive</span>
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC] mt-2">
              Super Admin Profile &amp; Security
            </h1>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium">
              Manage your primary Super Admin login credentials and rotate your authentication password. Restricted strictly to the Super Admin role.
            </p>
          </div>
        </div>

        {/* Hero Identity Card */}
        <div className="rounded-3xl glass-panel p-5 sm:p-6 relative overflow-hidden">
          <div className="absolute -top-20 -right-20 w-56 h-56 rounded-full bg-gradient-to-tr from-cyan-500/15 to-indigo-500/15 blur-3xl pointer-events-none" />

          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative shrink-0">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-tr from-cyan-500 via-teal-500 to-indigo-600 text-white font-black text-xl sm:text-2xl flex items-center justify-center shadow-xl shadow-cyan-500/25">
                  {user.name?.slice(0, 2).toUpperCase() || 'SA'}
                </div>
                <span
                  className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-400 ring-4 ring-white dark:ring-slate-950"
                  title="Active Session"
                />
              </div>

              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white truncate">
                    {user.name}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30">
                    SUPER_ADMIN
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                    {user.status || 'ACTIVE'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Mail className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                    <span className="font-mono font-semibold truncate">{user.email}</span>
                  </span>
                  {user.phone && (
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      <Phone className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span>{user.phone}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Security Metadata Chips */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2.5 shrink-0">
              <div className="px-3.5 py-2.5 rounded-2xl bg-white/50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Clock className="w-3 h-3 text-cyan-500" />
                  <span>Last Login</span>
                </div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5 font-mono">
                  {formatTimestamp(user.lastLoginAt)}
                </div>
              </div>

              <div className="px-3.5 py-2.5 rounded-2xl bg-white/50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <Calendar className="w-3 h-3 text-indigo-500" />
                  <span>Account Created</span>
                </div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5 font-mono">
                  {user.createdAt
                    ? new Date(user.createdAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : 'Root Seeded'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Two-Column Action Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
          {/* Card 1: Editable Super Admin Login Credentials */}
          <form
            onSubmit={(e) => void handleSaveCredentials(e)}
            className="rounded-3xl glass-panel p-5 sm:p-6 flex flex-col justify-between space-y-5"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border border-cyan-500/25 flex items-center justify-center shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      Editable Login Credentials
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Update your Super Admin display name, sign-in email, and phone
                    </p>
                  </div>
                </div>
                {hasProfileChanges && (
                  <span className="shrink-0 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                    Unsaved
                  </span>
                )}
              </div>

              {/* Display Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Display Name
                </label>
                <div className="relative">
                  <UserCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Super Admin"
                    className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white/70 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs sm:text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-500 transition"
                  />
                </div>
              </div>

              {/* Login Email Address */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Login Email Address
                  </label>
                  <span className="text-[10px] font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                    Used at Sign In
                  </span>
                </div>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@cabledesk.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white/70 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs sm:text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-500 transition"
                  />
                </div>
              </div>

              {/* Conditional Current Password Confirmation when Login Email changes */}
              {emailChanged && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2 animate-in fade-in duration-150">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Confirm Current Password to Change Login Email</span>
                  </div>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-500" />
                    <input
                      type={showEmailConfirmPass ? 'text' : 'password'}
                      required
                      value={emailConfirmPassword}
                      onChange={(e) => setEmailConfirmPassword(e.target.value)}
                      placeholder="Enter current password to authorize email change"
                      className="w-full pl-10 pr-10 py-2 rounded-xl bg-white/90 dark:bg-slate-950/70 border border-amber-500/40 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/40 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmailConfirmPass((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      tabIndex={-1}
                    >
                      {showEmailConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {/* Contact Phone */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Contact Phone Number
                </label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="tel"
                    required
                    minLength={10}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+919876543210"
                    className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white/70 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs sm:text-sm font-mono text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/40 focus:border-cyan-500 transition"
                  />
                </div>
              </div>

              {/* Read-only Privilege Lock Info */}
              <div className="p-3 rounded-2xl bg-slate-100/70 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Assigned Privilege Tier</span>
                </span>
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-300">
                  SUPER_ADMIN (Locked)
                </span>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={handleResetProfile}
                disabled={!hasProfileChanges || isSavingProfile}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full glass-pill text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>

              <button
                type="submit"
                disabled={!hasProfileChanges || isSavingProfile}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed transition"
              >
                {isSavingProfile ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving Credentials...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Save Credentials</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Card 2: Change Super Admin Login Password */}
          <form
            onSubmit={(e) => void handleChangePassword(e)}
            className="rounded-3xl glass-panel p-5 sm:p-6 flex flex-col justify-between space-y-5"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25 flex items-center justify-center shrink-0">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      Change Login Password
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Rotate your Super Admin sign-in password with Argon2id encryption
                    </p>
                  </div>
                </div>
              </div>

              {/* Current Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Current Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showCurrentPass ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current login password"
                    className="w-full pl-10 pr-10 py-2.5 rounded-2xl bg-white/70 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPass((prev) => !prev)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    tabIndex={-1}
                  >
                    {showCurrentPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* New Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  New Login Password
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    required
                    minLength={10}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 10 characters"
                    className="w-full pl-10 pr-10 py-2.5 rounded-2xl bg-white/70 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass((prev) => !prev)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    tabIndex={-1}
                  >
                    {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Confirm New Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirm New Password
                </label>
                <div className="relative">
                  <ShieldCheck className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type={showConfirmPass ? 'text' : 'password'}
                    required
                    minLength={10}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full pl-10 pr-10 py-2.5 rounded-2xl bg-white/70 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPass((prev) => !prev)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    tabIndex={-1}
                  >
                    {showConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Live Validation Checklist */}
              <div className="p-3.5 rounded-2xl bg-slate-100/70 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 space-y-1.5 text-[11px]">
                <div className={`flex items-center gap-2 font-semibold ${passwordChecks.lengthOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Minimum 10 characters required</span>
                </div>
                <div className={`flex items-center gap-2 font-semibold ${passwordChecks.strongMix ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Mix of uppercase letters &amp; numbers/symbols recommended</span>
                </div>
                <div className={`flex items-center gap-2 font-semibold ${passwordChecks.matchesConfirm ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>New password &amp; confirmation match</span>
                </div>
              </div>

              {/* Session Revocation Warning */}
              <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 flex items-start gap-2 text-[11px] text-indigo-700 dark:text-indigo-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-indigo-500" />
                <span>
                  Updating your password revokes all active sessions across devices and signs you out so you can log in with your new credentials.
                </span>
              </div>
            </div>

            {/* Footer Action */}
            <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex justify-end">
              <button
                type="submit"
                disabled={
                  isChangingPassword ||
                  !currentPassword ||
                  !passwordChecks.lengthOk ||
                  !passwordChecks.differsFromCurrent ||
                  !passwordChecks.matchesConfirm
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold shadow-lg shadow-indigo-500/25 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed transition"
              >
                {isChangingPassword ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Updating Password...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Update Login Password</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
