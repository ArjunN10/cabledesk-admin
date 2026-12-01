import fs from 'fs';
import path from 'path';
import { google, type drive_v3 } from 'googleapis';
import { env } from './env.js';
import { logger } from './logger.js';

export interface DriveTestResult {
  ok: boolean;
  folderId?: string;
  folderName?: string;
  serviceAccount?: string;
  error?: string;
  message?: string;
}

export function extractDriveFolderId(input?: string | null): string | undefined {
  if (!input) return undefined;
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  // Match /folders/1a2b3c4d... or /drive/u/0/folders/1a2b3c4d...
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch && folderMatch[1]) {
    return folderMatch[1];
  }

  // Match ?id=1a2b3c4d...
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (queryMatch && queryMatch[1]) {
    return queryMatch[1];
  }

  // If already a folder ID (typically 25-45 alphanumeric characters)
  if (/^[a-zA-Z0-9_-]{15,100}$/.test(trimmed)) {
    return trimmed;
  }

  return trimmed;
}

export class GoogleDriveService {
  private driveClient: drive_v3.Drive | null = null;
  private cachedServiceAccountEmail: string | undefined = undefined;

  getServiceAccountEmail(): string | undefined {
    if (this.cachedServiceAccountEmail) return this.cachedServiceAccountEmail;
    if (env.GOOGLE_SERVICE_ACCOUNT_EMAIL) return env.GOOGLE_SERVICE_ACCOUNT_EMAIL;

    // Check service account json file if exists
    const keyPath = this.resolveKeyPath();
    if (keyPath && fs.existsSync(keyPath)) {
      try {
        const raw = fs.readFileSync(keyPath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed.client_email) {
          this.cachedServiceAccountEmail = parsed.client_email as string;
          return this.cachedServiceAccountEmail;
        }
      } catch {
        // ignore
      }
    }
    return undefined;
  }

  private resolveKeyPath(): string | null {
    if (env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH) {
      const explicit = path.resolve(process.cwd(), env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH);
      if (fs.existsSync(explicit)) return explicit;
    }
    const defaultPaths = [
      path.resolve(process.cwd(), 'service-account.json'),
      path.resolve(process.cwd(), 'google-credentials.json'),
      path.resolve(process.cwd(), 'apps/api/service-account.json'),
    ];
    for (const p of defaultPaths) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  hasCredentials(): boolean {
    if (env.NODE_ENV === 'test') return false;
    if (this.resolveKeyPath()) return true;
    if (env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) return true;
    if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN) return true;
    return false;
  }

