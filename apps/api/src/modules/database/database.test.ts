import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { app } from '../../app.js';
import { setupTestDb, teardownTestDb, clearTestDb } from '../../test/setup.js';
import { UserModel } from '../users/user.model.js';
import { hashPassword } from '../../core/security/password.js';
import AdmZip from 'adm-zip';
import { extractDriveFolderId, googleDriveService } from '../../config/drive.js';
import { databaseService, parseBackupFilenameMetadata } from './database.service.js';
import { UserRole, UserStatus } from '@cabledesk/shared';
import { env } from '../../config/env.js';

describe('Database Backup & Google Drive Sync Integration Tests', () => {
  let superAdminToken: string;
  let tempBackupDir: string;
  let originalBackupDir: string;

  beforeAll(async () => {
    await setupTestDb();
    originalBackupDir = env.BACKUP_DIR;
  });

  afterAll(async () => {
    env.BACKUP_DIR = originalBackupDir;
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    tempBackupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dcv-backups-'));
    env.BACKUP_DIR = tempBackupDir;

    const passwordHash = await hashPassword('AdminPass123!');
    await UserModel.create({
      name: 'Super Admin',
      email: 'super@backup-test.com',
      phone: '9999999999',
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      passwordHash,
      permissions: ['*'],
    });

    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'super@backup-test.com', password: 'AdminPass123!' });
    superAdminToken = (loginRes.body as { data: { accessToken: string } }).data.accessToken;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (tempBackupDir && fs.existsSync(tempBackupDir)) {
      fs.rmSync(tempBackupDir, { recursive: true, force: true });
    }
  });

  it('extractDriveFolderId accurately extracts folder IDs from share links and raw IDs', () => {
    expect(
      extractDriveFolderId('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz?usp=sharing')
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');
    expect(
      extractDriveFolderId('https://drive.google.com/drive/u/0/folders/1XyZ987_654-321AbCdEf')
    ).toBe('1XyZ987_654-321AbCdEf');
    expect(extractDriveFolderId('https://drive.google.com/open?id=1OpenLinkFolderId123456')).toBe(
      '1OpenLinkFolderId123456'
    );
    expect(extractDriveFolderId('1RawFolderId_1234567890')).toBe('1RawFolderId_1234567890');
  });

  it('parseBackupFilenameMetadata accurately extracts triggerType and IST timestamp', () => {
    const manualMeta = parseBackupFilenameMetadata(
      'cabledesk-backup_2026-12-01_22-10-50-123_IST_manual.zip'
    );
    expect(manualMeta.triggerType).toBe('manual');
    expect(manualMeta.createdAt).toBe(new Date('2026-12-01T22:10:50.123+05:30').toISOString());

    const autoMeta = parseBackupFilenameMetadata(
      'cabledesk-backup_2026-12-01_02-00-00-000_IST_auto.zip'
    );
    expect(autoMeta.triggerType).toBe('auto');
    expect(autoMeta.createdAt).toBe(new Date('2026-12-01T02:00:00.000+05:30').toISOString());

    const legacyMeta = parseBackupFilenameMetadata('cabledesk-backup_2026-12-01T15-31-00-123Z.zip');
    expect(legacyMeta.triggerType).toBe('legacy');
    expect(legacyMeta.createdAt).toBe('2026-12-01T15:31:00.123Z');
  });

  it('saves Drive link in Settings and uploads manual & auto backups into that exact folder', async () => {
    const folderLink = 'https://drive.google.com/drive/folders/1MyBackupFolderLink123?usp=drive_link';

    const saveRes = await request(app)
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        googleDriveEnabled: true,
        googleDriveFolderId: folderLink,
        googleDriveEmail: 'owner@gmail.com',
        retentionCopies: 5,
        deleteLocalAfterDriveUpload: true,
      });
    expect(saveRes.status).toBe(200);

    vi.spyOn(googleDriveService, 'hasCredentials').mockReturnValue(true);
    vi.spyOn(googleDriveService, 'getAuthMode').mockReturnValue('oauth2');
    const uploadSpy = vi.spyOn(googleDriveService, 'uploadBackup').mockResolvedValue({
      fileId: 'drive-file-001',
      webViewLink: 'https://drive.google.com/file/d/drive-file-001/view',
    });
    const pruneSpy = vi.spyOn(googleDriveService, 'pruneDriveBackups').mockResolvedValue(0);

    // 1. Trigger Manual Backup via API endpoint
    const manualRes = await request(app)
      .post('/api/v1/database/backups/create')
      .set('Authorization', `Bearer ${superAdminToken}`);

    expect(manualRes.status).toBe(201);
    const manualData = (
      manualRes.body as {
        data: {
          filename: string;
          triggerType: string;
          driveUploaded: boolean;
          driveFileId: string;
          driveWebViewLink: string;
        };
      }
    ).data;

    expect(manualData.triggerType).toBe('manual');
    expect(manualData.filename).toMatch(/_IST_manual\.zip$/);
    expect(manualData.driveUploaded).toBe(true);
    expect(manualData.driveFileId).toBe('drive-file-001');
    expect(uploadSpy).toHaveBeenCalledWith(
      expect.stringContaining(manualData.filename),
      manualData.filename,
      folderLink
    );
    expect(pruneSpy).toHaveBeenCalledWith(folderLink, 5);

    // 2. Trigger Auto Backup path (same databaseService.createBackup('auto') called by backup.job.ts)
    uploadSpy.mockClear();
    uploadSpy.mockResolvedValue({
      fileId: 'drive-file-002',
      webViewLink: 'https://drive.google.com/file/d/drive-file-002/view',
    });

    // Wait 5ms so timestamp filename differs
    await new Promise((r) => setTimeout(r, 5));
    const autoRecord = await databaseService.createBackup('auto');
    expect(autoRecord.triggerType).toBe('auto');
    expect(autoRecord.filename).toMatch(/_IST_auto\.zip$/);
    expect(autoRecord.driveUploaded).toBe(true);
    expect(autoRecord.driveFileId).toBe('drive-file-002');
    expect(uploadSpy).toHaveBeenCalledWith(
      expect.stringContaining(autoRecord.filename),
      autoRecord.filename,
      folderLink
    );

    // Verify manifest.json inside generated archive records triggerType and IST timestamp
    const zip = new AdmZip(path.join(tempBackupDir, autoRecord.filename));
    const manifestRaw = zip.readAsText('manifest.json');
    const manifest = JSON.parse(manifestRaw) as { triggerType: string; createdAtIST: string };
    expect(manifest.triggerType).toBe('auto');
    expect(manifest.createdAtIST).toContain('IST');

    // Because deleteLocalAfterDriveUpload is true, only 1 latest local archive should remain on disk
    const localFiles = fs.readdirSync(tempBackupDir).filter((f) => f.endsWith('.zip'));
    expect(localFiles).toHaveLength(1);

    // 3. Verify getBackupStatus merges cloud-only Drive files with local file
    vi.spyOn(googleDriveService, 'listBackups').mockResolvedValue([
      {
        fileId: 'drive-file-002',
        filename: autoRecord.filename,
        sizeBytes: autoRecord.sizeBytes,
        createdAt: autoRecord.createdAt,
        webViewLink: 'https://drive.google.com/file/d/drive-file-002/view',
      },
      {
        fileId: 'drive-file-001',
        filename: manualData.filename,
        sizeBytes: 2048,
        createdAt: new Date(Date.now() - 10000).toISOString(),
        webViewLink: 'https://drive.google.com/file/d/drive-file-001/view',
      },
    ]);

    const statusRes = await request(app)
      .get('/api/v1/database/backups')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(statusRes.status).toBe(200);
    const statusData = (
      statusRes.body as {
        data: {
          driveBackupEnabled: boolean;
          googleDriveFolderId: string;
          backups: Array<{
            filename: string;
            triggerType: string;
            localAvailable: boolean;
            driveUploaded: boolean;
            driveWebViewLink?: string;
          }>;
        };
      }
    ).data;

    expect(statusData.driveBackupEnabled).toBe(true);
    expect(statusData.googleDriveFolderId).toBe(folderLink);
    expect(statusData.backups).toHaveLength(2);
    expect(statusData.backups.some((b) => b.triggerType === 'auto' && b.localAvailable === true)).toBe(true);
    expect(
      statusData.backups.some(
        (b) => b.triggerType === 'manual' && b.localAvailable === false && b.driveUploaded === true
      )
    ).toBe(true);
  });

  it('skips Google Drive upload when googleDriveEnabled is false in Settings', async () => {
    vi.spyOn(googleDriveService, 'hasCredentials').mockReturnValue(true);
    const uploadSpy = vi.spyOn(googleDriveService, 'uploadBackup');

    const res = await request(app)
      .post('/api/v1/database/backups/create')
      .set('Authorization', `Bearer ${superAdminToken}`);

    expect(res.status).toBe(201);
    expect((res.body as { data: { driveUploaded: boolean } }).data.driveUploaded).toBe(false);
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('returns accurate database storage quota, footprint bytes, and collections breakdown', async () => {
    const res = await request(app)
      .get('/api/v1/database/stats')
      .set('Authorization', `Bearer ${superAdminToken}`);

    expect(res.status).toBe(200);
    const stats = (
      res.body as {
        data: {
          totalSizeBytes: number;
          storageSizeBytes: number;
          indexSizeBytes: number;
          quotaTotalBytes: number;
          quotaUsedBytes: number;
          quotaUsagePercent: number;
          latencyMs: number;
          collectionsBreakdown: Array<{ name: string; documents: number; totalSizeBytes: number }>;
        };
      }
    ).data;

    expect(stats.totalSizeBytes).toBeGreaterThan(0);
    expect(stats.quotaTotalBytes).toBeGreaterThan(0);
    expect(stats.quotaUsedBytes).toBe(stats.totalSizeBytes);
    expect(stats.quotaUsagePercent).toBeGreaterThanOrEqual(0);
    expect(stats.quotaUsagePercent).toBeLessThanOrEqual(100);
    expect(typeof stats.latencyMs).toBe('number');
    expect(Array.isArray(stats.collectionsBreakdown)).toBe(true);
    expect(stats.collectionsBreakdown.some((c) => c.name === 'users' && c.documents >= 1)).toBe(true);
  });
});
