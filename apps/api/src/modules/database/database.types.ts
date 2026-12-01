export interface DatabaseStats {
  database: string;
  status: string;
  replicaSet: string;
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

  // File system / disk metrics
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