  getAuthMode(): 'service_account' | 'oauth2' | 'none' {
    if (env.NODE_ENV === 'test') return 'none';
    if (this.resolveKeyPath() || (env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY)) {
      return 'service_account';
    }
    if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN) {
      return 'oauth2';
    }
    return 'none';
  }

  private getDriveClient(): drive_v3.Drive | null {
    if (env.NODE_ENV === 'test') {
      return null;
    }

    if (this.driveClient) {
      return this.driveClient;
    }

    try {
      // 1. Service Account via JSON key file
      const keyPath = this.resolveKeyPath();
      if (keyPath) {
        const auth = new google.auth.GoogleAuth({
          keyFile: keyPath,
          scopes: ['https://www.googleapis.com/auth/drive'],
        });
        this.driveClient = google.drive({ version: 'v3', auth });
        this.getServiceAccountEmail();
        logger.info({ msg: 'Google Drive initialized using Service Account JSON file', keyPath });
        return this.driveClient;
      }

      // 2. Service Account via environment variables
      if (env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY) {
        const privateKey = env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.replace(/\\n/g, '\n');
        const auth = new google.auth.JWT({
          email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
          key: privateKey,
          scopes: ['https://www.googleapis.com/auth/drive'],
        });
        this.cachedServiceAccountEmail = env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
        this.driveClient = google.drive({ version: 'v3', auth });
        logger.info({
          msg: 'Google Drive initialized using Service Account environment credentials',
          email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
        });
        return this.driveClient;
      }

      // 3. User OAuth2 with Refresh Token
      if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REFRESH_TOKEN) {
        const oauth2Client = new google.auth.OAuth2(
          env.GOOGLE_CLIENT_ID,
          env.GOOGLE_CLIENT_SECRET,
          env.GOOGLE_REDIRECT_URI || 'http://localhost:4000/api/v1/auth/google/callback'
        );
        oauth2Client.setCredentials({ refresh_token: env.GOOGLE_REFRESH_TOKEN });
        this.driveClient = google.drive({ version: 'v3', auth: oauth2Client });
        logger.info({ msg: 'Google Drive initialized using OAuth2 refresh token' });
        return this.driveClient;
      }

      return null;
    } catch (err) {
      logger.error({ err, msg: 'Failed to initialize Google Drive client' });
      return null;
    }
  }

  /**
   * Tests the connection to Google Drive and verifies target folder access permissions.
   */
  async testConnection(rawFolderIdOrUrl?: string): Promise<DriveTestResult> {
    const drive = this.getDriveClient();
    const serviceAccount = this.getServiceAccountEmail();

    if (!drive) {
      return {
        ok: false,
        serviceAccount,
        error: 'NO_CREDENTIALS',
        message:
          'Google Cloud credentials not found. Configure GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY in .env or provide service-account.json.',
      };
    }

    const folderId = extractDriveFolderId(rawFolderIdOrUrl || env.GOOGLE_DRIVE_FOLDER_ID);

    if (!folderId) {
      return {
        ok: true,
        serviceAccount,
        message:
          'Google Drive client authenticated successfully! Please specify a shared Target Folder ID or Folder Link to verify upload destination.',
      };
    }

    try {
      const res = await drive.files.get({
        fileId: folderId,
        fields: 'id, name, mimeType, capabilities, trashed',
        supportsAllDrives: true,
      });

      if (res.data.trashed) {
        return {
          ok: false,
          folderId,
          serviceAccount,
          error: 'FOLDER_TRASHED',
          message: `The specified Google Drive folder "${res.data.name}" is currently in Trash.`,
        };
      }

      const canAddChildren = res.data.capabilities?.canAddChildren ?? true;

      return {
        ok: true,
        folderId,
        folderName: res.data.name || 'Google Drive Folder',
        serviceAccount,
        message: canAddChildren
          ? `Verified! Folder "${res.data.name}" is accessible with write/upload permissions.`
          : `Folder "${res.data.name}" found, but write permissions may be restricted. Ensure the folder is shared as "Editor".`,
      };
    } catch (err: unknown) {
      const errorObj = err as { code?: number; message?: string };
      logger.error({ err, folderId, msg: 'Google Drive test connection failed' });

      if (errorObj.code === 404) {
        return {
          ok: false,
          folderId,
          serviceAccount,
          error: 'FOLDER_NOT_FOUND',
          message: `Google Drive Folder ID "${folderId}" was not found or has not been shared with the service account (${serviceAccount || 'CRM Bot'}). Please share the folder as "Editor".`,
        };
      }

      return {
        ok: false,
        folderId,
        serviceAccount,
        error: 'CONNECTION_ERROR',
        message: errorObj.message || 'Failed to connect to Google Drive folder.',
      };
    }
  }

  /**
   * Uploads an archive file to Google Drive.
   */
  async uploadBackup(
    filePath: string,
    filename: string,
    rawFolderIdOrUrl?: string
  ): Promise<{ fileId?: string; webViewLink?: string; error?: string } | null> {
    const drive = this.getDriveClient();
    if (!drive) {
      logger.info({
        msg: 'Google Drive credentials not configured or in test mode; skipping remote upload',
        filename,
      });
      return {
        error:
          'Google Drive credentials not configured on server. Set OAuth2 (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN) or Service Account env variables.',
      };
    }

    const folderId = extractDriveFolderId(rawFolderIdOrUrl || env.GOOGLE_DRIVE_FOLDER_ID);

    try {
      const fileMetadata: { name: string; parents?: string[] } = {
        name: filename,
      };

      if (folderId) {
        fileMetadata.parents = [folderId];
      }

      const media = {
        mimeType: 'application/zip',
        body: fs.createReadStream(filePath),
      };

      const response = await drive.files.create({
        requestBody: fileMetadata,
        media,
        fields: 'id, name, webViewLink, webContentLink',
        supportsAllDrives: true,
      });

      const fileId = response.data.id || '';
      const webViewLink = response.data.webViewLink || undefined;

      logger.info({
        msg: 'Backup successfully uploaded to Google Drive',
        fileId,
        filename,
        folderId,
        webViewLink,
      });

      return { fileId, webViewLink };
    } catch (err: unknown) {
      const errObj = err as { message?: string };
      const rawMessage = errObj?.message || 'Failed to upload backup to Google Drive';
      const friendlyMessage = rawMessage.toLowerCase().includes('storage quota')
        ? 'Google Service Accounts have 0 GB Drive quota for personal "My Drive" folders. Switch server credentials to OAuth2 (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN) or use a Google Workspace Shared Drive.'
        : rawMessage;

      logger.error({ err, filename, folderId, msg: 'Failed to upload backup to Google Drive' });
      return { error: friendlyMessage };
    }
  }

  /**
   * Lists existing backup archives stored in the target Google Drive folder.
   */
  async listBackups(
    rawFolderIdOrUrl?: string,
    limit = 20
  ): Promise<
    Array<{
      fileId: string;
      filename: string;
      sizeBytes: number;
      createdAt: string;
      webViewLink?: string;
    }>
  > {
    const drive = this.getDriveClient();
    if (!drive) return [];

    const folderId = extractDriveFolderId(rawFolderIdOrUrl || env.GOOGLE_DRIVE_FOLDER_ID);

    try {
      const queryParts = ["name contains 'cabledesk-backup_'", 'trashed = false'];
      if (folderId) {
        queryParts.push(`'${folderId}' in parents`);
      }

      const listRes = await drive.files.list({
        q: queryParts.join(' and '),
        fields: 'files(id, name, size, createdTime, webViewLink)',
        orderBy: 'createdTime desc',
        pageSize: Math.min(50, Math.max(1, limit)),
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });

      return (listRes.data.files || [])
        .filter((f) => Boolean(f.id && f.name))
        .map((f) => ({
          fileId: f.id!,
          filename: f.name!,
          sizeBytes: f.size ? parseInt(f.size, 10) : 0,
          createdAt: f.createdTime || new Date().toISOString(),
          webViewLink: f.webViewLink || undefined,
        }));
    } catch (err) {
      logger.error({ err, folderId, msg: 'Failed to list Google Drive backups' });
      return [];
    }
  }

  /**
   * Prunes older backups on Google Drive to maintain retention limit.
   */
  async pruneDriveBackups(rawFolderIdOrUrl?: string, retentionCopies = 10): Promise<number> {
    const drive = this.getDriveClient();
    if (!drive) return 0;

    const folderId = extractDriveFolderId(rawFolderIdOrUrl || env.GOOGLE_DRIVE_FOLDER_ID);

    try {
      const queryParts = ["name contains 'cabledesk-backup_'", 'trashed = false'];
      if (folderId) {
        queryParts.push(`'${folderId}' in parents`);
      }

      const listRes = await drive.files.list({
        q: queryParts.join(' and '),
        fields: 'files(id, name, createdTime)',
        orderBy: 'createdTime desc',
        pageSize: 50,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });

      const files = listRes.data.files || [];
      if (files.length <= retentionCopies) {
        return 0;
      }

      const filesToDelete = files.slice(retentionCopies);
      let deletedCount = 0;

      for (const file of filesToDelete) {
        if (file.id) {
          await drive.files.delete({ fileId: file.id, supportsAllDrives: true });
          deletedCount += 1;
        }
      }

      logger.info({
        msg: 'Google Drive backup retention pruning completed',
        deletedCount,
      });
      return deletedCount;
    } catch (err) {
      logger.error({ err, msg: 'Error pruning old Google Drive backups' });
      return 0;
    }
  }
}

export const googleDriveService = new GoogleDriveService();
