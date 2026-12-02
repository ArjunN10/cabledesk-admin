'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { useBrand } from '@/lib/brand-context';
import { apiClient, tokenManager } from '@/lib/api-client';
import { playNotificationTone, unlockNotificationAudio } from '@/lib/notification-sound';
import { ThemeToggle } from '@/components/ThemeToggle';
import { InstallPwaButton } from '@/components/InstallPwaButton';
import { Tooltip, TooltipProvider } from '@/components/Tooltip';
import {
  UserRole,
  DEFAULT_NOTIFICATION_SETTINGS,
  type NotificationSettingsConfig,
} from '@cabledesk/shared';
import { toast } from 'sonner';
import {
  Tv,
  LayoutDashboard,
  Home,
  Users,
  UserCog,
  BarChart3,
  Layers,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Bell,
  Menu,
  X,
  ExternalLink,
  ListFilter,
  UserPlus,
  UserCheck,
  ShieldCheck,
  CheckCheck,
  Trash2,
} from 'lucide-react';

interface AppShellProps {
  children: React.ReactNode;
}

interface SubNavItem {
  label: string;
  href: string;
  icon?: React.ComponentType<{ className?: string }>;
  active: boolean;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  badge?: string;
  subItems?: SubNavItem[];
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

interface HeaderNotificationItem {
  _id: string;
  title: string;
  message: string;
  type: string;
  severity?: 'INFO' | 'WARNING' | 'CRITICAL' | 'SUCCESS';
  read: boolean;
  createdAt: string;
  metadata?: {
    clientId?: string;
    clientCode?: string;
    clientName?: string;
    amountMinor?: number;
    year?: number;
    month?: number;
    [key: string]: string | number | boolean | undefined;
  };
}

function buildApiStreamUrl(endpoint: string): string {
  const rawBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
  const baseWithoutV1 = rawBase.endsWith('/api/v1') ? rawBase.slice(0, -7) : rawBase;
  return `${baseWithoutV1}${endpoint}`;
}

let sidebarCountsCache: {
  userId: string;
  clients: number | null;
  users: number | null;
} = {
  userId: '',
  clients: null,
  users: null,
};

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { businessName, logo: brandLogo } = useBrand();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Dropdown sections start closed by default; clicking opens/closes them
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

  // Notification popover & real-time badge state
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [headerNotifs, setHeaderNotifs] = useState<HeaderNotificationItem[]>([]);
  const notifRef = useRef<HTMLDivElement>(null);

  // Live sidebar directory counts (scoped by logged-in user)
  const [clientsCount, setClientsCount] = useState<number | null>(() =>
    user?.id && sidebarCountsCache.userId === user.id ? sidebarCountsCache.clients : null
  );
  const [usersCount, setUsersCount] = useState<number | null>(() =>
    user?.id && sidebarCountsCache.userId === user.id ? sidebarCountsCache.users : null
  );

  const fetchSidebarCounts = useCallback(async () => {
    if (!user?.id) {
      sidebarCountsCache = { userId: '', clients: null, users: null };
      setClientsCount(null);
      setUsersCount(null);
      return;
    }

    const canViewUsers = user.role === UserRole.SUPER_ADMIN;

    try {
      const [clientsRes, usersRes] = await Promise.allSettled([
        apiClient<unknown[]>('/api/v1/clients?limit=1'),
        canViewUsers ? apiClient<unknown[]>('/api/v1/users?limit=1') : Promise.resolve(null),
      ]);

      let nextClients =
        sidebarCountsCache.userId === user.id ? sidebarCountsCache.clients : null;
      if (clientsRes.status === 'fulfilled' && clientsRes.value?.success) {
        const total = clientsRes.value.meta?.total;
        if (typeof total === 'number') {
          nextClients = total;
        } else if (Array.isArray(clientsRes.value.data)) {
          nextClients = clientsRes.value.data.length;
        }
      }

      let nextUsers =
        canViewUsers && sidebarCountsCache.userId === user.id
          ? sidebarCountsCache.users
          : null;
      if (
        canViewUsers &&
        usersRes.status === 'fulfilled' &&
        usersRes.value &&
        usersRes.value.success
      ) {
        const total = usersRes.value.meta?.total;
        if (typeof total === 'number') {
          nextUsers = total;
        } else if (Array.isArray(usersRes.value.data)) {
          nextUsers = usersRes.value.data.length;
        }
      } else if (!canViewUsers) {
        nextUsers = null;
      }

      sidebarCountsCache = {
        userId: user.id,
        clients: nextClients,
        users: nextUsers,
      };
      setClientsCount(nextClients);
      setUsersCount(nextUsers);
    } catch {
      // Keep existing live counts if network temporarily fails
    }
  }, [user?.id, user?.role]);

  const getDropdownClearedAt = useCallback((uid?: string): number => {
    if (typeof window === 'undefined' || !uid) return 0;
    try {
      const val = localStorage.getItem(`cabledesk_dropdown_cleared_at_${uid}`);
      return val ? Number(val) || 0 : 0;
    } catch {
      return 0;
    }
  }, []);

