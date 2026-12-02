'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { useBrand } from '@/lib/brand-context';
import { apiClient, tokenManager } from '@/lib/api-client';
import { AppShell } from '@/components/AppShell';
import {
  UserRole,
  ProrationMode,
  renderWhatsAppReminderMessage,
  DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
  DEFAULT_WHATSAPP_CABLE_TEMPLATE,
  DEFAULT_WHATSAPP_INTERNET_TEMPLATE,
  DEFAULT_WHATSAPP_BOTH_TEMPLATE,
  DEFAULT_NOTIFICATION_SETTINGS,
  type NotificationSettingsConfig,
  type NotificationToneId,
  ReminderTemplatesConfig,
} from '@cabledesk/shared';
import {
  NOTIFICATION_TONE_OPTIONS,
  playNotificationTone,
} from '@/lib/notification-sound';
import { toast } from 'sonner';
import {
  Settings,
  Building,
  Calendar,
  Clock,
  Shield,
  MessageSquare,
  Save,
  RefreshCw,
  CheckCircle2,
  Database,
  Lock,
  FileText,
  Loader2,
  Sparkles,
  Tv,
  Globe,
  Layers,
  HelpCircle,
  HardDrive,
  Download,
  FolderArchive,
  Server,
  Activity,
  ArrowUpRight,
  Cloud,
  CloudUpload,
  Copy,
  ExternalLink,
  Check,
  Upload,
  Trash2,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  Bell,
  Volume2,
  VolumeX,
  Play,
  Send,
  UserCheck,
  Wallet,
} from 'lucide-react';

type SettingsCategoryId = 'branding' | 'billing' | 'notifications' | 'alerts' | 'storage' | 'backups';

interface SettingsCategoryMeta {
  id: SettingsCategoryId;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SETTINGS_CATEGORIES: SettingsCategoryMeta[] = [
  {
    id: 'branding',
    label: 'Branding & Locale',
    shortLabel: 'Branding',
    subtitle: 'Logo, business name, timezone & receipt note',
    icon: Building,
  },
  {
    id: 'billing',
    label: 'Billing & Rules',
    shortLabel: 'Billing',
    subtitle: 'Cycle days, grace period, proration & wallet',
    icon: Calendar,
  },
  {
    id: 'notifications',
    label: 'Message Templates',
    shortLabel: 'Templates',
    subtitle: 'WhatsApp & SMS reminders with live preview',
    icon: MessageSquare,
  },
  {
    id: 'alerts',
    label: 'Notifications & Audio',
    shortLabel: 'Alerts',
    subtitle: 'Dashboard/system toggles, tones & event triggers',
    icon: Bell,
  },
  {
    id: 'storage',
    label: 'Database & Storage',
    shortLabel: 'Database',
    subtitle: 'Replica set health, disk usage & indexes',
    icon: Database,
  },
  {
    id: 'backups',
    label: 'Backups & Cloud Vault',
    shortLabel: 'Backups',
    subtitle: 'Auto/manual snapshots, retention & Google Drive',
    icon: CloudUpload,
  },
];

interface CollectionStorageInfoData {
  name: string;
  documents: number;
  dataSizeBytes: number;
  storageSizeBytes: number;
  indexSizeBytes: number;
  totalSizeBytes: number;
}

interface DatabaseStatsData {
  database: string;
  status: string;
  replicaSet: string;
  hostingProvider?: 'ATLAS' | 'SELF_HOSTED';
  latencyMs?: number;
  collections: number;
  documents: number;
  indexes: number;
  avgDocumentSizeBytes: number;

  dataSizeBytes: number;
  dataSizeMB: number;
  dataSizeGB: number;

  storageSizeBytes: number;
  storageSizeMB: number;
  storageSizeGB: number;

  indexSizeBytes: number;
  indexSizeMB: number;
  indexSizeGB: number;

  totalSizeBytes: number;
  totalSizeMB: number;
  totalSizeGB: number;

  quotaSource?: 'atlas_cluster_quota' | 'mongodb_server_disk';
  quotaTotalBytes?: number;
  quotaUsedBytes?: number;
  quotaFreeBytes?: number;
  quotaUsagePercent?: number;

  fsTotalBytes: number;
  fsTotalMB: number;
  fsTotalGB: number;

  fsUsedBytes: number;
  fsUsedMB: number;
  fsUsedGB: number;

  fsFreeBytes: number;
  fsFreeMB: number;
  fsFreeGB: number;

  diskUsagePercent: number;
  databaseDiskPercent: number;

