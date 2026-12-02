export interface CollectionStorageInfo {
  name: string;
  documents: number;
  dataSizeBytes: number;
  storageSizeBytes: number;
  indexSizeBytes: number;
  totalSizeBytes: number;
}

export interface DatabaseStats {
  database: string;
  status: string;
  replicaSet: string;
  hostingProvider: 'ATLAS' | 'SELF_HOSTED';
  latencyMs: number;
  collections: number;
  documents: number;
  indexes: number;
  avgDocumentSizeBytes: number;

  // Database allocation metrics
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

  // Accurate MongoDB Cluster Quota metrics (e.g., Atlas 512 MB or real server disk)
  quotaSource: 'atlas_cluster_quota' | 'mongodb_server_disk';
  quotaTotalBytes: number;
  quotaUsedBytes: number;
  quotaFreeBytes: number;
  quotaUsagePercent: number;

  // API Server / Host File System metrics (where local ./backups live)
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

  collectionsBreakdown: CollectionStorageInfo[];
}

export type BackupTriggerType = 'auto' | 'manual' | 'legacy';

export interface BackupRecord {
  filename: string;
  triggerType?: BackupTriggerType;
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
  driveError?: string;
}

export interface BackupStatus {
  backupIntervalMonths: number;
  retentionCopies: number;
  lastBackupAt: string | null;
  nextBackupDate: string;
  daysUntilNextBackup: number;
  driveBackupEnabled: boolean;
  authMode?: 'service_account' | 'oauth2' | 'none';
  googleDriveEnabled: boolean;
  googleDriveFolderId?: string;
  googleDriveEmail?: string;
  serviceAccountEmail?: string;
  deleteLocalAfterDriveUpload?: boolean;
  totalBackupSizeBytes: number;
  totalBackupSizeMB: number;
  backups: BackupRecord[];
}