  const getDropdownDismissedIds = useCallback((uid?: string): Set<string> => {
    if (typeof window === 'undefined' || !uid) return new Set();
    try {
      const raw = localStorage.getItem(`cabledesk_dropdown_dismissed_${uid}`);
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  }, []);

  const fetchHeaderNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiClient<HeaderNotificationItem[]>('/api/v1/notifications?limit=15');
      if (res.success && res.data) {
        const clearedAt = getDropdownClearedAt(user.id);
        const dismissedIds = getDropdownDismissedIds(user.id);

        const filteredSorted = [...res.data]
          .filter((item) => {
            if (dismissedIds.has(item._id)) return false;
            const ts = new Date(item.createdAt).getTime();
            if (clearedAt > 0 && ts <= clearedAt) return false;
            return true;
          })
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .slice(0, 6);

        setHeaderNotifs(filteredSorted);
        setUnreadNotifCount(res.unreadCount ?? 0);
      }
    } catch {
      // Non-blocking
    }
  }, [user, getDropdownClearedAt, getDropdownDismissedIds]);

  const notifConfigRef = useRef<NotificationSettingsConfig>(DEFAULT_NOTIFICATION_SETTINGS);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());

  // Unlock browser AudioContext smoothly on first user interaction
  useEffect(() => {
    const handleUnlock = () => {
      void unlockNotificationAudio();
    };
    window.addEventListener('pointerdown', handleUnlock, { once: true });
    window.addEventListener('keydown', handleUnlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  // Load initial notification settings & listen to live SSE stream
  useEffect(() => {
    if (!user?.id) return;

    let cancelled = false;
    let controller: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const loadInitialConfig = async () => {
      try {
        const res = await apiClient<{ notificationsConfig?: Partial<NotificationSettingsConfig> }>(
          '/api/v1/settings'
        );
        if (!cancelled && res.success && res.data?.notificationsConfig) {
          notifConfigRef.current = {
            ...DEFAULT_NOTIFICATION_SETTINGS,
            ...res.data.notificationsConfig,
          };
        }
      } catch {
        // Use defaults
      }
    };

    const handleLiveNotification = (notif: HeaderNotificationItem) => {
      if (!notif?._id || seenNotifIdsRef.current.has(notif._id)) {
        return;
      }
      seenNotifIdsRef.current.add(notif._id);

      setHeaderNotifs((prev) => {
        if (prev.some((p) => p._id === notif._id)) return prev;
        return [notif, ...prev].slice(0, 6);
      });
      setUnreadNotifCount((prev) => prev + 1);

      window.dispatchEvent(
        new CustomEvent('cabledesk:notification_received', { detail: notif })
      );

      const cfg = notifConfigRef.current;

      if (cfg.soundEnabled && (cfg.dashboardNotificationsEnabled || cfg.systemNotificationsEnabled)) {
        void playNotificationTone(cfg.defaultTone);
      }

      if (cfg.dashboardNotificationsEnabled) {
        const targetHref = notif.metadata?.clientId
          ? `/clients/${notif.metadata.clientId}`
          : '/notifications';

        const toastOptions = {
          description: notif.message,
          duration: 6000,
          action: {
            label: notif.metadata?.clientId ? 'View Client' : 'View',
            onClick: () => router.push(targetHref),
          },
        };

        if (notif.severity === 'CRITICAL') {
          toast.error(notif.title, toastOptions);
        } else if (notif.severity === 'WARNING') {
          toast.warning(notif.title, toastOptions);
        } else if (notif.severity === 'SUCCESS') {
          toast.success(notif.title, toastOptions);
        } else {
          toast.info(notif.title, toastOptions);
        }
      }

      if (
        cfg.systemNotificationsEnabled &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        document.visibilityState !== 'visible'
      ) {
        try {
          const osNotif = new Notification(notif.title, {
            body: notif.message,
            icon: '/icons/icon-192.png',
            tag: notif._id,
          });
          osNotif.onclick = () => {
            window.focus();
            router.push(
              notif.metadata?.clientId ? `/clients/${notif.metadata.clientId}` : '/notifications'
            );
            osNotif.close();
          };
        } catch {
          // Ignore environments that restrict inline Notification constructor
        }
      }
    };

    const connectStream = async (retryDelayMs = 2000) => {
      if (cancelled) return;
      controller = new AbortController();

      try {
        const token = tokenManager.getAccessToken();
        const headers: Record<string, string> = { Accept: 'text/event-stream' };
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }

        const response = await fetch(buildApiStreamUrl('/api/v1/notifications/stream'), {
          method: 'GET',
          headers,
          credentials: 'include',
          signal: controller.signal,
        });

        if (response.status === 401) {
          // Trigger silent token refresh via standard apiClient before retrying
          await apiClient('/api/v1/notifications/unread-count').catch(() => {});
          if (!cancelled) {
            reconnectTimer = setTimeout(() => void connectStream(4000), 1500);
          }
          return;
        }

        if (!response.ok || !response.body) {
          if (!cancelled) {
            reconnectTimer = setTimeout(
              () => void connectStream(Math.min(30000, retryDelayMs * 1.5)),
              retryDelayMs
            );
          }
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';

          for (const frame of frames) {
            const trimmed = frame.trim();
            if (!trimmed || trimmed.startsWith(':')) continue;

            let eventName = 'message';
            let dataPayload = '';
            for (const line of trimmed.split('\n')) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataPayload += line.slice(5).trim();
              }
            }

            if (!dataPayload) continue;
            try {
              const parsed = JSON.parse(dataPayload);
              if (eventName === 'connected') {
                if (typeof parsed.unreadCount === 'number') {
                  setUnreadNotifCount(parsed.unreadCount);
                }
                if (parsed.notificationsConfig) {
                  notifConfigRef.current = {
                    ...DEFAULT_NOTIFICATION_SETTINGS,
                    ...parsed.notificationsConfig,
                  };
                }
              } else if (eventName === 'settings_updated' && parsed.notificationsConfig) {
                notifConfigRef.current = {
                  ...DEFAULT_NOTIFICATION_SETTINGS,
                  ...parsed.notificationsConfig,
                };
              } else if (eventName === 'notification') {
                handleLiveNotification(parsed as HeaderNotificationItem);
              }
            } catch {
              // Ignore malformed SSE JSON frame
            }
          }
        }

        if (!cancelled) {
          reconnectTimer = setTimeout(() => void connectStream(2500), 2500);
        }
      } catch {
        if (!cancelled && !controller?.signal.aborted) {
          reconnectTimer = setTimeout(
            () => void connectStream(Math.min(30000, retryDelayMs * 1.5)),
            retryDelayMs
          );
        }
      }
    };

    void loadInitialConfig();
    void connectStream();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      controller?.abort();
    };
  }, [user?.id, router]);

  useEffect(() => {
    void fetchHeaderNotifications();
    void fetchSidebarCounts();
    const interval = setInterval(() => {
      void fetchHeaderNotifications();
      void fetchSidebarCounts();
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchHeaderNotifications, fetchSidebarCounts]);

  // Keep sidebar directory counts synced on route changes, tab focus, or mutations
  useEffect(() => {
    void fetchSidebarCounts();
  }, [pathname, fetchSidebarCounts]);

  useEffect(() => {
    const handleCountsRefresh = () => {
      void fetchSidebarCounts();
    };
    window.addEventListener('cabledesk:counts_updated', handleCountsRefresh);
    window.addEventListener('focus', handleCountsRefresh);
    return () => {
      window.removeEventListener('cabledesk:counts_updated', handleCountsRefresh);
      window.removeEventListener('focus', handleCountsRefresh);
    };
  }, [fetchSidebarCounts]);

  // Click outside listener for notification popover
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    if (notifOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [notifOpen]);

  const handleQuickMarkAsRead = async (id: string, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    try {
      await apiClient(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
      setHeaderNotifs((prev: HeaderNotificationItem[]): HeaderNotificationItem[] =>
        prev.map((item) => (item._id === id ? { ...item, read: true } : item))
      );
      setUnreadNotifCount((prev) => Math.max(0, prev - 1));
    } catch {
      // ignore
    }
  };

  const handleQuickMarkAllAsRead = async () => {
    try {
      await apiClient('/api/v1/notifications/read-all', { method: 'POST' });
      setHeaderNotifs((prev: HeaderNotificationItem[]): HeaderNotificationItem[] =>
        prev.map((item) => ({ ...item, read: true }))
      );
      setUnreadNotifCount(0);
    } catch {
      // ignore
    }
  };

  // Clears notifications ONLY from this header dropdown drawer while keeping full history in /notifications
  const handleClearDropdownOnly = async () => {
    const nowTs = Date.now();
    if (typeof window !== 'undefined' && user?.id) {
      try {
        localStorage.setItem(`cabledesk_dropdown_cleared_at_${user.id}`, String(nowTs));
        localStorage.removeItem(`cabledesk_dropdown_dismissed_${user.id}`);
      } catch {
        // Ignore storage errors
      }
    }
    setHeaderNotifs([]);
    if (unreadNotifCount > 0) {
      setUnreadNotifCount(0);
      try {
        await apiClient('/api/v1/notifications/read-all', { method: 'POST' });
      } catch {
        // Non-fatal
      }
    }
  };

  const handleDismissDropdownItem = async (
    id: string,
    isRead: boolean,
    e: React.MouseEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (typeof window !== 'undefined' && user?.id) {
      try {
        const dismissed = getDropdownDismissedIds(user.id);
        dismissed.add(id);
        const compact = Array.from(dismissed).slice(-60);
        localStorage.setItem(`cabledesk_dropdown_dismissed_${user.id}`, JSON.stringify(compact));
      } catch {
        // Ignore storage errors
      }
    }
    setHeaderNotifs((prev) => prev.filter((item) => item._id !== id));
    if (!isRead) {
      setUnreadNotifCount((prev) => Math.max(0, prev - 1));
      try {
        await apiClient(`/api/v1/notifications/${id}/read`, { method: 'PATCH' });
      } catch {
        // Non-fatal
      }
    }
  };

  const toggleExpand = (label: string, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setExpandedItems((prev) => ({
      ...prev,
      [label]: !prev[label],
    }));
  };

  // Close all sidebar dropdown sections whenever route changes so they always default to closed
  useEffect(() => {
    setExpandedItems({});
  }, [pathname]);

  // Dynamically compute role-scoped navigation groups strictly with allowed/created modules
  const navGroups: NavGroup[] = useMemo(() => {
    const role = user?.role || UserRole.SUPER_ADMIN;

    const clientBadge = clientsCount !== null ? String(clientsCount) : undefined;
    const userBadge = usersCount !== null ? String(usersCount) : undefined;

    if (role === UserRole.COLLECTION_AGENT) {
      return [
        {
          group: 'CORE PLATFORM',
          items: [
            {
              label: 'Home',
              href: '/agent',
              icon: Home,
              active: pathname === '/agent' || pathname === '/',
            },
            {
              label: 'Client Management',
              href: '/clients',
              icon: Users,
              badge: clientBadge,
              active: pathname.startsWith('/clients'),
              subItems: [
                {
                  label: 'Client Directory',
                  href: '/clients',
                  icon: ListFilter,
                  active: pathname === '/clients',
                },
              ],
            },
          ],
        },
        {
          group: 'OPERATIONS',
          items: [
            {
              label: 'Notifications',
              href: '/notifications',
              icon: Bell,
              badge: unreadNotifCount > 0 ? String(unreadNotifCount) : undefined,
              active: pathname.startsWith('/notifications'),
            },
          ],
        },
      ];
    }

    if (role === UserRole.ADMIN) {
      return [
        {
          group: 'CORE PLATFORM',
          items: [
            {
              label: 'Dashboard',
              href: '/',
              icon: LayoutDashboard,
              active: pathname === '/',
            },
            {
              label: 'Client Management',
              href: '/clients',
              icon: Users,
              badge: clientBadge,
              active: pathname.startsWith('/clients'),
              subItems: [
                {
                  label: 'Client Directory',
                  href: '/clients',
                  icon: ListFilter,
                  active: pathname === '/clients',
                },
                {
                  label: 'Add Client',
                  href: '/clients/new',
                  icon: UserPlus,
                  active: pathname === '/clients/new',
                },
              ],
            },
          ],
        },
        {
          group: 'OPERATIONS',
          items: [
            {
              label: 'Reports Module',
              href: '/reports',
              icon: BarChart3,
              active: pathname.startsWith('/reports'),
            },
            {
              label: 'Service Management',
              href: '/services',
              icon: Layers,
              active: pathname.startsWith('/services'),
            },
            {
              label: 'Notifications',
              href: '/notifications',
              icon: Bell,
              badge: unreadNotifCount > 0 ? String(unreadNotifCount) : undefined,
              active: pathname.startsWith('/notifications'),
            },
          ],
        },
      ];
    }

    // Default & SUPER_ADMIN: Exactly the 6 requested modules with nested list/create options
    return [
      {
        group: 'CORE PLATFORM',
        items: [
          {
            label: 'Dashboard',
            href: '/',
            icon: LayoutDashboard,
            active: pathname === '/',
          },
          {
            label: 'Client Management',
            href: '/clients',
            icon: Users,
            badge: clientBadge,
            active: pathname.startsWith('/clients'),
            subItems: [
              {
                label: 'Client Directory',
                href: '/clients',
                icon: ListFilter,
                active: pathname === '/clients',
              },
              {
                label: 'Add Client',
                href: '/clients/new',
                icon: UserPlus,
                active: pathname === '/clients/new',
              },
            ],
          },
          {
            label: 'User Management',
            href: '/users',
            icon: UserCog,
            badge: userBadge,
            active: pathname.startsWith('/users'),
            subItems: [
              {
                label: 'Staff Directory',
                href: '/users',
                icon: ShieldCheck,
                active: pathname === '/users',
              },
              {
                label: 'Add Staff Member',
                href: '/users/new',
                icon: UserPlus,
                active: pathname === '/users/new',
              },
            ],
          },
        ],
      },
      {
        group: 'OPERATIONS & SYSTEM',
        items: [
          {
            label: 'Reports Module',
            href: '/reports',
            icon: BarChart3,
            active: pathname.startsWith('/reports'),
          },
          {
            label: 'Service Management',
            href: '/services',
            icon: Layers,
            active: pathname.startsWith('/services'),
          },
          {
            label: 'Notifications',
            href: '/notifications',
            icon: Bell,
            badge: unreadNotifCount > 0 ? String(unreadNotifCount) : undefined,
            active: pathname.startsWith('/notifications'),
          },
          {
            label: 'Settings',
            href: '/settings',
            icon: Settings,
            active: pathname.startsWith('/settings'),
          },
          {
            label: 'My Profile',
            href: '/profile',
            icon: UserCheck,
            active: pathname.startsWith('/profile'),
          },
        ],
      },
    ];
  }, [user?.role, pathname, unreadNotifCount, clientsCount, usersCount]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      router.push(`/clients?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <TooltipProvider>
      <div className="h-screen w-screen overflow-hidden bg-[var(--canvas-bg)] text-slate-900 dark:text-slate-100 flex p-3 sm:p-4 gap-3 sm:gap-4 font-sans selection:bg-cyan-500/30 selection:text-cyan-200 relative transition-colors duration-300">
        {/* 4 large softly blurred moving radial gradient orbs for specular glass refraction */}
        <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
          <div className="absolute -top-32 -left-20 w-[42rem] h-[42rem] bg-[var(--orb-indigo)] rounded-full blur-[130px] ambient-orb-1" />
          <div className="absolute top-1/4 -right-20 w-[38rem] h-[38rem] bg-[var(--orb-cyan)] rounded-full blur-[125px] ambient-orb-2" />
          <div className="absolute bottom-10 left-1/4 w-[45rem] h-[35rem] bg-[var(--orb-violet)] rounded-full blur-[140px] ambient-orb-3" />
          <div className="absolute -bottom-40 right-10 w-[35rem] h-[35rem] bg-[var(--orb-teal)] rounded-full blur-[130px]" />
        </div>

        {/* Floating Glass Sidebar (Desktop) - 100% FIXED & NON-SCROLLING */}
        <aside
          className={`hidden md:flex flex-col z-20 h-full shrink-0 transition-all duration-300 rounded-3xl glass-panel shadow-2xl p-3.5 select-none ${
            collapsed ? 'w-20 overflow-visible' : 'w-64'
          }`}
        >
          {/* Brand Header */}
          <div className="pb-3 mb-2 border-b border-slate-200/80 dark:border-white/10 shrink-0">
            {collapsed ? (
              <div className="flex flex-col items-center gap-2.5 w-full">
                <Link
                  href={user?.role === UserRole.COLLECTION_AGENT ? '/agent' : '/'}
                  className="group flex items-center justify-center"
                  title={businessName}
                >
                  <div className="relative flex items-center justify-center w-10 h-10 rounded-2xl bg-gradient-to-tr from-cyan-500 via-teal-500 to-indigo-600 p-[1.5px] shadow-lg shadow-cyan-500/25 shrink-0 group-hover:scale-105 transition-transform overflow-hidden">
                    <div className="w-full h-full bg-white/95 dark:bg-slate-950/90 rounded-2xl flex items-center justify-center overflow-hidden">
                      {brandLogo ? (
                        <img src={brandLogo} alt={businessName} className="w-full h-full object-contain p-1 rounded-xl" />
                      ) : (
                        <Tv className="w-5 h-5 text-cyan-500 dark:text-cyan-300 stroke-[2.2]" />
                      )}
                    </div>
                  </div>
                </Link>

                <Tooltip content="Expand sidebar" side="right">
                  <button
                    type="button"
                    onClick={() => setCollapsed(false)}
                    className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 transition cursor-pointer"
                    aria-label="Expand sidebar"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </Tooltip>
              </div>
            ) : (
              <div className="flex items-center justify-between w-full">
                <Link
                  href={user?.role === UserRole.COLLECTION_AGENT ? '/agent' : '/'}
                  className="flex items-center gap-3 overflow-hidden group min-w-0"
                >
                  <div className="relative flex items-center justify-center w-11 h-11 rounded-2xl bg-gradient-to-tr from-cyan-500 via-teal-500 to-indigo-600 p-[1px] shadow-lg shadow-cyan-500/25 shrink-0 group-hover:scale-105 transition-transform overflow-hidden">
                    <div className="w-full h-full bg-white/90 dark:bg-slate-950/80 rounded-2xl flex items-center justify-center overflow-hidden">
                      {brandLogo ? (
                        <img src={brandLogo} alt={businessName} className="w-full h-full object-contain p-1 rounded-xl" />
                      ) : (
                        <Tv className="w-5 h-5 text-cyan-500 dark:text-cyan-300 stroke-[2.2]" />
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-black tracking-tight text-slate-900 dark:text-[#F8FAFC] truncate" title={businessName}>
                        {businessName}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 dark:text-[#94A3B8] font-mono tracking-wide truncate">
                      Telecom &amp; ISP Ops
                    </span>
                  </div>
                </Link>

                <Tooltip content="Collapse sidebar" side="right">
                  <button
                    type="button"
                    onClick={() => setCollapsed(true)}
                    className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 transition cursor-pointer"
                    aria-label="Collapse sidebar"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </Tooltip>
              </div>
            )}
          </div>

          {/* Grouped Navigation Links with Sub-menus */}
          <div className={`flex-1 space-y-3 pr-1 ${collapsed ? 'overflow-visible' : 'overflow-y-auto'}`}>
            {navGroups.map((group) => (
              <div key={group.group} className="space-y-1">
                {!collapsed && (
                  <div className="px-3 text-[10px] font-bold tracking-widest text-slate-500 dark:text-[#94A3B8]/80 uppercase">
                    {group.group}
                  </div>
                )}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const hasSub = Boolean(item.subItems && item.subItems.length > 0);
                  const isExpanded = expandedItems[item.label] ?? false;

                  if (collapsed) {
                    if (hasSub) {
                      return (
                        <div key={item.label} className="group relative">
                          <Link
                            href={item.href}
                            className={`flex items-center justify-center w-full py-2.5 rounded-2xl text-xs font-semibold transition-all ${
                              item.active
                                ? 'glass-pill-active'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10'
                            }`}
                          >
                            <Icon className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${item.active ? 'text-white' : 'text-slate-500 dark:text-slate-400'}`} />
                          </Link>

                          {/* Interactive Flyout Popover Menu */}
                          <div className="invisible group-hover:visible opacity-0 group-hover:opacity-100 transition-all duration-150 absolute left-full top-0 ml-3 z-50 w-60 rounded-2xl p-2.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl border border-slate-200/90 dark:border-white/15 shadow-2xl shadow-black/40 pointer-events-none group-hover:pointer-events-auto before:content-[''] before:absolute before:-left-4 before:top-0 before:w-4 before:h-full">
                            {/* Flyout Header */}
                            <div className="px-2 py-1.5 mb-2 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
                              <Link
                                href={item.href}
                                className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2 hover:text-cyan-500 dark:hover:text-cyan-300 transition"
                              >
                                <div className="w-6 h-6 rounded-lg bg-cyan-500/10 dark:bg-cyan-500/20 flex items-center justify-center">
                                  <Icon className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-300" />
                                </div>
                                <span>{item.label}</span>
                              </Link>
                              {item.badge && (
                                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
                                  {item.badge}
                                </span>
                              )}
                            </div>

                            {/* Interactive Sub-items List (Selectable & Clickable) */}
                            <div className="flex flex-col gap-1">
                              {item.subItems?.map((s) => {
                                const SubIcon = s.icon;
                                return (
                                  <Link
                                    key={s.label}
                                    href={s.href}
                                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all group/sub ${
                                      s.active
                                        ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30 font-bold'
                                        : 'text-slate-700 dark:text-slate-300 hover:text-cyan-600 dark:hover:text-white hover:bg-slate-100/90 dark:hover:bg-white/10'
                                    }`}
                                  >
                                    {SubIcon && (
                                      <SubIcon className="w-3.5 h-3.5 shrink-0 opacity-75 group-hover/sub:opacity-100 group-hover/sub:scale-110 group-hover/sub:text-cyan-400 transition" />
                                    )}
                                    <span className="truncate">{s.label}</span>
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      );
                    }

                    // For items without subItems (Dashboard, Reports, Services, Notifications, Settings)
                    return (
                      <Tooltip key={item.label} side="right" content={item.label}>
                        <Link
                          href={item.href}
                          className={`flex items-center justify-center w-full py-2.5 rounded-2xl text-xs font-semibold transition-all group ${
                            item.active
                              ? 'glass-pill-active'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10'
                          }`}
                        >
                          <Icon className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${item.active ? 'text-white' : 'text-slate-500 dark:text-slate-400'}`} />
                        </Link>
                      </Tooltip>
                    );
                  }

                  return (
                    <div key={item.label} className="space-y-1">
                      {/* Main Item Row: dropdown trigger when item has subItems, navigation link otherwise */}
                      {hasSub ? (
                        <button
                          type="button"
                          onClick={(e) => toggleExpand(item.label, e)}
                          aria-expanded={isExpanded}
                          className={`w-full flex items-center gap-3 px-3 py-2 rounded-2xl text-xs font-semibold transition-all group cursor-pointer ${
                            item.active
                              ? 'glass-pill-active'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10'
                          }`}
                        >
                          <Icon className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${item.active ? 'text-white' : 'text-slate-500 dark:text-slate-400'}`} />
                          <span className="flex-1 truncate text-left">{item.label}</span>
                          {item.badge && (
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                item.active
                                  ? 'bg-white/20 text-white'
                                  : 'bg-cyan-500/10 text-cyan-600 dark:bg-white/10 dark:text-cyan-300 border border-cyan-500/20 dark:border-white/10'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                          <ChevronDown
                            className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                              isExpanded
                                ? item.active
                                  ? 'rotate-180 text-white'
                                  : 'rotate-180 text-cyan-400'
                                : item.active
                                ? 'text-white/80'
                                : 'text-slate-400'
                            }`}
                          />
                        </button>
                      ) : (
                        <Link
                          href={item.href}
                          className={`w-full flex items-center gap-3 px-3 py-2 rounded-2xl text-xs font-semibold transition-all group ${
                            item.active
                              ? 'glass-pill-active'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/10'
                          }`}
                        >
                          <Icon className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${item.active ? 'text-white' : 'text-slate-500 dark:text-slate-400'}`} />
                          <span className="flex-1 truncate">{item.label}</span>
                          {item.badge && (
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                item.active
                                  ? 'bg-white/20 text-white'
                                  : 'bg-cyan-500/10 text-cyan-600 dark:bg-white/10 dark:text-cyan-300 border border-cyan-500/20 dark:border-white/10'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </Link>
                      )}

                      {/* Nested Sub-items (List & Create) */}
                      {hasSub && isExpanded && (
                        <div className="ml-5 pl-3 border-l border-slate-300/60 dark:border-white/15 space-y-1 my-1 animate-in fade-in-0 duration-150">
                          {item.subItems?.map((sub) => {
                            const SubIcon = sub.icon;
                            return (
                              <Link
                                key={sub.label}
                                href={sub.href}
                                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition group ${
                                  sub.active
                                    ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/5'
                                }`}
                              >
                                {SubIcon && <SubIcon className="w-3.5 h-3.5 shrink-0 opacity-75 group-hover:opacity-100 group-hover:scale-110 transition" />}
                                <span className="truncate">{sub.label}</span>
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Sidebar Footer User Card */}
          <div className="pt-3 mt-1 border-t border-slate-200/80 dark:border-white/10 shrink-0">
            <div
              className={`flex items-center gap-2.5 p-2 rounded-2xl bg-slate-200/40 dark:bg-white/[0.04] border border-slate-300/60 dark:border-white/10 ${
                collapsed ? 'justify-center' : ''
              }`}
            >
              {user?.role === UserRole.SUPER_ADMIN ? (
                <Tooltip
                  side={collapsed ? 'right' : 'top'}
                  content="Open Super Admin Profile & Credentials"
                >
                  <Link
                    href="/profile"
                    className={`flex items-center gap-2.5 min-w-0 group rounded-xl transition ${
                      collapsed ? 'justify-center' : 'flex-1 hover:bg-slate-200/50 dark:hover:bg-white/5 p-0.5 -m-0.5'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 text-white font-black text-xs flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
                        {user?.name?.slice(0, 2).toUpperCase() || 'SA'}
                      </div>
                      <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-slate-950" />
                    </div>
                    {!collapsed && (
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC] truncate group-hover:text-cyan-600 dark:group-hover:text-cyan-300 transition">
                          {user?.name || 'Super Admin'}
                        </div>
                        <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-semibold truncate flex items-center gap-1">
                          <span>{user.role}</span>
                          <span className="text-slate-400">·</span>
                          <span className="underline decoration-dotted">Edit Profile</span>
                        </div>
                      </div>
                    )}
                  </Link>
                </Tooltip>
              ) : (
                <>
                  <div className="relative shrink-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 text-white font-black text-xs flex items-center justify-center shadow-md">
                      {user?.name?.slice(0, 2).toUpperCase() || 'OP'}
                    </div>
                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-slate-950" />
                  </div>
                  {!collapsed && (
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC] truncate">
                        {user?.name || 'Operator'}
                      </div>
                      <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-semibold truncate flex items-center gap-1">
                        <span>{user?.role || 'ADMIN'}</span>
                      </div>
                    </div>
                  )}
                </>
              )}
              {!collapsed && (
                <Tooltip content="Sign out of operator session">
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="p-1.5 text-slate-400 hover:text-rose-500 transition cursor-pointer rounded-lg hover:bg-slate-200/60 dark:hover:bg-white/5 shrink-0"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </Tooltip>
              )}
            </div>
          </div>
        </aside>

        {/* Main Floating Glass Island - SCROLLABLE CONTENT VIEWPORT */}
        <div className="flex-1 h-full flex flex-col min-w-0 relative z-10 overflow-hidden">
          {/* Floating Top Bar (Fixed at top of content area) */}
          <header className="h-14 sm:h-16 shrink-0 px-3 sm:px-6 rounded-2xl sm:rounded-3xl glass-panel shadow-lg flex items-center justify-between gap-2 sm:gap-4 mb-3">
            {/* Left: Mobile Brand & Search Bar */}
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              {/* Mobile-only Brand Pill */}
              <Link
                href={user?.role === UserRole.COLLECTION_AGENT ? '/agent' : '/'}
                className="flex md:hidden items-center gap-2 shrink-0 group min-w-0 max-w-[160px]"
              >
                <div className="flex items-center justify-center w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-500 via-teal-500 to-indigo-600 p-[1px] shadow-md shadow-cyan-500/20 overflow-hidden shrink-0">
                  <div className="w-full h-full bg-white dark:bg-slate-950 rounded-xl flex items-center justify-center overflow-hidden">
                    {brandLogo ? (
                      <img src={brandLogo} alt={businessName} className="w-full h-full object-contain p-0.5 rounded-lg" />
                    ) : (
                      <Tv className="w-4 h-4 text-cyan-500 dark:text-cyan-300 stroke-[2.2]" />
                    )}
                  </div>
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-black tracking-tight text-slate-900 dark:text-[#F8FAFC] truncate" title={businessName}>
                    {businessName}
                  </span>
                  <span className="text-[9px] text-cyan-600 dark:text-cyan-400 font-mono font-bold leading-none">
                    Telecom &amp; ISP
                  </span>
                </div>
              </Link>

              {/* Search Bar - Responsive */}
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 w-3.5 sm:w-4 h-3.5 sm:h-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search clients, code, boxes..."
                  className="w-full pl-9 sm:pl-10 pr-8 sm:pr-10 py-1.5 sm:py-2 rounded-full bg-white/60 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-400 dark:placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-cyan-400/40 transition"
                />
                <Tooltip content="Press Enter to filter clients across the system">
                  <span className="hidden sm:inline-block absolute right-3 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded text-[9px] font-mono bg-slate-200/60 dark:bg-white/10 text-slate-500 dark:text-slate-400 cursor-help">
                    ↵
                  </span>
                </Tooltip>
              </div>
            </div>

            {/* Right Header Action Items */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              {/* Replica Set Live Indicator */}
              <Tooltip content="MongoDB replica set 'rs0' connected with multi-document ACID transactions">
                <div className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full glass-pill text-xs font-semibold text-emerald-600 dark:text-emerald-400 cursor-help">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span>Replica Set Live</span>
                </div>
              </Tooltip>

              {/* Mobile-only Live Indicator */}
              <div className="lg:hidden flex items-center p-1.5 rounded-full glass-pill" title="Replica Set Live">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
              </div>

              {/* Install PWA App Button */}
              <InstallPwaButton />

              {/* Interactive Notification Bell Popover */}
              <div className="relative" ref={notifRef}>
                <Tooltip
                  content={
                    notifOpen
                      ? ''
                      : unreadNotifCount > 0
                      ? `${unreadNotifCount} unread system alerts`
                      : 'System alerts & real-time telemetry'
                  }
                >
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen(!notifOpen);
                      if (!notifOpen) void fetchHeaderNotifications();
                    }}
                    className={`p-2 rounded-full glass-pill transition cursor-pointer relative ${
                      notifOpen
                        ? 'bg-cyan-500/20 text-cyan-500 border-cyan-500/40 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                    title={notifOpen ? undefined : 'Toggle System Notifications'}
                  >
                    <Bell className="w-4 h-4" />
                    {unreadNotifCount > 0 ? (
                      <span className="absolute -top-1 -right-1 px-1.5 py-0.2 min-w-4.5 h-4.5 rounded-full bg-rose-500 text-white font-mono text-[9px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-slate-900 animate-pulse">
                        {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                      </span>
                    ) : (
                      <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-cyan-400" />
                    )}
                  </button>
                </Tooltip>

                {/* Dropdown Popover */}
                {notifOpen && (
                  <div className="absolute right-0 mt-2.5 w-80 sm:w-96 rounded-3xl glass-panel shadow-2xl border border-slate-300/80 dark:border-white/15 p-4 space-y-3 z-50 animate-in fade-in-0 zoom-in-95 duration-150 backdrop-blur-2xl bg-white/95 dark:bg-slate-950/95">
                    {/* Popover Header */}
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-white/10">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-xl glass-icon-circle flex items-center justify-center text-cyan-500 shrink-0">
                          <Bell className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-black tracking-tight text-slate-900 dark:text-white truncate">
                          System Alerts
                        </span>
                        {unreadNotifCount > 0 && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/20 shrink-0">
                            {unreadNotifCount} new
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {unreadNotifCount > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleQuickMarkAllAsRead()}
                            className="px-2 py-1 rounded-lg text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:text-cyan-500 hover:bg-slate-200/60 dark:hover:bg-white/5 transition cursor-pointer flex items-center gap-1"
                            title="Mark all alerts as read"
                          >
                            <CheckCheck className="w-3 h-3 text-emerald-500" />
                            <span>Mark read</span>
                          </button>
                        )}
                        {headerNotifs.length > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleClearDropdownOnly()}
                            className="px-2 py-1 rounded-lg text-[10px] font-semibold text-slate-500 dark:text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition cursor-pointer flex items-center gap-1"
                            title="Clear alerts from this dropdown only (keeps full history in Notification Center)"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Clear</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Popover Notification Items List */}
                    <div className="space-y-2 max-h-80 overflow-y-auto pr-1 custom-scrollbar">
                      {headerNotifs.length === 0 ? (
                        <div className="py-8 text-center text-slate-400 space-y-1">
                          <Bell className="w-6 h-6 mx-auto opacity-40 text-cyan-500" />
                          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                            All caught up
                          </p>
                          <p className="text-[10px] max-w-[230px] mx-auto">
                            New live alerts appear here automatically. Full log is preserved in Notification Center.
                          </p>
                        </div>
                      ) : (
                        headerNotifs.map((n) => {
                          const badgeMap: Record<string, { label: string; cls: string }> = {
                            MULTI_MONTH_OVERDUE: {
                              label: 'CRITICAL OVERDUE',
                              cls: 'bg-rose-500/20 text-rose-600 dark:text-rose-400',
                            },
                            SUSPENSION: {
                              label: 'SUSPENDED',
                              cls: 'bg-amber-500/20 text-amber-600 dark:text-amber-400',
                            },
                            REINSTATEMENT: {
                              label: 'REACTIVATED',
                              cls: 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400',
                            },
                            MONTHLY_DUE_UNPAID: {
                              label: 'DUE UNPAID',
                              cls: 'bg-cyan-500/20 text-cyan-600 dark:text-cyan-400',
                            },
                            OVERDUE: {
                              label: 'OVERDUE',
                              cls: 'bg-amber-500/20 text-amber-600 dark:text-amber-400',
                            },
                            AGENT_LOGIN: {
                              label: 'AGENT LOGIN',
                              cls: 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300',
                            },
                            AGENT_LOGOUT: {
                              label: 'AGENT LOGOUT',
                              cls: 'bg-slate-500/20 text-slate-600 dark:text-slate-300',
                            },
                            WALLET_CREDIT: {
                              label: 'WALLET CREDIT',
                              cls: 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300',
                            },
                            COLLECTION_EDIT_REQUEST: {
                              label: 'EDIT REQUEST',
                              cls: 'bg-amber-500/20 text-amber-600 dark:text-amber-300',
                            },
                            MONTH_END_PENDING: {
                              label: 'MONTH-END ALERT',
                              cls: 'bg-rose-500/20 text-rose-600 dark:text-rose-300',
                            },
                          };
                          const badgeInfo = badgeMap[n.type] || {
                            label: n.type === 'BACKUP_SUCCESS' || n.type === 'BACKUP_FAILURE' ? 'BACKUP' : 'SYSTEM',
                            cls: 'bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-300',
                          };

                          return (
                            <div
                              key={n._id}
                              onClick={() => void handleQuickMarkAsRead(n._id)}
                              className={`p-2.5 rounded-2xl border transition cursor-pointer text-left space-y-1 group/item ${
                                !n.read
                                  ? 'bg-cyan-500/5 dark:bg-cyan-500/10 border-cyan-500/30'
                                  : 'bg-slate-100/60 dark:bg-white/[0.02] border-slate-200/80 dark:border-white/5 hover:border-slate-300'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span
                                  className={`text-[9px] font-mono uppercase tracking-wider font-bold px-1.5 py-0.2 rounded ${badgeInfo.cls}`}
                                >
                                  {badgeInfo.label}
                                </span>

                                <div className="flex items-center gap-1.5">
                                  <span className="text-[9px] text-slate-400 font-mono">
                                    {new Date(n.createdAt).toLocaleDateString('en-IN', {
                                      day: 'numeric',
                                      month: 'short',
                                    })}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => void handleDismissDropdownItem(n._id, n.read, e)}
                                    className="p-0.5 rounded text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 opacity-70 sm:opacity-0 sm:group-hover/item:opacity-100 transition cursor-pointer"
                                    title="Remove from dropdown"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>

                              <p className="text-[11px] font-bold text-slate-900 dark:text-slate-100 leading-snug truncate">
                                {n.title}
                              </p>

                              <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                                {n.message}
                              </p>

                              {n.metadata?.clientId && (
                                <div className="pt-1 flex items-center justify-between">
                                  <Link
                                    href={`/clients/${n.metadata.clientId}`}
                                    onClick={() => setNotifOpen(false)}
                                    className="text-[10px] font-bold text-cyan-600 dark:text-cyan-400 hover:underline flex items-center gap-0.5"
                                  >
                                    <span>View Client Profile</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </Link>
                                  {n.metadata.clientCode && (
                                    <span className="text-[9px] font-mono text-slate-400">
                                      {n.metadata.clientCode}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Popover Footer */}
                    <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 text-center">
                      <Link
                        href="/notifications"
                        onClick={() => setNotifOpen(false)}
                        className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500 text-cyan-600 dark:text-cyan-400 hover:text-white transition font-bold text-xs"
                      >
                        <span>Open Full Notification Center</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {/* Theme Toggle (Dark & Light) */}
              <ThemeToggle />
            </div>
          </header>

          {/* Scrollable Content Viewport - INDEPENDENT SCROLL WITH SAFE BOTTOM PADDING */}
          <main className="flex-1 overflow-y-auto px-1 sm:px-2 pb-28 sm:pb-32 md:pb-6 custom-scrollbar">
            {children}
          </main>

          {/* Mobile Navigation Drawer - Futuristic Glass Bottom Sheet (Triggered exclusively from Bottom Nav) */}
          {mobileMenuOpen && (
            <div
              className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-md animate-fade-in"
              onClick={() => setMobileMenuOpen(false)}
            >
              <div
                className="rounded-t-[2.5rem] glass-panel bg-white/95 dark:bg-slate-950/95 border-t border-slate-200/80 dark:border-white/20 p-5 sm:p-6 space-y-4 shadow-2xl max-h-[82vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Drag Handle Bar */}
                <div className="w-12 h-1.5 rounded-full bg-slate-400/40 dark:bg-white/20 mx-auto" />

                {/* Drawer Header */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-white/10">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-cyan-500 via-teal-500 to-indigo-600 p-[1px] shadow-md overflow-hidden shrink-0">
                      <div className="w-full h-full bg-white dark:bg-slate-950 rounded-2xl flex items-center justify-center overflow-hidden">
                        {brandLogo ? (
                          <img src={brandLogo} alt={businessName} className="w-full h-full object-contain p-0.5 rounded-xl" />
                        ) : (
                          <Tv className="w-4 h-4 text-cyan-500 dark:text-cyan-300 stroke-[2.2]" />
                        )}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-black text-slate-900 dark:text-[#F8FAFC] truncate">{businessName}</h3>
                      <p className="text-[10px] text-slate-500 dark:text-[#94A3B8]">Platform Navigation &amp; Operations</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="p-2 rounded-full glass-pill text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    title="Close Menu"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Quick 1-Tap Shortcuts */}
                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href="/clients/new"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300 text-xs font-bold transition shadow-sm"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ New Client</span>
                  </Link>

                  <Link
                    href="/users/new"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-xs font-bold transition shadow-sm"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ New Staff</span>
                  </Link>
                </div>

                {/* Navigation Modules & Sub-items with High Contrast */}
                <div className="space-y-3 pt-1">
                  {navGroups.map((group) => (
                    <div key={group.group} className="space-y-1.5">
                      <div className="px-1 text-[10px] font-bold tracking-widest text-slate-400 dark:text-[#94A3B8] uppercase">
                        {group.group}
                      </div>

                      <div className="space-y-1.5">
                        {group.items.map((item) => {
                          const Icon = item.icon;
                          const hasSub = Boolean(item.subItems && item.subItems.length > 0);
                          const isExpanded = expandedItems[item.label] ?? false;

                          return (
                            <div key={item.label} className="space-y-1">
                              {hasSub ? (
                                <button
                                  type="button"
                                  onClick={(e) => toggleExpand(item.label, e)}
                                  aria-expanded={isExpanded}
                                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold transition cursor-pointer ${
                                    item.active
                                      ? 'glass-pill-active'
                                      : 'bg-slate-100/70 dark:bg-white/[0.04] text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-200/80 dark:hover:bg-white/10 border border-slate-200/80 dark:border-white/10'
                                  }`}
                                >
                                  <Icon className={`w-4 h-4 shrink-0 ${item.active ? 'text-white' : 'text-cyan-500'}`} />
                                  <span className="flex-1 text-left">{item.label}</span>
                                  {item.badge && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
                                      {item.badge}
                                    </span>
                                  )}
                                  <ChevronDown
                                    className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                                      isExpanded
                                        ? item.active
                                          ? 'rotate-180 text-white'
                                          : 'rotate-180 text-cyan-500'
                                        : item.active
                                        ? 'text-white/80'
                                        : 'text-slate-400'
                                    }`}
                                  />
                                </button>
                              ) : (
                                <Link
                                  href={item.href}
                                  onClick={() => setMobileMenuOpen(false)}
                                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold transition ${
                                    item.active
                                      ? 'glass-pill-active'
                                      : 'bg-slate-100/70 dark:bg-white/[0.04] text-slate-800 dark:text-[#F8FAFC] hover:bg-slate-200/80 dark:hover:bg-white/10 border border-slate-200/80 dark:border-white/10'
                                  }`}
                                >
                                  <Icon className={`w-4 h-4 shrink-0 ${item.active ? 'text-white' : 'text-cyan-500'}`} />
                                  <span className="flex-1">{item.label}</span>
                                  {item.badge && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
                                      {item.badge}
                                    </span>
                                  )}
                                </Link>
                              )}

                              {/* Sub-items (Client Directory, Add Client, Staff Directory, Add Staff Member) */}
                              {hasSub && isExpanded && (
                                <div className="grid grid-cols-2 gap-1.5 pl-3 animate-in fade-in-0 duration-150">
                                  {item.subItems!.map((sub) => {
                                    const SubIcon = sub.icon;
                                    return (
                                      <Link
                                        key={sub.label}
                                        href={sub.href}
                                        onClick={() => setMobileMenuOpen(false)}
                                        className={`flex items-center gap-2 px-3 py-2 rounded-xl text-[11px] font-semibold border transition ${
                                          sub.active
                                            ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/40 font-bold'
                                            : 'bg-white/60 dark:bg-white/[0.02] text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white border-slate-200/60 dark:border-white/5'
                                        }`}
                                      >
                                        {SubIcon && <SubIcon className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400 shrink-0" />}
                                        <span className="truncate">{sub.label}</span>
                                      </Link>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {/* User & Logout Bar */}
                <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-2">
                  {user?.role === UserRole.SUPER_ADMIN ? (
                    <Link
                      href="/profile"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 p-1.5 -m-1.5 rounded-2xl hover:bg-slate-200/60 dark:hover:bg-white/5 transition"
                    >
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                        {user?.name?.slice(0, 2).toUpperCase() || 'SA'}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {user?.name || 'Super Admin'}
                        </div>
                        <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-semibold truncate">
                          {user.role} · Tap to edit profile &amp; password
                        </div>
                      </div>
                    </Link>
                  ) : (
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                        {user?.name?.slice(0, 2).toUpperCase() || 'OP'}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {user?.name || 'Operator'}
                        </div>
                        <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-semibold truncate">
                          {user?.role || 'ADMIN'}
                        </div>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void logout();
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-xs font-bold hover:bg-rose-500/25 transition cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Mobile Sticky Floating Bottom Nav (< md) */}
          <nav className="md:hidden fixed bottom-3 left-3 right-3 z-40 h-16 rounded-2xl glass-panel flex items-center justify-around px-1 shadow-2xl backdrop-blur-xl border border-white/20 dark:border-white/10">
            {user?.role === UserRole.COLLECTION_AGENT ? (
              <>
                <Link
                  href="/agent"
                  className={`flex flex-col items-center gap-1 text-[10px] font-semibold transition px-2 py-1 rounded-xl ${
                    pathname === '/agent' || pathname === '/'
                      ? 'text-cyan-500 dark:text-cyan-300 font-bold bg-cyan-500/15'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Home className="w-4 h-4" />
                  <span>Home</span>
                </Link>

                <Link
                  href="/clients"
                  className={`flex flex-col items-center gap-1 text-[10px] font-semibold transition px-2 py-1 rounded-xl ${
                    pathname.startsWith('/clients')
                      ? 'text-cyan-500 dark:text-cyan-300 font-bold bg-cyan-500/15'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Clients</span>
                </Link>

                <Link
                  href="/notifications"
                  className={`relative flex flex-col items-center gap-1 text-[10px] font-semibold transition px-2 py-1 rounded-xl ${
                    pathname.startsWith('/notifications')
                      ? 'text-cyan-500 dark:text-cyan-300 font-bold bg-cyan-500/15'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <div className="relative">
                    <Bell className="w-4 h-4" />
                    {unreadNotifCount > 0 && (
                      <span className="absolute -top-1 -right-1.5 w-3 h-3 bg-rose-500 text-white rounded-full text-[8px] font-black flex items-center justify-center">
                        {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                      </span>
                    )}
                  </div>
                  <span>Alerts</span>
                </Link>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className={`flex flex-col items-center gap-1 text-[10px] font-semibold transition cursor-pointer px-2 py-1 rounded-xl ${
                    mobileMenuOpen
                      ? 'text-indigo-500 dark:text-indigo-300 font-bold bg-indigo-500/20 ring-1 ring-indigo-500/40'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Menu className="w-4 h-4" />
                  <span>Menu</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/"
                  className={`flex flex-col items-center gap-1 text-[10px] font-semibold transition px-2 py-1 rounded-xl ${
                    pathname === '/'
                      ? 'text-cyan-500 dark:text-cyan-300 font-bold bg-cyan-500/15'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Dashboard</span>
                </Link>

                <Link
                  href="/clients"
                  className={`flex flex-col items-center gap-1 text-[10px] font-semibold transition px-2 py-1 rounded-xl ${
                    pathname.startsWith('/clients')
                      ? 'text-cyan-500 dark:text-cyan-300 font-bold bg-cyan-500/15'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Clients</span>
                </Link>

                <Link
                  href="/reports"
                  className={`flex flex-col items-center gap-1 text-[10px] font-semibold transition px-2 py-1 rounded-xl ${
                    pathname.startsWith('/reports')
                      ? 'text-cyan-500 dark:text-cyan-300 font-bold bg-cyan-500/15'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Reports</span>
                </Link>

                <Link
                  href="/services"
                  className={`flex flex-col items-center gap-1 text-[10px] font-semibold transition px-2 py-1 rounded-xl ${
                    pathname.startsWith('/services')
                      ? 'text-cyan-500 dark:text-cyan-300 font-bold bg-cyan-500/15'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  <span>Services</span>
                </Link>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                  className={`flex flex-col items-center gap-1 text-[10px] font-semibold transition cursor-pointer px-2 py-1 rounded-xl ${
                    mobileMenuOpen || pathname.startsWith('/users') || pathname.startsWith('/settings') || pathname.startsWith('/profile')
                      ? 'text-indigo-500 dark:text-indigo-300 font-bold bg-indigo-500/20 ring-1 ring-indigo-500/40'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Menu className="w-4 h-4" />
                  <span>Menu</span>
                </button>
              </>
            )}
          </nav>
        </div>
      </div>
    </TooltipProvider>
  );
}
