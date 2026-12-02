'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { apiClient } from '@/lib/api-client';
import { AppShell } from '@/components/AppShell';
import { Pagination } from '@/components/Pagination';
import { Tooltip } from '@/components/Tooltip';
import { UserRole, UserStatus } from '@cabledesk/shared';
import { toast } from 'sonner';
import {
  Users,
  ShieldCheck,
  Smartphone,
  Plus,
  Search,
  RefreshCw,
  Mail,
  Phone,
  MapPin,
  Lock,
  MoreVertical,
  CheckCircle2,
  XCircle,
  KeyRound,
  Trash2,
  Edit2,
  X,
  Loader2,
  Sparkles,
} from 'lucide-react';

interface UserItem {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  status: UserStatus;
  createdAt?: string;
  lastLoginAt?: string;
}

export default function UserManagementPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();

  const [users, setUsers] = useState<UserItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | UserStatus>('ALL');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  // Modals state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isResetPassOpen, setIsResetPassOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserItem | null>(null);

  // Form states
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState<UserRole>(UserRole.ADMIN);
  const [formStatus, setFormStatus] = useState<UserStatus>(UserStatus.ACTIVE);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Redirect on ?new=true to /users/new
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('new') === 'true' || params.get('action') === 'new') {
        router.replace('/users/new');
      }
    }
  }, [router]);

  // Route protection: SUPER_ADMIN only
  useEffect(() => {
    if (!isAuthLoading && (!user || user.role !== UserRole.SUPER_ADMIN)) {
      router.replace('/');
    }
  }, [user, isAuthLoading, router]);

  const fetchUsers = async () => {
    setIsLoading(true);
    try {
      const usersRes = await apiClient<UserItem[]>('/api/v1/users');
      if (usersRes.success && usersRes.data) {
        setUsers(usersRes.data);
      }
    } catch {
      toast.error('Failed to load team data');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (user && user.role === UserRole.SUPER_ADMIN) {
      void fetchUsers();
    }
  }, [user]);

  // Filtered staff list
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = u.name.toLowerCase().includes(q);
        const matchesEmail = u.email.toLowerCase().includes(q);
        const matchesPhone = u.phone?.includes(q) ?? false;
        if (!matchesName && !matchesEmail && !matchesPhone) return false;
      }
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter !== 'ALL' && u.status !== statusFilter) return false;
      return true;
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  // Paginated users slice
  const paginatedUsers = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return filteredUsers.slice(startIndex, startIndex + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    setCurrentPage(1);
  };

  const handleRoleFilterChange = (val: 'ALL' | UserRole) => {
    setRoleFilter(val);
    setCurrentPage(1);
  };

  const handleStatusFilterChange = (val: 'ALL' | UserStatus) => {
    setStatusFilter(val);
    setCurrentPage(1);
  };

  // Counts for KPI cards
  const stats = useMemo(() => {
    return {
      total: users.length,
      superAdmins: users.filter((u) => u.role === UserRole.SUPER_ADMIN).length,
      operators: users.filter((u) => u.role === UserRole.ADMIN).length,
      agents: users.filter((u) => u.role === UserRole.COLLECTION_AGENT).length,
      active: users.filter((u) => u.status === UserStatus.ACTIVE).length,
    };
  }, [users]);

  // Handle Create User
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName || !formEmail || !formPhone || !formPassword) {
      toast.error('Please fill in all required fields');
      return;
    }
    if (formPassword.length < 10) {
      toast.error('Password must be at least 10 characters');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiClient<UserItem>('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          name: formName.trim(),
          email: formEmail.trim().toLowerCase(),
          phone: formPhone.trim(),
          password: formPassword,
          role: formRole,
        }),
      });

      if (res.success) {
        toast.success(`Staff account for ${formName} created!`);
        setIsCreateOpen(false);
        resetForm();
        window.dispatchEvent(new CustomEvent('cabledesk:counts_updated'));
        void fetchUsers();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create user';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Edit User
  const handleEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;

    setIsSubmitting(true);
    try {
      const res = await apiClient<UserItem>(`/api/v1/users/${selectedUser._id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: formName.trim(),
          phone: formPhone.trim(),
          status: formStatus,
        }),
      });

      if (res.success) {
        toast.success(`User ${formName} updated!`);
        setIsEditOpen(false);
        setSelectedUser(null);
        void fetchUsers();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update user';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Reset Password
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (formPassword.length < 10) {
      toast.error('New password must be at least 10 characters');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiClient(`/api/v1/users/${selectedUser._id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: formPassword }),
      });

      if (res.success) {
        toast.success(`Password reset for ${selectedUser.name}!`);
        setIsResetPassOpen(false);
        setSelectedUser(null);
        setFormPassword('');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to reset password';
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Delete User
  const handleDeleteUser = async (u: UserItem) => {
    if (u.role === UserRole.SUPER_ADMIN) {
      toast.error('Super Admin accounts cannot be deleted');
      return;
    }
    if (!confirm(`Are you sure you want to deactivate ${u.name}?`)) return;

    try {
      const res = await apiClient(`/api/v1/users/${u._id}`, { method: 'DELETE' });
      if (res.success) {
        toast.success(`User ${u.name} deactivated`);
        window.dispatchEvent(new CustomEvent('cabledesk:counts_updated'));
        void fetchUsers();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete user';
      toast.error(msg);
    }
  };

  const openEditModal = (u: UserItem) => {
    setSelectedUser(u);
    setFormName(u.name);
    setFormEmail(u.email);
    setFormPhone(u.phone || '');
    setFormRole(u.role);
    setFormStatus(u.status);
    setIsEditOpen(true);
  };

  const openResetPassModal = (u: UserItem) => {
    setSelectedUser(u);
    setFormPassword('');
    setIsResetPassOpen(true);
  };

  const resetForm = () => {
    setFormName('');
    setFormEmail('');
    setFormPhone('');
    setFormPassword('');
    setFormRole(UserRole.ADMIN);
    setFormStatus(UserStatus.ACTIVE);
    setSelectedUser(null);
  };

  if (isAuthLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--canvas-bg)]">
        <div className="w-10 h-10 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <AppShell>
      <div className="max-w-[1500px] mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                User Management
              </h1>
              <span className="shrink-0 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
                {stats.total} Team Members
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium leading-relaxed">
              Enterprise role-based access control (RBAC), collection agent operations, and security privileges
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Tooltip content="Refresh staff directory">
              <button
                onClick={() => void fetchUsers()}
                disabled={isLoading}
                className="p-2 sm:p-2.5 rounded-full glass-pill text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
              </button>
            </Tooltip>

            <Tooltip content="Create new administrator, operator, or field agent account">
              <Link
                href="/users/new"
                className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Staff Member</span>
              </Link>
            </Tooltip>
          </div>
        </div>

        {/* ─── Bento Row: 4 Metric Cards ─── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-[#94A3B8] truncate">Total Staff</span>
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500 dark:text-cyan-400 shrink-0">
                <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-[#F8FAFC]">{stats.total}</div>
              <p className="text-[10px] sm:text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5 truncate">
                {stats.active} accounts active
              </p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-[#94A3B8] truncate">Administrators</span>
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-2xl glass-icon-circle flex items-center justify-center text-indigo-500 dark:text-indigo-400 shrink-0">
                <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-indigo-600 dark:text-indigo-300">{stats.superAdmins}</div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-[#94A3B8] font-medium mt-0.5 truncate">
                Full privileges
              </p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-[#94A3B8] truncate">Operators</span>
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500 dark:text-cyan-400 shrink-0">
                <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-cyan-600 dark:text-cyan-300">{stats.operators}</div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-[#94A3B8] font-medium mt-0.5 truncate">
                Billing & ops
              </p>
            </div>
          </div>

          <div className="p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl glass-card flex flex-col justify-between">
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-[#94A3B8] truncate">Collection Agents</span>
              <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-2xl glass-icon-circle flex items-center justify-center text-emerald-500 dark:text-emerald-400 shrink-0">
                <Smartphone className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-black text-emerald-600 dark:text-emerald-400">{stats.agents}</div>
              <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-[#94A3B8] font-medium mt-0.5 truncate">
                Field PWA & receipt
              </p>
            </div>
          </div>
        </div>

        {/* ─── Search & Filter Toolbar ─── */}
        <div className="rounded-2xl sm:rounded-3xl glass-panel p-3.5 sm:p-5 space-y-3 sm:space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search staff by name, email address, or phone..."
                className="w-full pl-10 pr-4 py-2 sm:py-2.5 rounded-full bg-slate-200/50 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs sm:text-sm text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition"
              />
            </div>
          </div>

          {/* Role Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-2.5 sm:pt-3 border-t border-slate-200/80 dark:border-white/10">
            <button
              onClick={() => handleRoleFilterChange('ALL')}
              className={`px-3 sm:px-4 py-1 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
                roleFilter === 'ALL'
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/5'
              }`}
            >
              All Roles ({users.length})
            </button>
            <button
              onClick={() => handleRoleFilterChange(UserRole.SUPER_ADMIN)}
              className={`px-3 sm:px-4 py-1 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
                roleFilter === UserRole.SUPER_ADMIN
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Super Admins ({stats.superAdmins})
            </button>
            <button
              onClick={() => handleRoleFilterChange(UserRole.ADMIN)}
              className={`px-3 sm:px-4 py-1 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
                roleFilter === UserRole.ADMIN
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Operators ({stats.operators})
            </button>
            <button
              onClick={() => handleRoleFilterChange(UserRole.COLLECTION_AGENT)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                roleFilter === UserRole.COLLECTION_AGENT
                  ? 'glass-pill-active'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Collection Agents ({stats.agents})
            </button>
          </div>
        </div>

        {/* ─── Staff Glass Cards Grid ─── */}
        {isLoading ? (
          <div className="p-16 flex flex-col items-center justify-center gap-3">
            <div className="w-9 h-9 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Loading team members...</p>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-16 text-center space-y-2 rounded-3xl glass-panel">
            <Users className="w-12 h-12 text-slate-400 mx-auto opacity-40" />
            <p className="text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">No staff members found</p>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">Try adjusting your search criteria or add a new team member.</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {paginatedUsers.map((u) => {
                const roleColor =
                  u.role === UserRole.SUPER_ADMIN
                    ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/30'
                    : u.role === UserRole.ADMIN
                    ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30';

                const roleLabel =
                  u.role === UserRole.SUPER_ADMIN
                    ? 'Super Admin'
                    : u.role === UserRole.ADMIN
                    ? 'Operator'
                    : 'Field Agent';

                return (
                  <div key={u._id} className="p-6 rounded-3xl glass-card flex flex-col justify-between group">
                    <div>
                      {/* Top Row: Avatar + Role Badge + Status */}
                      <div className="flex items-start justify-between gap-3 mb-4">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-cyan-500 via-teal-500 to-indigo-600 text-white font-black text-sm flex items-center justify-center shadow-md">
                            {u.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                              {u.name}
                            </h3>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${roleColor}`}>
                                {roleLabel}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                  u.status === UserStatus.ACTIVE || !u.status
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25'
                                    : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/25'
                                }`}
                              >
                                {u.status || 'ACTIVE'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Contact Info */}
                      <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-200/80 dark:border-white/10">
                        <div className="flex items-center gap-2">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{u.email}</span>
                        </div>
                        {u.phone && (
                          <div className="flex items-center gap-2 font-mono">
                            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{u.phone}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Actions Bar */}
                    <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-2">
                      {u.role === UserRole.SUPER_ADMIN ? (
                        <Link
                          href="/profile"
                          className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-full bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-xs font-bold text-indigo-600 dark:text-indigo-300 transition"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Manage My Profile &amp; Login Credentials</span>
                        </Link>
                      ) : (
                        <>
                          <Tooltip content="Edit staff details and permissions">
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-pill text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-cyan-300 transition cursor-pointer"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          </Tooltip>

                          <Tooltip content="Reset staff login password">
                            <button
                              type="button"
                              onClick={() => openResetPassModal(u)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-pill text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-amber-500 transition cursor-pointer"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>Reset Pass</span>
                            </button>
                          </Tooltip>

                          <Tooltip content="Deactivate user account">
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(u)}
                              className="p-2 rounded-full glass-pill text-slate-400 hover:text-rose-500 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </Tooltip>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Controls */}
            <div className="rounded-3xl glass-panel p-4">
              <Pagination
                currentPage={currentPage}
                totalItems={filteredUsers.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={setPageSize}
                pageSizeOptions={[6, 12, 24]}
                itemLabel="team members"
              />
            </div>
          </div>
        )}

        {/* ─── Modal 1: Create Staff Member (Moved to /users/new) ─── */}
        {false && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md animate-in fade-in duration-200">
            <div className="w-full max-w-lg rounded-3xl glass-panel bg-white/95 dark:bg-slate-950/90 border border-slate-200 dark:border-white/15 p-6 max-h-[92vh] overflow-y-auto shadow-2xl">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                    <Plus className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                      Add New Staff Member
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      Create operator or field collection agent credentials
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="p-1.5 rounded-full glass-pill text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleCreateUser(e)} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={formEmail}
                      onChange={(e) => setFormEmail(e.target.value)}
                      placeholder="rahul@cabledesk.com"
                      className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                      Phone Number * (10+ digits)
                    </label>
                    <input
                      type="tel"
                      required
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder="+919876543210"
                      className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Initial Password * (min 10 characters)
                  </label>
                  <input
                    type="password"
                    required
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Platform Role *
                  </label>
                  <select
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value as UserRole)}
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-slate-900 border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40 cursor-pointer"
                  >
                    <option value={UserRole.ADMIN}>Operator (Administrative & Billing Operations)</option>
                    <option value={UserRole.COLLECTION_AGENT}>Collection Agent (Field Mobile PWA & Receipts)</option>
                  </select>
                </div>

                <div className="pt-2 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(false)}
                    className="px-4 py-2 rounded-full glass-pill text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Create Account</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ─── Modal 2: Edit Staff Member ─── */}
        {isEditOpen && selectedUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md animate-in fade-in duration-200">
            <div className="w-full max-w-lg rounded-3xl glass-panel bg-white/95 dark:bg-slate-950/90 border border-slate-200 dark:border-white/15 p-6 max-h-[92vh] overflow-y-auto shadow-2xl">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Edit Staff: {selectedUser.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">{selectedUser.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditOpen(false)}
                  className="p-1.5 rounded-full glass-pill text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleEditUser(e)} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                      Account Status
                    </label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as UserStatus)}
                      className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-slate-900 border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC]"
                    >
                      <option value={UserStatus.ACTIVE}>Active</option>
                      <option value={UserStatus.RESTRICTED}>Restricted</option>
                      <option value={UserStatus.DISABLED}>Disabled</option>
                    </select>
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsEditOpen(false)}
                    className="px-4 py-2 rounded-full glass-pill text-xs font-semibold text-slate-600 dark:text-slate-400"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Save Changes</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ─── Modal 3: Reset Password ─── */}
        {isResetPassOpen && selectedUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md animate-in fade-in duration-200">
            <div className="w-full max-w-md rounded-3xl glass-panel bg-white/95 dark:bg-slate-950/90 border border-slate-200 dark:border-white/15 p-6 shadow-2xl">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200/80 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                      Reset Password
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8]">{selectedUser.name}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsResetPassOpen(false)}
                  className="p-1.5 rounded-full glass-pill text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={(e) => void handleResetPassword(e)} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    New Password (min 10 characters)
                  </label>
                  <input
                    type="password"
                    required
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="Enter new secure password"
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsResetPassOpen(false)}
                    className="px-4 py-2 rounded-full glass-pill text-xs font-semibold text-slate-600 dark:text-slate-400"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || formPassword.length < 10}
                    className="px-5 py-2 rounded-full bg-gradient-to-r from-amber-500 to-indigo-600 text-white text-xs font-bold shadow-lg shadow-amber-500/25 disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Confirm Reset</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