  collectionsBreakdown?: CollectionStorageInfoData[];
}

function formatStorageBytes(
  bytes: number | undefined | null,
  mode: 'AUTO' | 'MB' | 'GB' = 'AUTO'
): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) return '--';
  const safe = Math.max(0, bytes);

  if (mode === 'MB') {
    return `${(safe / (1024 * 1024)).toLocaleString('en-IN', { maximumFractionDigits: 2 })} MB`;
  }
  if (mode === 'GB') {
    const gb = safe / (1024 * 1024 * 1024);
    return `${gb.toLocaleString('en-IN', { maximumFractionDigits: gb >= 1 ? 2 : 4 })} GB`;
  }

  // AUTO smart scaling: B -> KB -> MB -> GB (only switches to GB once >= 1 GB)
  if (safe < 1024) {
    return `${safe} B`;
  }
  if (safe < 1024 * 1024) {
    return `${(safe / 1024).toFixed(2)} KB`;
  }
  if (safe < 1024 * 1024 * 1024) {
    return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(safe / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface BackupRecordData {
  filename: string;
  triggerType?: 'auto' | 'manual' | 'legacy';
  sizeBytes: number;
  sizeMB: number;
  createdAt: string;
  isLatest: boolean;
  localAvailable?: boolean;
  documentCount?: number;
  collectionsCount?: number;
  driveFileId?: string;
  driveWebViewLink?: string;
  driveUploaded?: boolean;
}

interface BackupStatusData {
  backupIntervalMonths: number;
  retentionCopies: number;
  lastBackupAt: string | null;
  nextBackupDate: string;
  daysUntilNextBackup: number;
  driveBackupEnabled: boolean;
  authMode?: 'service_account' | 'oauth2' | 'none';
  googleDriveEnabled?: boolean;
  googleDriveFolderId?: string;
  googleDriveEmail?: string;
  serviceAccountEmail?: string;
  deleteLocalAfterDriveUpload?: boolean;
  totalBackupSizeBytes: number;
  totalBackupSizeMB: number;
  backups: BackupRecordData[];
}

interface SettingsData {
  businessName: string;
  logo?: string;
  currency: string;
  locale: string;
  timezone: string;
  billingDay: number;
  dueDay: number;
  graceDays: number;
  autoApplyWallet: boolean;
  pauseBillingOnSuspension: boolean;
  prorationMode: ProrationMode;
  receiptFooter: string;
  reminderTemplates: {
    whatsapp?: string;
    whatsappCable?: string;
    whatsappInternet?: string;
    whatsappBoth?: string;
    sms?: string;
    email?: string;
  };
  backupIntervalMonths: number;
  retentionCopies: number;
  lastBackupAt?: string;
  googleDriveEnabled?: boolean;
  googleDriveFolderId?: string;
  googleDriveEmail?: string;
  deleteLocalAfterDriveUpload?: boolean;
  notificationsConfig?: Partial<NotificationSettingsConfig>;
}

export default function SettingsPage() {
  const router = useRouter();
  const { user, isLoading: isAuthLoading } = useAuth();
  const { setBrand } = useBrand();

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Form states
  const [businessName, setBusinessName] = useState('Digital Cable Vision');
  const [logo, setLogo] = useState('');
  const [currency, setCurrency] = useState('INR');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [locale, setLocale] = useState('en-IN');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [billingDay, setBillingDay] = useState(1);
  const [dueDay, setDueDay] = useState(10);
  const [graceDays, setGraceDays] = useState(5);
  const [autoApplyWallet, setAutoApplyWallet] = useState(true);
  const [pauseBillingOnSuspension, setPauseBillingOnSuspension] = useState(true);
  const [prorationMode, setProrationMode] = useState<ProrationMode>(ProrationMode.FULL_MONTH);
  const [receiptFooter, setReceiptFooter] = useState('Thank you for choosing our services!');
  
  // WhatsApp Multi-Service Reminder Templates
  const [whatsappTemplate, setWhatsappTemplate] = useState('');
  const [whatsappCableTemplate, setWhatsappCableTemplate] = useState('');
  const [whatsappInternetTemplate, setWhatsappInternetTemplate] = useState('');
  const [whatsappBothTemplate, setWhatsappBothTemplate] = useState('');
  const [activeTemplateTab, setActiveTemplateTab] = useState<'CABLE' | 'INTERNET' | 'BOTH' | 'GENERAL'>('CABLE');

  const [smsTemplate, setSmsTemplate] = useState('');
  const [backupInterval, setBackupInterval] = useState(6);
  const [retentionCopies, setRetentionCopies] = useState(10);

  // Database Storage & Automated Backup Metrics
  const [dbStats, setDbStats] = useState<DatabaseStatsData | null>(null);
  const [backupStatus, setBackupStatus] = useState<BackupStatusData | null>(null);
  const [backupTypeFilter, setBackupTypeFilter] = useState<'all' | 'manual' | 'auto'>('all');
  const [isLoadingDbStats, setIsLoadingDbStats] = useState(false);
  const [isTriggeringBackup, setIsTriggeringBackup] = useState(false);
  const [storageUnitMode, setStorageUnitMode] = useState<'AUTO' | 'MB' | 'GB'>('AUTO');

  // Google Drive Cloud Backup Integration
  const [googleDriveEnabled, setGoogleDriveEnabled] = useState(false);
  const [googleDriveFolderId, setGoogleDriveFolderId] = useState('');
  const [googleDriveEmail, setGoogleDriveEmail] = useState('');
  const [deleteLocalAfterDriveUpload, setDeleteLocalAfterDriveUpload] = useState(false);
  const [isTestingDrive, setIsTestingDrive] = useState(false);
  const [driveTestFeedback, setDriveTestFeedback] = useState<{
    ok: boolean;
    message: string;
    folderName?: string;
  } | null>(null);
  const [copiedServiceEmail, setCopiedServiceEmail] = useState(false);
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>('branding');

  // Notification & Audio Settings
  const [notifConfig, setNotifConfig] = useState<NotificationSettingsConfig>(
    DEFAULT_NOTIFICATION_SETTINGS
  );
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission | 'unsupported'>(
    'default'
  );
  const [isSendingTestNotif, setIsSendingTestNotif] = useState(false);
  const [isScanningMonthEnd, setIsScanningMonthEnd] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if ('Notification' in window) {
        setBrowserPermission(Notification.permission);
      } else {
        setBrowserPermission('unsupported');
      }
    }
  }, []);

  const hasUnsavedDriveChanges = Boolean(
    backupStatus &&
      (googleDriveEnabled !== (backupStatus.googleDriveEnabled ?? false) ||
        googleDriveFolderId.trim() !== (backupStatus.googleDriveFolderId ?? '').trim() ||
        deleteLocalAfterDriveUpload !== (backupStatus.deleteLocalAfterDriveUpload ?? false))
  );

  // Sync optional ?tab= query parameter on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const tab = new URLSearchParams(window.location.search).get('tab') as SettingsCategoryId | null;
      if (tab && SETTINGS_CATEGORIES.some((c) => c.id === tab)) {
        setActiveCategory(tab);
      }
    }
  }, []);

  const handleSelectCategory = (id: SettingsCategoryId) => {
    setActiveCategory(id);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', id);
      window.history.replaceState({}, '', url.toString());
    }
  };

  // SUPER_ADMIN only
  useEffect(() => {
    if (!isAuthLoading && (!user || user.role !== UserRole.SUPER_ADMIN)) {
      router.replace('/');
    }
  }, [user, isAuthLoading, router]);

  const fetchDbMetrics = async () => {
    setIsLoadingDbStats(true);
    try {
      const [statsRes, backupRes] = await Promise.allSettled([
        apiClient<DatabaseStatsData>('/api/v1/database/stats'),
        apiClient<BackupStatusData>('/api/v1/database/backups'),
      ]);
      if (statsRes.status === 'fulfilled' && statsRes.value?.data) {
        setDbStats(statsRes.value.data);
      }
      if (backupRes.status === 'fulfilled' && backupRes.value?.data) {
        setBackupStatus(backupRes.value.data);
      }
    } catch {
      // Non-blocking for general settings
    } finally {
      setIsLoadingDbStats(false);
    }
  };

  const fetchSettings = async () => {
    setIsLoading(true);
    try {
      const res = await apiClient<SettingsData>('/api/v1/settings');
      if (res.success && res.data) {
        const s = res.data;
        setBusinessName(s.businessName || 'Digital Cable Vision');
        setLogo(s.logo || '');
        setCurrency(s.currency || 'INR');
        setLocale(s.locale || 'en-IN');
        setTimezone(s.timezone || 'Asia/Kolkata');
        setBillingDay(s.billingDay ?? 1);
        setDueDay(s.dueDay ?? 10);
        setGraceDays(s.graceDays ?? 5);
        setAutoApplyWallet(s.autoApplyWallet ?? true);
        setPauseBillingOnSuspension(s.pauseBillingOnSuspension ?? true);
        setProrationMode(s.prorationMode || ProrationMode.FULL_MONTH);
        setReceiptFooter(s.receiptFooter || 'Thank you for choosing our services!');
        setWhatsappTemplate(
          s.reminderTemplates?.whatsapp || DEFAULT_WHATSAPP_REMINDER_TEMPLATE
        );
        setWhatsappCableTemplate(
          s.reminderTemplates?.whatsappCable || DEFAULT_WHATSAPP_CABLE_TEMPLATE
        );
        setWhatsappInternetTemplate(
          s.reminderTemplates?.whatsappInternet || DEFAULT_WHATSAPP_INTERNET_TEMPLATE
        );
        setWhatsappBothTemplate(
          s.reminderTemplates?.whatsappBoth || DEFAULT_WHATSAPP_BOTH_TEMPLATE
        );
        setSmsTemplate(
          s.reminderTemplates?.sms ||
            'Bill reminder: {amount} due on {dueDate} for {clientCode}.'
        );
        setBackupInterval(s.backupIntervalMonths ?? 6);
        setRetentionCopies(s.retentionCopies ?? 10);
        setGoogleDriveEnabled(s.googleDriveEnabled ?? false);
        setGoogleDriveFolderId(s.googleDriveFolderId || '');
        setGoogleDriveEmail(s.googleDriveEmail || '');
        setDeleteLocalAfterDriveUpload(s.deleteLocalAfterDriveUpload ?? false);
        setNotifConfig({
          ...DEFAULT_NOTIFICATION_SETTINGS,
          ...(s.notificationsConfig || {}),
        });
      }
    } catch {
      toast.error('Failed to load settings');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (user && user.role === UserRole.SUPER_ADMIN) {
      void fetchSettings();
      void fetchDbMetrics();
    }
  }, [user]);

  const handleTriggerBackup = async () => {
    setIsTriggeringBackup(true);
    try {
      const res = await apiClient<{
        filename: string;
        sizeMB: number;
        documentCount: number;
        driveUploaded?: boolean;
        driveWebViewLink?: string;
        driveError?: string;
      }>('/api/v1/database/backups/create', { method: 'POST' });
      if (res.success && res.data) {
        if (res.data.driveUploaded) {
          toast.success(
            `Backup created (${res.data.sizeMB} MB, ${res.data.documentCount} records) and uploaded to Google Drive!`
          );
        } else if (res.data.driveError) {
          toast.warning(
            `Local backup created (${res.data.sizeMB} MB), but Google Drive upload failed: ${res.data.driveError}`,
            { duration: 7000 }
          );
        } else {
          toast.success(
            `Database backup archive created! (${res.data.sizeMB} MB, ${res.data.documentCount} records)`
          );
        }
        void fetchDbMetrics();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to trigger database backup';
      toast.error(msg);
    } finally {
      setIsTriggeringBackup(false);
    }
  };

  const handleDownloadBackup = async (filename: string) => {
    try {
      const rawBase = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '');
      const baseWithoutV1 = rawBase.endsWith('/api/v1') ? rawBase.slice(0, -7) : rawBase;
      const downloadUrl = `${baseWithoutV1}/api/v1/database/backups/download/${encodeURIComponent(filename)}`;
      const token = tokenManager.getAccessToken();
      const headers = new Headers();
      if (token) headers.set('Authorization', `Bearer ${token}`);

      const response = await fetch(downloadUrl, {
        headers,
        credentials: 'include',
      });
      if (!response.ok) {
        throw new Error(`Download failed (${response.status})`);
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to download backup archive');
    }
  };

  const handleTestDriveConnection = async () => {
    setIsTestingDrive(true);
    setDriveTestFeedback(null);
    try {
      const res = await apiClient<{
        ok: boolean;
        message?: string;
        folderName?: string;
        serviceAccount?: string;
        error?: string;
      }>('/api/v1/database/drive/test', {
        method: 'POST',
        body: JSON.stringify({ folderId: googleDriveFolderId.trim() }),
      });
      if (res.data) {
        setDriveTestFeedback({
          ok: res.data.ok,
          message: res.data.message || (res.data.ok ? 'Connection verified!' : 'Connection test failed'),
          folderName: res.data.folderName,
        });
        if (res.data.ok) {
          toast.success(res.data.message || 'Google Drive verified successfully!');
        } else {
          toast.error(res.data.message || 'Google Drive verification failed.');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to test Google Drive connection';
      setDriveTestFeedback({ ok: false, message: msg });
      toast.error(msg);
    } finally {
      setIsTestingDrive(false);
    }
  };

  const handleCopyServiceEmail = (email: string) => {
    navigator.clipboard.writeText(email);
    setCopiedServiceEmail(true);
    toast.success('Service Account email copied to clipboard!');
    setTimeout(() => setCopiedServiceEmail(false), 2500);
  };

  // Brand logo upload & removal handlers
  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload a valid image file (PNG, JPG, SVG, WebP)');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      toast.error('Image size must be under 2MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (!result) return;

      if (file.type.includes('svg')) {
        setLogo(result);
        toast.success('Brand logo loaded (SVG format)');
        return;
      }

      // Optimize & scale down via canvas for fast storage & loading
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_DIM = 400;
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > MAX_DIM) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          }
        } else {
          if (height > MAX_DIM) {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/png', 0.9);
          setLogo(compressed);
          toast.success('Brand logo loaded & optimized');
        } else {
          setLogo(result);
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setLogo('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    toast.info('Brand logo removed (will use default icon upon saving)');
  };

  // Dynamically compute the upcoming backup date based on current form backupInterval
  const calculatedNextBackupDate = useMemo(() => {
    const base = backupStatus?.lastBackupAt ? new Date(backupStatus.lastBackupAt) : new Date();
    const d = new Date(base);
    d.setMonth(d.getMonth() + (Number(backupInterval) || 6));
    return d;
  }, [backupStatus?.lastBackupAt, backupInterval]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim() || businessName.trim().length < 2) {
      setActiveCategory('branding');
      toast.error('Please enter a valid Business / Brand Name (min 2 characters).');
      return;
    }
    setIsSaving(true);
    try {
      const res = await apiClient<SettingsData>('/api/v1/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          businessName: businessName.trim(),
          logo: logo.trim(),
          currency: 'INR',
          locale: locale.trim(),
          timezone: timezone.trim(),
          billingDay: Number(billingDay),
          dueDay: Number(dueDay),
          graceDays: Number(graceDays),
          autoApplyWallet,
          pauseBillingOnSuspension,
          prorationMode,
          receiptFooter: receiptFooter.trim(),
          reminderTemplates: {
            whatsapp: whatsappTemplate.trim(),
            whatsappCable: whatsappCableTemplate.trim(),
            whatsappInternet: whatsappInternetTemplate.trim(),
            whatsappBoth: whatsappBothTemplate.trim(),
            sms: smsTemplate.trim(),
          },
          backupIntervalMonths: Number(backupInterval),
          retentionCopies: Number(retentionCopies),
          googleDriveEnabled,
          googleDriveFolderId: googleDriveFolderId.trim(),
          googleDriveEmail: googleDriveEmail.trim(),
          deleteLocalAfterDriveUpload,
          notificationsConfig: notifConfig,
        }),
      });

      if (res.success) {
        setBrand({
          businessName: businessName.trim(),
          logo: logo.trim() || null,
        });
        toast.success('System settings & brand identity saved successfully!');
        void fetchDbMetrics();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save settings';
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRequestBrowserNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast.error('This browser does not support Desktop Notifications.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setBrowserPermission(result);
      if (result === 'granted') {
        toast.success('Desktop notifications enabled on this browser!');
      } else if (result === 'denied') {
        toast.warning('Desktop notifications were blocked. Enable them in browser site settings.');
      }
    } catch {
      toast.error('Unable to request notification permission.');
    }
  };

  const handleSendTestNotification = async () => {
    setIsSendingTestNotif(true);
    try {
      const res = await apiClient('/api/v1/notifications/test', { method: 'POST' });
      if (res.success) {
        toast.success('Test notification triggered via live SSE stream!');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send test notification';
      toast.error(msg);
    } finally {
      setIsSendingTestNotif(false);
    }
  };

  const handleScanMonthEndPending = async () => {
    setIsScanningMonthEnd(true);
    try {
      const res = await apiClient<{ pendingCount: number; triggered: boolean; reason?: string }>(
        '/api/v1/notifications/month-end-scan',
        { method: 'POST' }
      );
      if (res.success) {
        if (res.data.pendingCount > 0) {
          toast.success(
            res.message || `Month-end alert generated for ${res.data.pendingCount} unpaid client(s).`
          );
        } else {
          toast.info(res.data.reason || 'All clients have paid for the current month!');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to run month-end scan';
      toast.error(msg);
    } finally {
      setIsScanningMonthEnd(false);
    }
  };

  const updateNotifField = <K extends keyof NotificationSettingsConfig>(
    key: K,
    value: NotificationSettingsConfig[K]
  ) => {
    setNotifConfig((prev) => ({ ...prev, [key]: value }));
  };

  const currentTemplate = useMemo(() => {
    switch (activeTemplateTab) {
      case 'CABLE':
        return whatsappCableTemplate;
      case 'INTERNET':
        return whatsappInternetTemplate;
      case 'BOTH':
        return whatsappBothTemplate;
      case 'GENERAL':
      default:
        return whatsappTemplate;
    }
  }, [
    activeTemplateTab,
    whatsappCableTemplate,
    whatsappInternetTemplate,
    whatsappBothTemplate,
    whatsappTemplate,
  ]);

  const setCurrentTemplate = (val: string) => {
    switch (activeTemplateTab) {
      case 'CABLE':
        setWhatsappCableTemplate(val);
        break;
      case 'INTERNET':
        setWhatsappInternetTemplate(val);
        break;
      case 'BOTH':
        setWhatsappBothTemplate(val);
        break;
      case 'GENERAL':
      default:
        setWhatsappTemplate(val);
        break;
    }
  };

  const resetCurrentTemplate = () => {
    switch (activeTemplateTab) {
      case 'CABLE':
        setWhatsappCableTemplate(DEFAULT_WHATSAPP_CABLE_TEMPLATE);
        toast.info('Reset Cable TV template to default');
        break;
      case 'INTERNET':
        setWhatsappInternetTemplate(DEFAULT_WHATSAPP_INTERNET_TEMPLATE);
        toast.info('Reset Broadband Internet template to default');
        break;
      case 'BOTH':
        setWhatsappBothTemplate(DEFAULT_WHATSAPP_BOTH_TEMPLATE);
        toast.info('Reset Combo Bundle template to default');
        break;
      case 'GENERAL':
      default:
        setWhatsappTemplate(DEFAULT_WHATSAPP_REMINDER_TEMPLATE);
        toast.info('Reset General Fallback template to default');
        break;
    }
  };

  const previewData = useMemo(() => {
    switch (activeTemplateTab) {
      case 'CABLE':
        return {
          template: whatsappCableTemplate || DEFAULT_WHATSAPP_CABLE_TEMPLATE,
          phone: '9876543210',
          clientName: 'Ramesh Kumar',
          clientCode: 'CL-001045',
          macId: 'HIMALAYAS CHENNAI SU',
          amountMinor: 62000,
          monthlyAmountMinor: 50000,
          dueDate: '10th of this month',
          month: 'November 2026',
          serviceType: 'Cable TV',
          providerName: 'Asianet Digital Cable',
          address: 'Flat 4B, Marine View Apartments',
          businessName: businessName || 'Digital Cable Vision',
          label: 'Cable TV (Ramesh Kumar, STB MAC: HIMALAYAS CHENNAI SU)',
        };
      case 'INTERNET':
        return {
          template: whatsappInternetTemplate || DEFAULT_WHATSAPP_INTERNET_TEMPLATE,
          phone: '9876543211',
          clientName: 'Anita Sharma',
          clientCode: 'CL-001089',
          macId: '',
          amountMinor: 85000,
          monthlyAmountMinor: 85000,
          dueDate: '10th of this month',
          month: 'November 2026',
          serviceType: 'Broadband Internet',
          providerName: 'Kerala Vision Fiber',
          address: 'Plot 22, Green Valley Enclave',
          businessName: businessName || 'Digital Cable Vision',
          label: 'Fiber Broadband (Anita Sharma, 100Mbps FTTH)',
        };
      case 'BOTH':
        return {
          template: whatsappBothTemplate || DEFAULT_WHATSAPP_BOTH_TEMPLATE,
          phone: '9876543212',
          clientName: 'Vikram Patel',
          clientCode: 'CL-001092',
          macId: 'STB-KERALA-9842',
          amountMinor: 125000,
          monthlyAmountMinor: 125000,
          dueDate: '10th of this month',
          month: 'November 2026',
          serviceType: 'Cable & Broadband Combo',
          providerName: 'Asianet & Railwire',
          address: 'Villa 14, Royal Palm Residency',
          businessName: businessName || 'Digital Cable Vision',
          label: 'Combo Bundle (Vikram Patel, Cable TV + Fiber Internet)',
        };
      case 'GENERAL':
      default:
        return {
          template: whatsappTemplate || DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
          phone: '9876543213',
          clientName: 'Zubair Khan',
          clientCode: 'CBL-1040',
          macId: 'HIMALAYAS-CH-01',
          amountMinor: 55000,
          monthlyAmountMinor: 55000,
          dueDate: '10th of this month',
          month: 'November 2026',
          serviceType: 'Subscription Service',
          providerName: 'Asianet',
          address: 'Flat 120, Main Avenue',
          businessName: businessName || 'Digital Cable Vision',
          label: 'General Fallback (Zubair Khan, Default Fallback Message)',
        };
    }
  }, [
    activeTemplateTab,
    whatsappCableTemplate,
    whatsappInternetTemplate,
    whatsappBothTemplate,
    whatsappTemplate,
    businessName,
  ]);

  if (isAuthLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--canvas-bg)]">
        <div className="w-10 h-10 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <AppShell>
      <form onSubmit={(e) => void handleSave(e)} className="max-w-[1500px] mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                Platform & Operator Settings
              </h1>
              <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/25">
                Super Admin Console
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1 font-medium">
              Configure billing schedule, automated customer communication templates, and database resilience
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void fetchSettings()}
              disabled={isLoading || isSaving}
              className="p-2.5 rounded-full glass-pill text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition cursor-pointer"
              title="Reload settings"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
            </button>

            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 transition cursor-pointer disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save Changes</span>
            </button>
          </div>
        </div>

        {/* ─── Mobile / Tablet Horizontal Category Pills ─── */}
        <div className="lg:hidden -mx-1 px-1 overflow-x-auto no-scrollbar">
          <div className="inline-flex items-center gap-2 p-1.5 rounded-2xl glass-panel min-w-full sm:min-w-0">
            {SETTINGS_CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const isActive = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat.id)}
                  className={`relative inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-md shadow-cyan-500/20'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{cat.shortLabel}</span>
                  {cat.id === 'backups' && hasUnsavedDriveChanges && (
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" title="Unsaved Drive changes" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ─── Categorized Settings Workspace: Sidebar + Focused Panel ─── */}
        <div className="flex flex-col lg:flex-row items-start gap-6">
          {/* Desktop Settings Sidebar */}
          <aside className="hidden lg:flex lg:w-72 xl:w-80 shrink-0 flex-col gap-4 lg:sticky lg:top-4 self-start">
            <div className="p-3 rounded-3xl glass-panel space-y-1.5">
              <div className="px-3 py-2 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
                  <Settings className="w-3 h-3 text-cyan-500" />
                  <span>Settings Categories</span>
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {SETTINGS_CATEGORIES.findIndex((c) => c.id === activeCategory) + 1}/{SETTINGS_CATEGORIES.length}
                </span>
              </div>

              {SETTINGS_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const isActive = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.id)}
                    className={`w-full flex items-center gap-3 p-3 rounded-2xl text-left transition cursor-pointer group ${
                      isActive
                        ? 'bg-gradient-to-r from-cyan-500/15 via-teal-500/10 to-indigo-500/15 border border-cyan-500/35 shadow-sm'
                        : 'border border-transparent hover:bg-slate-200/50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition ${
                        isActive
                          ? 'bg-gradient-to-tr from-cyan-500 to-indigo-600 text-white shadow-md shadow-cyan-500/20'
                          : 'glass-icon-circle text-slate-500 dark:text-slate-400 group-hover:text-cyan-500'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-xs font-bold truncate ${
                            isActive ? 'text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {cat.label}
                        </span>
                        {cat.id === 'backups' && hasUnsavedDriveChanges && (
                          <span
                            className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0"
                            title="Unsaved Drive changes"
                          />
                        )}
                        {cat.id === 'backups' && !hasUnsavedDriveChanges && backupStatus?.driveBackupEnabled && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0">
                            Drive
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {cat.subtitle}
                      </p>
                    </div>
                    <ChevronRight
                      className={`w-4 h-4 shrink-0 transition ${
                        isActive ? 'text-cyan-500 translate-x-0.5' : 'text-slate-400/50 opacity-0 group-hover:opacity-100'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Sidebar Quick System Health & Save Card */}
            <div className="p-4 rounded-3xl glass-panel space-y-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-emerald-500" />
                  <span>System Snapshot</span>
                </span>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  LIVE
                </span>
              </div>

              <div className="space-y-2 text-[11px]">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span>Cluster</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">rs0 Healthy</span>
                </div>
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span>Database Size</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {formatStorageBytes(dbStats?.totalSizeBytes, 'AUTO')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span>Saved Archives</span>
                  <span className="font-mono font-bold text-cyan-600 dark:text-cyan-400">
                    {backupStatus?.backups?.length ?? 0} / {retentionCopies}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSaving}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-md shadow-cyan-500/20 transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save All Settings</span>
              </button>
            </div>
          </aside>

          {/* Active Category Workspace */}
          <div className="flex-1 min-w-0 w-full space-y-5">
            {/* Section 1: Business Profile & Branding */}
            {activeCategory === 'branding' && (
              <div className="p-5 sm:p-6 rounded-3xl glass-panel space-y-4 animate-in fade-in duration-200">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
              <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500">
                <Building className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Operator Branding & Locale
                </h3>
                <p className="text-xs text-slate-500">Business identity and regional formatting</p>
              </div>
            </div>

            <div className="space-y-4">
              {/* Brand Logo Upload & Management */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1.5">
                  Brand Logo
                </label>
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3.5 rounded-2xl bg-slate-100/70 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10">
                  {/* Logo Preview */}
                  <div className="relative flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-tr from-cyan-500 via-teal-500 to-indigo-600 p-[1.5px] shadow-md shadow-cyan-500/20 shrink-0 overflow-hidden">
                    <div className="w-full h-full bg-white dark:bg-slate-950 rounded-2xl flex items-center justify-center overflow-hidden">
                      {logo ? (
                        <img
                          src={logo}
                          alt="Brand Logo Preview"
                          className="w-full h-full object-contain p-1 rounded-xl"
                        />
                      ) : (
                        <Tv className="w-8 h-8 text-cyan-500 dark:text-cyan-300 stroke-[2.2]" />
                      )}
                    </div>
                  </div>

                  {/* Logo Controls */}
                  <div className="flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="file"
                        ref={fileInputRef}
                        accept="image/png, image/jpeg, image/jpg, image/webp, image/svg+xml"
                        onChange={handleLogoFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300 text-xs font-bold transition cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{logo ? 'Change Brand Logo' : 'Upload Brand Logo'}</span>
                      </button>

                      {logo && (
                        <button
                          type="button"
                          onClick={handleRemoveLogo}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-bold transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      PNG, JPG, SVG or WebP. Automatically reflects on sidebar, login screen, portal, and receipts.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                  Business / Brand Name
                </label>
                <input
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Digital Cable Vision"
                  className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                />
              </div>

              {/* Regional Locale & Timezone (Currency is permanently defaulted to INR) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Locale Code
                  </label>
                  <input
                    type="text"
                    value={locale}
                    onChange={(e) => setLocale(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs font-mono text-slate-900 dark:text-[#F8FAFC]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Timezone
                  </label>
                  <input
                    type="text"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                  Receipt Footer Custom Note
                </label>
                <input
                  type="text"
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC]"
                />
              </div>
            </div>
          </div>
            )}

          {/* Section 2: Automated Billing Engine & Cycles */}
            {activeCategory === 'billing' && (
              <div className="p-5 sm:p-6 rounded-3xl glass-panel space-y-4 animate-in fade-in duration-200">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
              <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-indigo-500">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                  Automated Billing Engine & Rules
                </h3>
                <p className="text-xs text-slate-500">Cycles, due dates, grace days, and proration</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Billing Day (1-28)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={billingDay}
                    onChange={(e) => setBillingDay(Number(e.target.value))}
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-[#F8FAFC]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Due Date Day
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={dueDay}
                    onChange={(e) => setDueDay(Number(e.target.value))}
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-[#F8FAFC]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                    Grace Days
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={graceDays}
                    onChange={(e) => setGraceDays(Number(e.target.value))}
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-[#F8FAFC]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                  Proration Method
                </label>
                <select
                  value={prorationMode}
                  onChange={(e) => setProrationMode(e.target.value as ProrationMode)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-100/80 dark:bg-slate-900 border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC]"
                >
                  <option value={ProrationMode.FULL_MONTH}>Full Month (Charge complete cycle regardless of mid-month join)</option>
                  <option value={ProrationMode.DAILY_PRORATA}>Daily Pro-rata (Calculate exact remaining days in month)</option>
                </select>
              </div>

              <div className="space-y-3 pt-2">
                <label className="flex items-center justify-between p-3 rounded-2xl glass-card cursor-pointer">
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                      Auto-Apply Advance Wallet
                    </span>
                    <p className="text-[11px] text-slate-500">
                      Automatically deduct new monthly dues from client advance credit
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoApplyWallet}
                    onChange={(e) => setAutoApplyWallet(e.target.checked)}
                    className="w-4 h-4 rounded text-cyan-500 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-2xl glass-card cursor-pointer">
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                      Pause Billing on Temporary Suspension
                    </span>
                    <p className="text-[11px] text-slate-500">
                      Do not raise new cycle invoices while client is temporarily suspended
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={pauseBillingOnSuspension}
                    onChange={(e) => setPauseBillingOnSuspension(e.target.checked)}
                    className="w-4 h-4 rounded text-cyan-500 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>
            )}

          {/* Section 3: Notification Templates */}
            {activeCategory === 'notifications' && (
              <div className="p-5 sm:p-6 rounded-3xl glass-panel space-y-5 animate-in fade-in duration-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-emerald-500">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Automated WhatsApp & SMS Reminder Templates
                  </h3>
                  <p className="text-xs text-slate-500">
                    Smart auto-dispatch templates tailored to Cable TV, Broadband Internet, or Combo subscriptions
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={resetCurrentTemplate}
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold glass-pill text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 transition cursor-pointer self-start sm:self-auto flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  Reset{' '}
                  {activeTemplateTab === 'CABLE'
                    ? 'Cable TV'
                    : activeTemplateTab === 'INTERNET'
                    ? 'Internet'
                    : activeTemplateTab === 'BOTH'
                    ? 'Combo'
                    : 'General'}{' '}
                  Default
                </span>
              </button>
            </div>

            {/* Service-Specific Template Segmented Switcher */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-[#94A3B8]">
                Select Subscription Service Template to Configure:
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 rounded-2xl bg-slate-100/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setActiveTemplateTab('CABLE')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeTemplateTab === 'CABLE'
                      ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Tv className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Cable TV</span>
                  <span className="hidden md:inline-block text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-600 dark:text-amber-400">
                    STB MAC
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTemplateTab('INTERNET')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeTemplateTab === 'INTERNET'
                      ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Globe className="w-4 h-4 text-cyan-500 shrink-0" />
                  <span>Broadband</span>
                  <span className="hidden md:inline-block text-[10px] px-1.5 py-0.2 rounded-full bg-cyan-500/20 text-cyan-600 dark:text-cyan-400">
                    Fiber ISP
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTemplateTab('BOTH')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeTemplateTab === 'BOTH'
                      ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Layers className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span>Combo Bundle</span>
                  <span className="hidden md:inline-block text-[10px] px-1.5 py-0.2 rounded-full bg-indigo-500/20 text-indigo-600 dark:text-indigo-400">
                    TV + Net
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTemplateTab('GENERAL')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                    activeTemplateTab === 'GENERAL'
                      ? 'bg-slate-300/40 dark:bg-white/10 text-slate-900 dark:text-white border border-slate-400/40 dark:border-white/20 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <FileText className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>General</span>
                  <span className="hidden md:inline-block text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                    Fallback
                  </span>
                </button>
              </div>

              {/* Explanatory callout for active mode */}
              <div className="flex items-start gap-2 p-3 rounded-xl bg-slate-100/70 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 text-xs text-slate-600 dark:text-slate-400">
                <HelpCircle className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
                <div>
                  {activeTemplateTab === 'CABLE' && (
                    <span>
                      <strong className="text-amber-600 dark:text-amber-400">Cable TV Mode:</strong> Automatically dispatched to clients with Cable TV plans. Features <code className="text-cyan-600 dark:text-cyan-400 font-mono font-bold">{'{macId}'}</code> to identify their activated Set-Top Box and warns of television broadcast cutoff.
                    </span>
                  )}
                  {activeTemplateTab === 'INTERNET' && (
                    <span>
                      <strong className="text-cyan-600 dark:text-cyan-400">Broadband Internet Mode:</strong> Automatically dispatched to clients with Broadband / Fiber ISP connections. Emphasizes high-speed internet continuity without mentioning hardware STB MAC IDs.
                    </span>
                  )}
                  {activeTemplateTab === 'BOTH' && (
                    <span>
                      <strong className="text-indigo-600 dark:text-indigo-400">Combo Bundle Mode:</strong> Automatically dispatched to dual clients with both Cable TV and Internet plans. Mentions both television channels and high-speed broadband.
                    </span>
                  )}
                  {activeTemplateTab === 'GENERAL' && (
                    <span>
                      <strong className="text-slate-800 dark:text-slate-200">General Fallback Mode:</strong> Fallback template applied if a client record does not have a specific service category assigned.
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {/* Dynamic Tag Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-[#94A3B8] mb-1.5">
                  Available Dynamic Tags (Click to insert into the active template):
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { tag: '{clientName}', desc: 'Client Name' },
                    { tag: '{clientCode}', desc: 'Client ID Code' },
                    { tag: '{macId}', desc: 'STB / Hardware MAC ID', highlight: activeTemplateTab === 'CABLE' || activeTemplateTab === 'BOTH' },
                    { tag: '{amount}', desc: 'Pending Balance' },
                    { tag: '{monthlyTariff}', desc: 'Monthly Tariff' },
                    { tag: '{service}', desc: 'Service Type' },
                    { tag: '{provider}', desc: 'Provider Name' },
                    { tag: '{dueDate}', desc: 'Payment Due Date' },
                    { tag: '{month}', desc: 'Billing Month' },
                    { tag: '{businessName}', desc: 'Company Name' },
                    { tag: '{address}', desc: 'Client Address' },
                    { tag: '{phone}', desc: 'Contact Mobile' },
                  ].map((item) => (
                    <button
                      key={item.tag}
                      type="button"
                      onClick={() => {
                        const val = currentTemplate;
                        setCurrentTemplate(val ? `${val} ${item.tag}` : item.tag);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-mono border transition cursor-pointer shadow-xs active:scale-95 ${
                        item.highlight
                          ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border-amber-500/35 font-bold'
                          : 'bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/25'
                      }`}
                      title={`Insert ${item.desc}`}
                    >
                      <span>{item.tag}</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-sans">({item.desc})</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-[#94A3B8]">
                    {activeTemplateTab === 'CABLE'
                      ? 'Cable TV WhatsApp Due Reminder Template'
                      : activeTemplateTab === 'INTERNET'
                      ? 'Broadband Internet WhatsApp Due Reminder Template'
                      : activeTemplateTab === 'BOTH'
                      ? 'Combo Bundle WhatsApp Due Reminder Template'
                      : 'General Fallback WhatsApp Due Reminder Template'}
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {currentTemplate.length} characters
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={currentTemplate}
                  onChange={(e) => setCurrentTemplate(e.target.value)}
                  placeholder={
                    activeTemplateTab === 'CABLE'
                      ? DEFAULT_WHATSAPP_CABLE_TEMPLATE
                      : activeTemplateTab === 'INTERNET'
                      ? DEFAULT_WHATSAPP_INTERNET_TEMPLATE
                      : activeTemplateTab === 'BOTH'
                      ? DEFAULT_WHATSAPP_BOTH_TEMPLATE
                      : DEFAULT_WHATSAPP_REMINDER_TEMPLATE
                  }
                  className="w-full p-3 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40 leading-relaxed font-mono"
                />
              </div>

              {/* Live Preview Card */}
              <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 space-y-2">
                <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Live Auto-Dispatch Preview ({previewData.label})</span>
                  </div>
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
                    Real-time Client Simulation
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-emerald-500/20 text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap font-sans shadow-inner">
                  {renderWhatsAppReminderMessage({
                    template: previewData.template,
                    phone: previewData.phone,
                    clientName: previewData.clientName,
                    clientCode: previewData.clientCode,
                    macId: previewData.macId,
                    amountMinor: previewData.amountMinor,
                    monthlyAmountMinor: previewData.monthlyAmountMinor,
                    dueDate: previewData.dueDate,
                    month: previewData.month,
                    serviceType: previewData.serviceType,
                    providerName: previewData.providerName,
                    address: previewData.address,
                    businessName: previewData.businessName,
                  })}
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 italic">
                  Note: The CRM automatically selects this template when clicking the WhatsApp reminder icon on clients subscribed to{' '}
                  {activeTemplateTab === 'CABLE'
                    ? 'Cable TV'
                    : activeTemplateTab === 'INTERNET'
                    ? 'Broadband Internet'
                    : activeTemplateTab === 'BOTH'
                    ? 'Combo Bundles'
                    : 'General Plans'}.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-[#94A3B8] mb-1">
                  SMS Reminder Text (160 chars)
                </label>
                <textarea
                  rows={2}
                  value={smsTemplate}
                  onChange={(e) => setSmsTemplate(e.target.value)}
                  className="w-full p-3 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                />
              </div>
            </div>
          </div>
            )}

            {/* Section 4: System & Dashboard Notification Engine + Audio Tones */}
            {activeCategory === 'alerts' && (
              <div className="space-y-5 animate-in fade-in duration-200">
                <div className="p-5 sm:p-6 rounded-3xl glass-panel space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500">
                        <Bell className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                          System, Dashboard &amp; Live Audio Notifications
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Control real-time dashboard alerts, OS system push notifications, chime tones, and event rules
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSendTestNotification()}
                        disabled={isSendingTestNotif}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-700 dark:text-cyan-300 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        {isSendingTestNotif ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>Send Live Test Alert</span>
                      </button>
                    </div>
                  </div>

                  {/* Primary Channel Switches (True / False) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {/* 1. Dashboard Notifications */}
                    <div className="p-4 rounded-2xl glass-card flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              Dashboard Notifications
                            </span>
                            <span
                              className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded-full ${
                                notifConfig.dashboardNotificationsEnabled
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                              }`}
                            >
                              {notifConfig.dashboardNotificationsEnabled ? 'Enabled' : 'Disabled'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            Live in-app toast banners, header bell counter, and real-time inbox feed
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={notifConfig.dashboardNotificationsEnabled}
                          onClick={() =>
                            updateNotifField(
                              'dashboardNotificationsEnabled',
                              !notifConfig.dashboardNotificationsEnabled
                            )
                          }
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
                            notifConfig.dashboardNotificationsEnabled
                              ? 'bg-emerald-500'
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                              notifConfig.dashboardNotificationsEnabled ? 'translate-x-5' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* 2. System Notifications */}
                    <div className="p-4 rounded-2xl glass-card flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              System Notifications
                            </span>
                            <span
                              className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded-full ${
                                notifConfig.systemNotificationsEnabled
                                  ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400'
                                  : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                              }`}
                            >
                              {notifConfig.systemNotificationsEnabled ? 'Enabled' : 'Disabled'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            OS desktop/PWA Web Push popups and automated scheduled background scans
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={notifConfig.systemNotificationsEnabled}
                          onClick={() =>
                            updateNotifField(
                              'systemNotificationsEnabled',
                              !notifConfig.systemNotificationsEnabled
                            )
                          }
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
                            notifConfig.systemNotificationsEnabled
                              ? 'bg-cyan-500'
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                              notifConfig.systemNotificationsEnabled ? 'translate-x-5' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* 3. Notification Sound */}
                    <div className="p-4 rounded-2xl glass-card flex flex-col justify-between gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            {notifConfig.soundEnabled ? (
                              <Volume2 className="w-3.5 h-3.5 text-indigo-500" />
                            ) : (
                              <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                            )}
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              Notification Sound
                            </span>
                            <span
                              className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded-full ${
                                notifConfig.soundEnabled
                                  ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                                  : 'bg-slate-200 dark:bg-white/10 text-slate-500'
                              }`}
                            >
                              {notifConfig.soundEnabled ? 'Sound On' : 'Muted'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            Play the selected chime whenever a live notification arrives
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={notifConfig.soundEnabled}
                          onClick={() => updateNotifField('soundEnabled', !notifConfig.soundEnabled)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
                            notifConfig.soundEnabled
                              ? 'bg-indigo-500'
                              : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                              notifConfig.soundEnabled ? 'translate-x-5' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Custom Notification Tone Picker & Preview Studio */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-slate-100/70 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <Volume2 className="w-4 h-4 text-cyan-500" />
                          <span>Default Notification Chime Tone</span>
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Select the default chime played for live alerts and click preview to audition any tone
                        </p>
                      </div>

                      {!notifConfig.soundEnabled && (
                        <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/25 px-2.5 py-1 rounded-full self-start sm:self-auto">
                          Sound currently muted — toggle Notification Sound above to enable
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {NOTIFICATION_TONE_OPTIONS.map((tone) => {
                        const isSelected = notifConfig.defaultTone === tone.id;
                        return (
                          <div
                            key={tone.id}
                            onClick={() => updateNotifField('defaultTone', tone.id as NotificationToneId)}
                            className={`p-3 rounded-2xl border transition cursor-pointer flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'bg-cyan-500/15 border-cyan-500/45 shadow-sm'
                                : 'bg-white/70 dark:bg-white/[0.02] border-slate-200/80 dark:border-white/10 hover:border-cyan-400/40'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {tone.label}
                                </span>
                                {isSelected && (
                                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded-full bg-cyan-500 text-white">
                                    Default
                                  </span>
                                )}
                                {!isSelected && tone.badge && (
                                  <span
                                    className={`text-[9px] font-bold uppercase px-1.5 py-0.2 rounded-full ${
                                      tone.badge.includes('Loud')
                                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/25'
                                        : tone.badge.includes('Long')
                                        ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25'
                                        : 'bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {tone.badge}
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                                {tone.tagline}
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void playNotificationTone(tone.id);
                              }}
                              className="p-2 rounded-xl bg-slate-200/70 dark:bg-white/10 hover:bg-cyan-500 text-slate-700 dark:text-slate-200 hover:text-white transition shrink-0 cursor-pointer"
                              title={`Preview ${tone.label}`}
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Event-Level Notification Rules */}
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                          Super Admin Live Event &amp; Billing Triggers
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Choose which live operations immediately generate notifications for the Super Admin
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleScanMonthEndPending()}
                        disabled={isScanningMonthEnd}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-bold transition cursor-pointer disabled:opacity-50 self-start sm:self-auto"
                      >
                        {isScanningMonthEnd ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>Run Month-End Pending Check</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {/* Agent Login / Logout */}
                      <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl glass-card cursor-pointer">
                        <div className="flex items-start gap-2.5">
                          <UserCheck className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                          <div>
                            <span className="text-xs font-bold text-slate-900 dark:text-white block">
                              Collection Agent Login &amp; Logout Alerts
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Instant live alert to Super Admin every time a field agent signs in or logs out
                            </span>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={notifConfig.notifyAgentAuthActivity}
                          onChange={(e) =>
                            updateNotifField('notifyAgentAuthActivity', e.target.checked)
                          }
                          className="w-4 h-4 rounded accent-cyan-500 shrink-0"
                        />
                      </label>

                      {/* Wallet Excess Credit */}
                      <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl glass-card cursor-pointer">
                        <div className="flex items-start gap-2.5">
                          <Wallet className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          <div>
                            <span className="text-xs font-bold text-slate-900 dark:text-white block">
                              Wallet Excess Payment Credits
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Notify immediately when collected excess cash or top-up is added to client wallet
                            </span>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={notifConfig.notifyWalletExcessCredit}
                          onChange={(e) =>
                            updateNotifField('notifyWalletExcessCredit', e.target.checked)
                          }
                          className="w-4 h-4 rounded accent-cyan-500 shrink-0"
                        />
                      </label>

                      {/* Collection Edit Request */}
                      <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl glass-card cursor-pointer">
                        <div className="flex items-start gap-2.5">
                          <Shield className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                          <div>
                            <span className="text-xs font-bold text-slate-900 dark:text-white block">
                              Agent Collection Edit Requests
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Dedicated instant alert when an agent asks approval to modify a collected payment
                            </span>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={notifConfig.notifyCollectionEditRequest}
                          onChange={(e) =>
                            updateNotifField('notifyCollectionEditRequest', e.target.checked)
                          }
                          className="w-4 h-4 rounded accent-cyan-500 shrink-0"
                        />
                      </label>

                      {/* Overdue & Multi-month alerts */}
                      <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl glass-card cursor-pointer">
                        <div className="flex items-start gap-2.5">
                          <Clock className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                          <div>
                            <span className="text-xs font-bold text-slate-900 dark:text-white block">
                              Overdue &amp; Multi-Month Delinquency Alerts
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Daily grace-period expiry and critical multi-month unpaid warnings
                            </span>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={notifConfig.notifyOverdueAlerts}
                          onChange={(e) => updateNotifField('notifyOverdueAlerts', e.target.checked)}
                          className="w-4 h-4 rounded accent-cyan-500 shrink-0"
                        />
                      </label>

                      {/* Backup Events */}
                      <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl glass-card cursor-pointer">
                        <div className="flex items-start gap-2.5">
                          <HardDrive className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
                          <div>
                            <span className="text-xs font-bold text-slate-900 dark:text-white block">
                              Automated Backup Success &amp; Failure
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              Alert Super Admin after scheduled archive completion or Drive sync errors
                            </span>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={notifConfig.notifyBackupEvents}
                          onChange={(e) => updateNotifField('notifyBackupEvents', e.target.checked)}
                          className="w-4 h-4 rounded accent-cyan-500 shrink-0"
                        />
                      </label>

                      {/* Month-End Pending Collection Alert + Days Selector */}
                      <div className="p-3.5 rounded-2xl glass-card space-y-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            <Calendar className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                            <div>
                              <span className="text-xs font-bold text-slate-900 dark:text-white block">
                                Month-End Unpaid Clients List Alert
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Sends an end-of-month consolidated alert naming clients not yet paid
                              </span>
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={notifConfig.notifyMonthEndPending}
                            onChange={(e) =>
                              updateNotifField('notifyMonthEndPending', e.target.checked)
                            }
                            className="w-4 h-4 rounded accent-cyan-500 shrink-0 cursor-pointer"
                          />
                        </div>

                        {notifConfig.notifyMonthEndPending && (
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10 text-[11px]">
                            <span className="text-slate-600 dark:text-slate-300 font-medium">
                              Alert timing window:
                            </span>
                            <select
                              value={notifConfig.monthEndAlertDaysBefore}
                              onChange={(e) =>
                                updateNotifField('monthEndAlertDaysBefore', Number(e.target.value))
                              }
                              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-300/80 dark:border-white/15 text-xs font-bold text-slate-900 dark:text-white"
                            >
                              <option value={1}>On exact last day of month</option>
                              <option value={3}>Last 3 days of month</option>
                              <option value={5}>Last 5 days of month</option>
                              <option value={7}>Last 7 days of month</option>
                            </select>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Browser OS Notification Permission Card */}
                  <div className="p-4 rounded-2xl bg-indigo-500/5 border border-indigo-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          Browser Desktop / OS Push Permission
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            browserPermission === 'granted'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : browserPermission === 'denied'
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {browserPermission === 'granted'
                            ? 'Authorized'
                            : browserPermission === 'denied'
                            ? 'Blocked'
                            : browserPermission === 'unsupported'
                            ? 'Unsupported'
                            : 'Not Requested'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Allows real-time OS popups even while CableDesk CRM is minimized or in another tab
                      </p>
                    </div>

                    {browserPermission !== 'granted' && browserPermission !== 'unsupported' && (
                      <button
                        type="button"
                        onClick={() => void handleRequestBrowserNotifications()}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer shrink-0"
                      >
                        Enable Browser Alerts
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

          {/* Section 5: Database Architecture & Storage Metrics */}
            {activeCategory === 'storage' && (
              <div className="p-5 sm:p-6 rounded-3xl glass-panel space-y-5 animate-in fade-in duration-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl glass-icon-circle flex items-center justify-center text-cyan-500">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Database Architecture, Storage & Disaster Recovery
                  </h3>
                  <p className="text-xs text-slate-500">
                    Live storage consumption metrics, ACID transaction resilience, and automated backup schedules
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                {/* Smart Unit Switcher */}
                <div className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setStorageUnitMode('AUTO')}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      storageUnitMode === 'AUTO'
                        ? 'bg-cyan-500 text-white font-bold shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="Auto-scale KB / MB / GB based on actual size"
                  >
                    Auto (Smart)
                  </button>
                  <button
                    type="button"
                    onClick={() => setStorageUnitMode('MB')}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      storageUnitMode === 'MB'
                        ? 'bg-cyan-500 text-white font-bold shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    MB
                  </button>
                  <button
                    type="button"
                    onClick={() => setStorageUnitMode('GB')}
                    className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      storageUnitMode === 'GB'
                        ? 'bg-cyan-500 text-white font-bold shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    GB
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void fetchDbMetrics()}
                  disabled={isLoadingDbStats}
                  className="p-2 rounded-xl glass-pill text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 transition cursor-pointer"
                  title="Refresh Database Storage & Backup Metrics"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoadingDbStats ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Sub-section A: Server & Cluster Health Status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center justify-between p-3.5 rounded-2xl glass-card gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-xs text-slate-900 dark:text-[#F8FAFC] block truncate">
                      {dbStats?.replicaSet || 'MongoDB Replica Set'}
                    </span>
                    <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold truncate">
                      {dbStats?.hostingProvider === 'ATLAS' ? 'MongoDB Atlas Cloud' : 'Self-Hosted Cluster'} •{' '}
                      {dbStats?.latencyMs !== undefined ? `${dbStats.latencyMs} ms ping` : 'ACID Active'}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-bold shrink-0">
                  HEALTHY
                </span>
              </div>

              <div className="flex items-center justify-between p-3.5 rounded-2xl glass-card gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <Lock className="w-4 h-4 text-indigo-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-xs text-slate-900 dark:text-[#F8FAFC] block truncate">
                      Argon2id & Field-Level Encryption
                    </span>
                    <p className="text-[10px] text-slate-500 truncate">AES-256-GCM symmetric cipher key active</p>
                  </div>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 font-bold shrink-0">
                  ACTIVE
                </span>
              </div>
            </div>

            {/* Sub-section B: Accurate MongoDB Database Storage Quota & Consumption */}
            {(() => {
              const quotaPct = dbStats?.quotaUsagePercent ?? 0;
              const quotaUsedBytes = dbStats?.quotaUsedBytes ?? dbStats?.totalSizeBytes;
              const quotaTotalBytes = dbStats?.quotaTotalBytes;
              const quotaFreeBytes = dbStats?.quotaFreeBytes;
              const isAtlasQuota = dbStats?.quotaSource !== 'mongodb_server_disk';

              return (
                <div className="p-4 rounded-2xl bg-cyan-500/5 border border-cyan-500/20 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <HardDrive className="w-4 h-4 text-cyan-500 shrink-0" />
                      <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                        Database Storage Quota ({dbStats?.database || 'cabledesk'})
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
                        {isAtlasQuota ? 'Atlas Cluster Quota' : 'MongoDB Server Disk'}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full border self-start sm:self-auto ${
                        quotaPct > 90
                          ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25'
                          : quotaPct > 75
                            ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                            : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                      }`}
                    >
                      DB Used: {dbStats ? `${quotaPct}%` : '--'}
                    </span>
                  </div>

                  {/* Accurate Consumption Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="w-full h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden p-0.5 border border-slate-300/60 dark:border-white/10">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          quotaPct > 90
                            ? 'bg-rose-500'
                            : quotaPct > 75
                              ? 'bg-amber-500'
                              : 'bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500'
                        }`}
                        style={{
                          width: dbStats ? `${Math.min(100, Math.max(quotaPct > 0 ? 1.5 : 0, quotaPct))}%` : '0%',
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-slate-500 dark:text-slate-400">0 MB</span>
                      <span
                        className={`font-semibold ${
                          quotaPct > 90
                            ? 'text-rose-500'
                            : quotaPct > 75
                              ? 'text-amber-500'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {quotaPct > 90
                          ? 'Critical Storage Alert (> 90% Capacity)'
                          : quotaPct > 75
                            ? 'High Utilization Warning (75%–90%)'
                            : 'Healthy Operating Zone (< 75% Capacity)'}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {formatStorageBytes(quotaTotalBytes, storageUnitMode)}
                      </span>
                    </div>
                  </div>

                  {/* 3 Pillars: Cluster Limit, DB Used, Remaining Free */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-white/10">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
                        Allocated DB Limit
                      </span>
                      <div className="text-base font-black text-slate-900 dark:text-[#F8FAFC]">
                        {formatStorageBytes(quotaTotalBytes, storageUnitMode)}
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        {isAtlasQuota ? 'MongoDB Atlas Plan Quota' : 'Dedicated MongoDB Partition'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-white/10">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-1">
                        Actual DB Used
                      </span>
                      <div className="text-base font-black text-cyan-600 dark:text-cyan-400">
                        {formatStorageBytes(quotaUsedBytes, storageUnitMode)}
                      </div>
                      <span className="text-[10px] text-cyan-600/80 dark:text-cyan-400/80 mt-1 block">
                        {dbStats ? `${quotaPct}% of quota utilized` : 'Loading...'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900/80 border border-emerald-500/30">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">
                          Remaining DB Space
                        </span>
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          FREE
                        </span>
                      </div>
                      <div className="text-base font-black text-emerald-600 dark:text-emerald-400">
                        {formatStorageBytes(quotaFreeBytes, storageUnitMode)}
                      </div>
                      <span className="text-[10px] text-emerald-500/80 mt-1 block">Available for subscriber growth</span>
                    </div>
                  </div>

                  {/* Database Footprint Breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-cyan-500/15 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-100/70 dark:bg-white/[0.02]">
                      <span className="text-[10px] text-slate-500 block">Total DB Footprint:</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">
                        {formatStorageBytes(dbStats?.totalSizeBytes, storageUnitMode)}
                      </span>
                      <span className="text-[9px] text-slate-400 block">Collection blocks + indexes</span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-100/70 dark:bg-white/[0.02]">
                      <span className="text-[10px] text-slate-500 block">Raw Data Payload:</span>
                      <span className="font-bold text-cyan-600 dark:text-cyan-400 font-mono">
                        {formatStorageBytes(dbStats?.dataSizeBytes, storageUnitMode)}
                      </span>
                      <span className="text-[9px] text-slate-400 block font-mono">
                        Compressed: {formatStorageBytes(dbStats?.storageSizeBytes, storageUnitMode)}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-100/70 dark:bg-white/[0.02]">
                      <span className="text-[10px] text-slate-500 block">Compound Indexes:</span>
                      <span className="font-bold text-indigo-600 dark:text-indigo-400 font-mono">
                        {formatStorageBytes(dbStats?.indexSizeBytes, storageUnitMode)}
                      </span>
                      <span className="text-[9px] text-slate-400 block font-mono">
                        {dbStats?.indexes ?? '--'} active indexes
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-100/70 dark:bg-white/[0.02]">
                      <span className="text-[10px] text-slate-500 block">ACID Records / Objects:</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">
                        {dbStats ? `${dbStats.documents.toLocaleString('en-IN')} docs` : '--'}
                      </span>
                      <span className="text-[9px] text-slate-400 block font-mono">
                        {dbStats
                          ? `${dbStats.collections} collections • Avg ${dbStats.avgDocumentSizeBytes} B`
                          : '--'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Sub-section C: Per-Collection Live Storage Breakdown */}
            {dbStats?.collectionsBreakdown && dbStats.collectionsBreakdown.length > 0 && (
              <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-white/[0.02] border border-slate-200/80 dark:border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                      Collection-by-Collection Storage Breakdown ({dbStats.collectionsBreakdown.length} Collections)
                    </h4>
                    <p className="text-[10px] text-slate-500">
                      Exact document counts, BSON data payload, and index overhead per module
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full text-[11px] min-w-[520px]">
                    <thead className="border-b border-slate-200/80 dark:border-white/10 text-slate-500 uppercase text-[9px] tracking-wider">
                      <tr>
                        <th className="py-2 px-2 text-left font-bold">Collection</th>
                        <th className="py-2 px-2 text-right font-bold">Documents</th>
                        <th className="py-2 px-2 text-right font-bold">Data Size</th>
                        <th className="py-2 px-2 text-right font-bold">Indexes</th>
                        <th className="py-2 px-2 text-right font-bold">Total on Disk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/50 dark:divide-white/5 font-mono">
                      {dbStats.collectionsBreakdown.map((col) => (
                        <tr key={col.name} className="hover:bg-slate-200/40 dark:hover:bg-white/[0.03]">
                          <td className="py-1.5 px-2 font-bold text-slate-800 dark:text-slate-200">
                            {col.name}
                          </td>
                          <td className="py-1.5 px-2 text-right text-slate-600 dark:text-slate-300">
                            {col.documents.toLocaleString('en-IN')}
                          </td>
                          <td className="py-1.5 px-2 text-right text-cyan-600 dark:text-cyan-400">
                            {formatStorageBytes(col.dataSizeBytes, storageUnitMode)}
                          </td>
                          <td className="py-1.5 px-2 text-right text-indigo-600 dark:text-indigo-400">
                            {formatStorageBytes(col.indexSizeBytes, storageUnitMode)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-bold text-slate-900 dark:text-white">
                            {formatStorageBytes(col.totalSizeBytes, storageUnitMode)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Sub-section D: API Host Server Disk (Separate from MongoDB Cluster Storage) */}
            {dbStats && dbStats.fsTotalBytes > 0 && (
              <div className="p-3.5 rounded-2xl bg-slate-100/70 dark:bg-white/[0.02] border border-slate-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <Server className="w-4 h-4 text-slate-500 shrink-0" />
                  <div>
                    <span className="font-bold text-slate-800 dark:text-slate-200 block">
                      API Host Server Disk (Local Backup Vault Partition)
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Host machine partition where local <code>./backups</code> files reside (separate from MongoDB Atlas storage).
                    </span>
                  </div>
                </div>
                <div className="font-mono text-[11px] font-bold text-slate-700 dark:text-slate-300 shrink-0">
                  {formatStorageBytes(dbStats.fsUsedBytes, storageUnitMode)} /{' '}
                  {formatStorageBytes(dbStats.fsTotalBytes, storageUnitMode)} ({dbStats.diskUsagePercent}%)
                </div>
              </div>
            )}
          </div>
            )}

            {/* Section 5: Backups & Cloud Disaster Recovery Vault */}
            {activeCategory === 'backups' && (
              <div className="p-5 sm:p-6 rounded-3xl glass-panel space-y-5 animate-in fade-in duration-200">
            {/* Sub-section C: Connected Backup Integration & Automated Schedules */}
            <div className="p-4 rounded-2xl bg-slate-100/80 dark:bg-slate-900/80 border border-slate-200/80 dark:border-white/10 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl glass-icon-circle flex items-center justify-center text-emerald-500">
                    <FolderArchive className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                        Automated Database Backup Integration
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        <span>Connected & Operational</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Synchronized automated cron scheduler exports full ACID collections and prunes older archives
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleTriggerBackup()}
                  disabled={isTriggeringBackup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-md shadow-cyan-500/20 transition cursor-pointer self-start sm:self-auto disabled:opacity-50"
                >
                  {isTriggeringBackup ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Archiving Database...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Run Instant Backup Now</span>
                    </>
                  )}
                </button>
              </div>

              {/* Dynamic Schedule Indicator banner */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-slate-200/50 dark:bg-white/[0.03] text-xs">
                <div>
                  <span className="text-[10px] text-slate-500 block">Next Scheduled Backup:</span>
                  <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {calculatedNextBackupDate.toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                  <span className="text-[10px] text-cyan-600 dark:text-cyan-400 block font-mono">
                    (Cycles every {backupInterval} months at 02:00 AM)
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-slate-500 block">Last Backup Recorded:</span>
                  <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {backupStatus?.lastBackupAt
                      ? new Date(backupStatus.lastBackupAt).toLocaleString('en-IN', {
                          timeZone: timezone || 'Asia/Kolkata',
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                          hour12: true,
                        })
                      : 'Initial System State (Pending run)'}
                  </span>
                  <span className="text-[10px] text-slate-400 block font-mono">
                    Vault Size: {backupStatus?.totalBackupSizeMB ?? 0} MB
                    {backupStatus?.backups?.[0]?.triggerType === 'auto'
                      ? ' • Last: Auto'
                      : backupStatus?.backups?.[0]?.triggerType === 'manual'
                        ? ' • Last: Manual'
                        : ''}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-slate-500 block">Retention & Cloud Sync:</span>
                  <span className="font-bold text-slate-900 dark:text-[#F8FAFC]">
                    Max {retentionCopies} Versions Preserved
                  </span>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block font-semibold">
                    {backupStatus?.driveBackupEnabled ? 'Google Drive Cloud Active' : 'Local Archive Vault Active'}
                  </span>
                </div>
              </div>

              {/* Configurable Inputs for Backup Interval & Retention Copies */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-[#94A3B8]">
                      Automated Backup Interval (Months)
                    </label>
                    <span className="text-[10px] text-cyan-600 dark:text-cyan-400 font-bold">
                      Every {backupInterval} Month{backupInterval > 1 ? 's' : ''}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={backupInterval}
                    onChange={(e) => setBackupInterval(Math.max(1, Math.min(12, Number(e.target.value))))}
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/90 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                  />
                  {/* Preset quick buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] text-slate-400">Presets:</span>
                    {[
                      { label: '1 Mo', val: 1 },
                      { label: '3 Mo', val: 3 },
                      { label: '6 Mo', val: 6 },
                      { label: '12 Mo', val: 12 },
                    ].map((p) => (
                      <button
                        key={p.val}
                        type="button"
                        onClick={() => setBackupInterval(p.val)}
                        className={`text-[10px] px-2 py-0.5 rounded-md border transition cursor-pointer ${
                          backupInterval === p.val
                            ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/40 font-bold'
                            : 'bg-slate-200/60 dark:bg-white/[0.04] text-slate-600 dark:text-slate-400 border-slate-300/60 dark:border-white/10 hover:border-cyan-400/30'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Defines the recurring cycle interval for full database snapshots. Saved upon clicking &quot;Save All Settings&quot;.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700 dark:text-[#94A3B8]">
                      Retention Copies (Historical Archives)
                    </label>
                    <span className="text-[10px] text-cyan-600 dark:text-cyan-400 font-bold">
                      Keep {retentionCopies} Archives
                    </span>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={retentionCopies}
                    onChange={(e) => setRetentionCopies(Math.max(1, Math.min(50, Number(e.target.value))))}
                    className="w-full h-10 px-3.5 rounded-xl bg-slate-100/90 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs font-bold text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
                  />
                  {/* Preset quick buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] text-slate-400">Presets:</span>
                    {[
                      { label: '5 Copies', val: 5 },
                      { label: '10 Copies', val: 10 },
                      { label: '20 Copies', val: 20 },
                      { label: '30 Copies', val: 30 },
                    ].map((p) => (
                      <button
                        key={p.val}
                        type="button"
                        onClick={() => setRetentionCopies(p.val)}
                        className={`text-[10px] px-2 py-0.5 rounded-md border transition cursor-pointer ${
                          retentionCopies === p.val
                            ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/40 font-bold'
                            : 'bg-slate-200/60 dark:bg-white/[0.04] text-slate-600 dark:text-slate-400 border-slate-300/60 dark:border-white/10 hover:border-cyan-400/30'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Older backup archives exceeding this limit are automatically pruned from disk to conserve space.
                  </p>
                </div>
              </div>

              {/* Sub-section D: Google Drive Automated & Manual Cloud Disaster Recovery Vault */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-500/5 via-cyan-500/5 to-slate-900/5 border border-indigo-500/20 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl glass-icon-circle flex items-center justify-center text-indigo-500">
                      <Cloud className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">
                          Google Drive Automated Cloud Vault (15 GB Free Storage)
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            googleDriveEnabled
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25'
                              : 'bg-slate-200/60 dark:bg-white/10 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              googleDriveEnabled ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                            }`}
                          />
                          <span>{googleDriveEnabled ? 'Cloud Sync Enabled' : 'Local Archive Vault Only'}</span>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Automatically offload encrypted snapshots to your personal Google Drive folder. Free, permanent, zero server disk bloat.
                      </p>
                    </div>
                  </div>

                  <label className="relative inline-flex items-center cursor-pointer self-start sm:self-auto">
                    <input
                      type="checkbox"
                      checked={googleDriveEnabled}
                      onChange={(e) => setGoogleDriveEnabled(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 dark:bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>

                {/* Configuration Controls */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  {/* Left Column: Target Folder Link / ID & Email */}
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-[#94A3B8] flex items-center justify-between">
                        <span>Target Google Drive Folder (Link or ID)</span>
                        {googleDriveFolderId && (
                          <span className="text-[10px] text-cyan-600 dark:text-cyan-400 font-mono">
                            Auto-parsed ID
                          </span>
                        )}
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          value={googleDriveFolderId}
                          onChange={(e) => {
                            setGoogleDriveFolderId(e.target.value);
                            setDriveTestFeedback(null);
                          }}
                          placeholder="https://drive.google.com/drive/folders/1ABC... or Folder ID"
                          className="w-full h-10 px-3.5 pr-20 rounded-xl bg-slate-100/90 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-indigo-400/40 font-mono"
                        />
                        <button
                          type="button"
                          onClick={handleTestDriveConnection}
                          disabled={isTestingDrive}
                          className="absolute right-1.5 top-1.5 bottom-1.5 px-2.5 rounded-lg text-[10px] font-bold bg-indigo-500 text-white hover:bg-indigo-600 transition disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                        >
                          {isTestingDrive ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <CloudUpload className="w-3 h-3" />
                          )}
                          <span>Test</span>
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        Paste the shareable link of any folder in your free personal Google Drive account.
                      </p>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-[#94A3B8]">
                        Owner Google Account Email (For Reference & Direct Sharing)
                      </label>
                      <input
                        type="email"
                        value={googleDriveEmail}
                        onChange={(e) => setGoogleDriveEmail(e.target.value)}
                        placeholder="yourname@gmail.com"
                        className="w-full h-10 px-3.5 rounded-xl bg-slate-100/90 dark:bg-white/[0.04] border border-slate-300/80 dark:border-white/10 text-xs text-slate-900 dark:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-indigo-400/40"
                      />
                    </div>

                    {/* Test feedback banner */}
                    {driveTestFeedback && (
                      <div
                        className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                          driveTestFeedback.ok
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {driveTestFeedback.ok ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500 mt-0.5" />
                        ) : (
                          <HelpCircle className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" />
                        )}
                        <div>
                          <span className="font-bold block">
                            {driveTestFeedback.ok
                              ? 'Google Drive Access Verified!'
                              : 'Google Drive Verification Notice'}
                          </span>
                          <p className="text-[11px] leading-relaxed">{driveTestFeedback.message}</p>
                        </div>
                      </div>
                    )}

                    {backupStatus &&
                      (googleDriveEnabled !== (backupStatus.googleDriveEnabled ?? false) ||
                        googleDriveFolderId.trim() !== (backupStatus.googleDriveFolderId ?? '').trim() ||
                        deleteLocalAfterDriveUpload !== (backupStatus.deleteLocalAfterDriveUpload ?? false)) && (
                        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          Unsaved Google Drive changes — click &quot;Save All Settings&quot; before running a manual or auto backup so the new folder/toggle is used.
                        </div>
                      )}
                  </div>

                  {/* Right Column: Google Service Account Sharing Identity */}
                  <div className="p-3.5 rounded-xl bg-slate-200/50 dark:bg-white/[0.02] border border-slate-300/60 dark:border-white/5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-indigo-500" />
                        <span>How to Connect Your Free Google Drive:</span>
                      </span>
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 px-1.5 py-0.2 rounded bg-emerald-500/10">
                        100% Free Forever
                      </span>
                    </div>

                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950/80 border border-slate-300/60 dark:border-white/10 space-y-1.5">
                      <span className="text-[10px] text-slate-500 uppercase tracking-wider block font-semibold">
                        {backupStatus?.authMode === 'oauth2'
                          ? 'Server Auth: Personal Google Drive OAuth2 Connected'
                          : backupStatus?.serviceAccountEmail
                            ? 'Step 1: Share folder with this Service Email (Editor)'
                            : 'Step 1: Server Credentials Status'}
                      </span>
                      {backupStatus?.authMode === 'oauth2' ? (
                        <div className="p-1.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          OAuth2 Refresh Token configured — uploads directly to your personal Google Drive storage quota.
                        </div>
                      ) : backupStatus?.serviceAccountEmail ? (
                        <div className="flex items-center justify-between gap-2 p-1.5 rounded-md bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/5 font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                          <span className="truncate select-all">
                            {backupStatus.serviceAccountEmail}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyServiceEmail(backupStatus.serviceAccountEmail!)}
                            className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 transition cursor-pointer text-slate-600 dark:text-slate-300"
                            title="Copy Email"
                          >
                            {copiedServiceEmail ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      ) : (
                        <div className="p-1.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                          Not configured on API server yet. Set OAuth2 credentials (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN) in Render / .env for personal Gmail Drive uploads.
                        </div>
                      )}
                    </div>

                    <ol className="text-[11px] text-slate-600 dark:text-slate-400 space-y-1 list-decimal list-inside leading-relaxed">
                      <li>Create a folder named <strong>CableDesk Backups</strong> in your personal Google Drive.</li>
                      <li>Click <strong>Share</strong>, paste the service account email above, and set permission as <strong>Editor</strong>.</li>
                      <li>Paste your folder link into the box on the left, click <strong>Test</strong>, then <strong>Save All Settings</strong>!</li>
                    </ol>

                    <div className="pt-2 border-t border-slate-200 dark:border-white/5">
                      <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={deleteLocalAfterDriveUpload}
                          onChange={(e) => setDeleteLocalAfterDriveUpload(e.target.checked)}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>Conserve Server Space: Keep only 1 latest copy on host disk</span>
                      </label>
                      <p className="text-[10px] text-slate-500 ml-5">
                        Guarantees host disk space stays clean while full historical archives stay safe in Google Drive.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Recent Backup Archives List */}
              {backupStatus && backupStatus.backups.length > 0 && (() => {
                const filteredBackups = backupStatus.backups.filter((b) => {
                  if (backupTypeFilter === 'all') return true;
                  return b.triggerType === backupTypeFilter;
                });
                const autoCount = backupStatus.backups.filter((b) => b.triggerType === 'auto').length;
                const manualCount = backupStatus.backups.filter((b) => b.triggerType === 'manual').length;

                return (
                  <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-700 dark:text-[#94A3B8]">
                          Backup Archives ({filteredBackups.length} of max {retentionCopies}):
                        </span>
                        <div className="inline-flex items-center rounded-lg bg-slate-200/70 dark:bg-white/[0.05] p-0.5 text-[10px] font-bold">
                          <button
                            type="button"
                            onClick={() => setBackupTypeFilter('all')}
                            className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                              backupTypeFilter === 'all'
                                ? 'bg-cyan-500 text-slate-950'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            All ({backupStatus.backups.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setBackupTypeFilter('manual')}
                            className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                              backupTypeFilter === 'manual'
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            Manual ({manualCount})
                          </button>
                          <button
                            type="button"
                            onClick={() => setBackupTypeFilter('auto')}
                            className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                              backupTypeFilter === 'auto'
                                ? 'bg-violet-500 text-white'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            Auto ({autoCount})
                          </button>
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">
                        Timezone: {timezone || 'Asia/Kolkata'} (./backups)
                      </span>
                    </div>

                    <div className="divide-y divide-slate-200/60 dark:divide-white/5 rounded-xl border border-slate-200/80 dark:border-white/10 overflow-hidden bg-white dark:bg-slate-950/60">
                      {filteredBackups.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-500">
                          No {backupTypeFilter === 'auto' ? 'automatic scheduled' : 'manual'} backups found yet.
                        </div>
                      ) : (
                        filteredBackups.map((b) => (
                          <div
                            key={b.filename}
                            className="flex flex-col sm:flex-row sm:items-center justify-between p-2.5 gap-2 hover:bg-slate-100/50 dark:hover:bg-white/[0.02] transition"
                          >
                            <div className="flex items-center gap-2 overflow-hidden flex-wrap sm:flex-nowrap">
                              <FolderArchive className="w-4 h-4 text-cyan-500 shrink-0" />
                              <div className="min-w-0 truncate">
                                <span className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate block">
                                  {b.filename}
                                </span>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                                  {new Date(b.createdAt).toLocaleString('en-IN', {
                                    timeZone: timezone || 'Asia/Kolkata',
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                    hour12: true,
                                  })}
                                </span>
                              </div>
                              {b.triggerType === 'auto' ? (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-violet-500/15 text-violet-600 dark:text-violet-300 border border-violet-500/25 shrink-0"
                                  title="Automatic Scheduled Cron Backup"
                                >
                                  <Clock className="w-2.5 h-2.5" />
                                  <span>Auto</span>
                                </span>
                              ) : b.triggerType === 'manual' ? (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 shrink-0"
                                  title="Manual On-Demand Backup"
                                >
                                  <Sparkles className="w-2.5 h-2.5" />
                                  <span>Manual</span>
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-400 shrink-0">
                                  Archive
                                </span>
                              )}
                              {b.isLatest && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0">
                                  Latest
                                </span>
                              )}
                              {b.driveUploaded && b.localAvailable !== false ? (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 shrink-0">
                                  Local + Drive
                                </span>
                              ) : b.driveUploaded ? (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 shrink-0">
                                  Drive Cloud
                                </span>
                              ) : null}
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-auto">
                              <span className="text-xs font-mono text-slate-600 dark:text-slate-300 font-bold">
                                {formatStorageBytes(b.sizeBytes, storageUnitMode)}
                              </span>

                              {b.driveWebViewLink ? (
                                <a
                                  href={b.driveWebViewLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-500/10 hover:bg-indigo-500 text-indigo-600 dark:text-indigo-400 hover:text-white transition cursor-pointer border border-indigo-500/20"
                                  title="Open Archive in Google Drive"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Drive ↗</span>
                                </a>
                              ) : googleDriveFolderId ? (
                                <a
                                  href={
                                    googleDriveFolderId.startsWith('http')
                                      ? googleDriveFolderId
                                      : `https://drive.google.com/drive/folders/${googleDriveFolderId}`
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-500/10 hover:bg-indigo-500 text-indigo-600 dark:text-indigo-400 hover:text-white transition cursor-pointer border border-indigo-500/20"
                                  title="Open Google Drive Backup Folder"
                                >
                                  <Cloud className="w-3.5 h-3.5" />
                                  <span>Drive Folder ↗</span>
                                </a>
                              ) : null}

                              {b.localAvailable !== false && (
                                <button
                                  type="button"
                                  onClick={() => handleDownloadBackup(b.filename)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-cyan-500/10 hover:bg-cyan-500 text-cyan-600 dark:text-cyan-400 hover:text-white transition cursor-pointer border border-cyan-500/20"
                                  title="Download backup archive (.zip)"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Download</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
            )}

            {/* Category Stepper Footer */}
            {(() => {
              const currentIndex = SETTINGS_CATEGORIES.findIndex((c) => c.id === activeCategory);
              const prevCategory = currentIndex > 0 ? SETTINGS_CATEGORIES[currentIndex - 1] : null;
              const nextCategory =
                currentIndex < SETTINGS_CATEGORIES.length - 1
                  ? SETTINGS_CATEGORIES[currentIndex + 1]
                  : null;

              return (
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl glass-panel">
                  <div>
                    {prevCategory ? (
                      <button
                        type="button"
                        onClick={() => handleSelectCategory(prevCategory.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-200/60 dark:bg-white/[0.05] hover:bg-slate-300/60 dark:hover:bg-white/10 transition cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>{prevCategory.shortLabel}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-medium">
                        Step 1 of {SETTINGS_CATEGORIES.length}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white text-xs font-bold shadow-md shadow-cyan-500/20 transition cursor-pointer disabled:opacity-50"
                    >
                      {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>Save Changes</span>
                    </button>

                    {nextCategory && (
                      <button
                        type="button"
                        onClick={() => handleSelectCategory(nextCategory.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-cyan-700 dark:text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25 transition cursor-pointer"
                      >
                        <span>{nextCategory.shortLabel}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </form>
    </AppShell>
  );
}

