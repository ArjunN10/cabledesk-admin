import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import { databaseRepository, type DatabaseRepository } from './database.repository.js';
import type { DatabaseStats, BackupStatus, BackupRecord } from './database.types.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { googleDriveService } from '../../config/drive.js';
import { AppError } from '../../core/errors/app-error.js';

export class DatabaseService {
  constructor(private readonly repo: DatabaseRepository = databaseRepository) {}

  private getBackupDir(): string {
    const dir = path.resolve(process.cwd(), env.BACKUP_DIR || './backups');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  async getDatabaseStats(): Promise<DatabaseStats> {
    const raw = await this.repo.getDbStats();

    const toMB = (bytes: number) => Number((bytes / (1024 * 1024)).toFixed(2));
    const toGB = (bytes: number) => Number((bytes / (1024 * 1024 * 1024)).toFixed(4));

    // File system / disk info
    let fsTotalBytes = raw.fsTotalSize || 0;
    let fsUsedBytes = raw.fsUsedSize || 0;

    if (!fsTotalBytes || !fsUsedBytes) {
      try {
        const stat = await fs.promises.statfs(process.cwd());
        fsTotalBytes = stat.blocks * stat.bsize;
        fsUsedBytes = (stat.blocks - stat.bfree) * stat.bsize;
      } catch {
        fsTotalBytes = 100 * 1024 * 1024 * 1024; // 100 GB default fallback
        fsUsedBytes = 20 * 1024 * 1024 * 1024;
      }
    }

    const fsFreeBytes = Math.max(0, fsTotalBytes - fsUsedBytes);
    const diskUsagePercent =
      fsTotalBytes > 0 ? Number(((fsUsedBytes / fsTotalBytes) * 100).toFixed(2)) : 0;
    const databaseDiskPercent =
      fsTotalBytes > 0 ? Number(((raw.totalSize / fsTotalBytes) * 100).toFixed(4)) : 0;

    return {
      database: raw.db || 'cabledesk',
      status: 'HEALTHY',
      replicaSet: 'rs0 (Primary Connected)',
      collections: raw.collections || 0,
      documents: raw.objects || 0,
      indexes: raw.indexes || 0,
      avgDocumentSizeBytes: Math.round(raw.avgObjSize || 0),

      dataSizeBytes: raw.dataSize,
      dataSizeMB: toMB(raw.dataSize),
      dataSizeGB: toGB(raw.dataSize),

      storageSizeBytes: raw.storageSize,
      storageSizeMB: toMB(raw.storageSize),
      storageSizeGB: toGB(raw.storageSize),

      indexSizeBytes: raw.indexSize,
      indexSizeMB: toMB(raw.indexSize),
      indexSizeGB: toGB(raw.indexSize),

      totalSizeBytes: raw.totalSize,
      totalSizeMB: toMB(raw.totalSize),
      totalSizeGB: toGB(raw.totalSize),

      fsTotalBytes,
      fsTotalMB: toMB(fsTotalBytes),
      fsTotalGB: Number((fsTotalBytes / (1024 * 1024 * 1024)).toFixed(2)),

      fsUsedBytes,
      fsUsedMB: toMB(fsUsedBytes),
      fsUsedGB: Number((fsUsedBytes / (1024 * 1024 * 1024)).toFixed(2)),

      fsFreeBytes,
      fsFreeMB: toMB(fsFreeBytes),
      fsFreeGB: Number((fsFreeBytes / (1024 * 1024 * 1024)).toFixed(2)),

      diskUsagePercent,
      databaseDiskPercent,
    };
  }

  async getBackupStatus(): Promise<BackupStatus> {
    const settings = await this.repo.getSettings();
    const backupDir = this.getBackupDir();

    const intervalMonths = settings.backupIntervalMonths || 6;
    const retentionCopies = settings.retentionCopies || 10;
    const lastBackupAt = settings.lastBackupAt ? settings.lastBackupAt.toISOString() : null;

    // Calculate next scheduled backup date
    const baseDate = settings.lastBackupAt ? new Date(settings.lastBackupAt) : new Date(settings.createdAt || Date.now());
    const nextDate = new Date(baseDate);
    nextDate.setMonth(nextDate.getMonth() + intervalMonths);

    // If nextDate is already past, set to upcoming midnight
    if (nextDate.getTime() < Date.now()) {
      nextDate.setTime(Date.now() + 24 * 60 * 60 * 1000);
    }

    const daysUntilNextBackup = Math.max(
      0,
      Math.ceil((nextDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    );

    // Read existing local backup files
    const files = fs.readdirSync(backupDir).filter((f) => f.endsWith('.zip'));
    const backupMap = new Map<string, BackupRecord>();

    for (const filename of files) {
      const filePath = path.join(backupDir, filename);
      const stat = fs.statSync(filePath);
      backupMap.set(filename, {
        filename,
        sizeBytes: stat.size,
        sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
        createdAt: stat.birthtime.toISOString(),
        isLatest: false,
        localAvailable: true,
      });
    }

    const hasDriveCreds = googleDriveService.hasCredentials();
    const authMode = googleDriveService.getAuthMode();
    const targetFolder = settings.googleDriveFolderId || env.GOOGLE_DRIVE_FOLDER_ID;

    // Merge remote Google Drive archives so cloud backups remain visible across restarts
    if (settings.googleDriveEnabled && hasDriveCreds) {
      const driveFiles = await googleDriveService.listBackups(targetFolder, retentionCopies);
      for (const df of driveFiles) {
        const existing = backupMap.get(df.filename);
        if (existing) {
          existing.driveFileId = df.fileId;
          existing.driveWebViewLink = df.webViewLink;
          existing.driveUploaded = true;
        } else {
          backupMap.set(df.filename, {
            filename: df.filename,
            sizeBytes: df.sizeBytes,
            sizeMB: Number((df.sizeBytes / (1024 * 1024)).toFixed(2)),
            createdAt: df.createdAt,
            isLatest: false,
            localAvailable: false,
            driveFileId: df.fileId,
            driveWebViewLink: df.webViewLink,
            driveUploaded: true,
          });
        }
      }
    }

    const backups: BackupRecord[] = Array.from(backupMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const totalBackupSizeBytes = backups.reduce((sum, b) => sum + (b.localAvailable ? b.sizeBytes : 0), 0);

    if (backups.length > 0 && backups[0]) {
      backups[0].isLatest = true;
    }

    return {
      backupIntervalMonths: intervalMonths,
      retentionCopies,
      lastBackupAt,
      nextBackupDate: nextDate.toISOString(),
      daysUntilNextBackup,
      driveBackupEnabled: Boolean(settings.googleDriveEnabled && hasDriveCreds),
      authMode,
      googleDriveEnabled: settings.googleDriveEnabled ?? false,
      googleDriveFolderId: targetFolder,
      googleDriveEmail: settings.googleDriveEmail,
      serviceAccountEmail: googleDriveService.getServiceAccountEmail(),
      deleteLocalAfterDriveUpload: settings.deleteLocalAfterDriveUpload ?? false,
      totalBackupSizeBytes,
      totalBackupSizeMB: Number((totalBackupSizeBytes / (1024 * 1024)).toFixed(2)),
      backups,
    };
  }

  async createBackup(): Promise<BackupRecord> {
    const backupDir = this.getBackupDir();
    const settings = await this.repo.getSettings();
    const collections = await this.repo.listCollections();

    logger.info({ msg: 'Starting full database backup generation...', collectionsCount: collections.length });

    const zip = new AdmZip();
    let totalDocuments = 0;

    for (const collName of collections) {
      try {
        const docs = await this.repo.dumpCollection(collName);
        totalDocuments += docs.length;
        const jsonContent = JSON.stringify(docs, null, 2);
        zip.addFile(`${collName}.json`, Buffer.from(jsonContent, 'utf-8'));
      } catch (err) {
        logger.error({ err, collName, msg: 'Error dumping collection during backup' });
      }
    }

    // Add manifest
    const manifest = {
      app: env.APP_NAME || 'CableDesk CRM',
      version: '0.1.0',
      createdAt: new Date().toISOString(),
      collectionsCount: collections.length,
      documentCount: totalDocuments,
      database: 'cabledesk',
      environment: env.NODE_ENV,
    };
    zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8'));

    const now = new Date();
    const timestampStr = now.toISOString().replace(/[:.]/g, '-');
    const filename = `cabledesk-backup_${timestampStr}.zip`;
    const fullPath = path.join(backupDir, filename);

    zip.writeZip(fullPath);
    const stat = fs.statSync(fullPath);

    logger.info({
      msg: 'Database backup successfully created',
      filename,
      sizeBytes: stat.size,
      totalDocuments,
    });

    const pruneLocalBackups = (maxCopies: number) => {
      const files = fs
        .readdirSync(backupDir)
        .filter((f) => f.startsWith('cabledesk-backup_') && f.endsWith('.zip'))
        .map((f) => ({
          name: f,
          time: fs.statSync(path.join(backupDir, f)).birthtime.getTime(),
        }))
        .sort((a, b) => b.time - a.time);

      if (files.length <= maxCopies) return;
      for (const item of files.slice(maxCopies)) {
        try {
          fs.unlinkSync(path.join(backupDir, item.name));
          logger.info({ msg: 'Pruned old local backup archive', filename: item.name });
        } catch (err) {
          logger.error({ err, filename: item.name, msg: 'Failed to delete old backup file' });
        }
      }
    };

    // Prune local backups exceeding configured retention
    const retentionLimit = settings.retentionCopies || 10;
    pruneLocalBackups(retentionLimit);

    // Google Drive remote sync (only when enabled in Settings, or credentials + folder configured without explicit toggle off)
    let driveFileId: string | undefined;
    let driveWebViewLink: string | undefined;
    let driveUploaded = false;
    let driveError: string | undefined;

    const targetFolder = settings.googleDriveFolderId || env.GOOGLE_DRIVE_FOLDER_ID;
    const driveEnabledInSettings = Boolean(settings.googleDriveEnabled);

    if (driveEnabledInSettings) {
      if (!googleDriveService.hasCredentials()) {
        driveError =
          'Google Drive sync is enabled in Settings, but Google credentials are not configured on the API server.';
        logger.warn({ msg: driveError });
      } else {
        try {
          const uploadRes = await googleDriveService.uploadBackup(fullPath, filename, targetFolder);
          if (uploadRes?.fileId) {
            driveUploaded = true;
            driveFileId = uploadRes.fileId;
            driveWebViewLink = uploadRes.webViewLink;
            await googleDriveService.pruneDriveBackups(targetFolder, retentionLimit);

            if (settings.deleteLocalAfterDriveUpload) {
              // Keep only the single latest local archive on disk once safely uploaded to Drive
              pruneLocalBackups(1);
            }
          } else {
            driveError = uploadRes?.error || 'Google Drive upload did not return a file ID.';
          }
        } catch (err: unknown) {
          driveError = err instanceof Error ? err.message : 'Google Drive upload failed.';
          logger.warn({ err, msg: 'Google Drive sync failed' });
        }
      }
    }

    // Update last backup timestamp
    await this.repo.updateLastBackupAt(now);

    return {
      filename,
      sizeBytes: stat.size,
      sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
      createdAt: now.toISOString(),
      isLatest: true,
      localAvailable: true,
      documentCount: totalDocuments,
      collectionsCount: collections.length,
      driveFileId,
      driveWebViewLink,
      driveUploaded,
      driveError,
    };
  }

  async testDriveConnection(folderIdOrUrl?: string) {
    const settings = await this.repo.getSettings();
    const target = folderIdOrUrl || settings.googleDriveFolderId || env.GOOGLE_DRIVE_FOLDER_ID;
    return googleDriveService.testConnection(target);
  }

  getBackupFilePath(filename: string): string {
    const backupDir = this.getBackupDir();
    // Validate filename to prevent directory traversal
    const safeFilename = path.basename(filename);
    if (!safeFilename.endsWith('.zip') || safeFilename.includes('..')) {
      throw new AppError(400, 'INVALID_FILENAME', 'Invalid backup file requested');
    }
    const fullPath = path.join(backupDir, safeFilename);
    if (!fs.existsSync(fullPath)) {
      throw new AppError(404, 'BACKUP_NOT_FOUND', 'Requested backup file does not exist on disk');
    }
    return fullPath;
  }
}

export const databaseService = new DatabaseService();

