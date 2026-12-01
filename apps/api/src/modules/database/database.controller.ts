import type { Request, Response } from 'express';
import { databaseService, type DatabaseService } from './database.service.js';
import { logger } from '../../config/logger.js';

export class DatabaseController {
  constructor(private readonly service: DatabaseService = databaseService) {}

  getStats = async (_req: Request, res: Response): Promise<void> => {
    try {
      const stats = await this.service.getDatabaseStats();
      res.status(200).json({ success: true, data: stats });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      logger.error({ err, msg: 'Failed to retrieve database stats' });
      res.status(error.status || 500).json({
        success: false,
        error: {
          code: error.code || 'INTERNAL_ERROR',
          message: error.message || 'Failed to retrieve database storage statistics',
        },
      });
    }
  };

  getBackups = async (_req: Request, res: Response): Promise<void> => {
    try {
      const backups = await this.service.getBackupStatus();
      res.status(200).json({ success: true, data: backups });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      logger.error({ err, msg: 'Failed to retrieve database backup status' });
      res.status(error.status || 500).json({
        success: false,
        error: {
          code: error.code || 'INTERNAL_ERROR',
          message: error.message || 'Failed to retrieve backup records',
        },
      });
    }
  };

  createBackup = async (_req: Request, res: Response): Promise<void> => {
    try {
      const record = await this.service.createBackup('manual');
      const driveSuffix = record.driveUploaded
        ? ' and uploaded to Google Drive!'
        : record.driveError
          ? ` locally (Google Drive upload failed: ${record.driveError})`
          : '.';
      res.status(201).json({
        success: true,
        data: record,
        message: `Manual database backup created (${record.sizeMB} MB, ${record.documentCount} documents)${driveSuffix}`,
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      logger.error({ err, msg: 'Failed to create database backup' });
      res.status(error.status || 500).json({
        success: false,
        error: {
          code: error.code || 'BACKUP_FAILED',
          message: error.message || 'Failed to create database backup archive',
        },
      });
    }
  };

  downloadBackup = async (req: Request, res: Response): Promise<void> => {
    try {
      const filename = req.params['filename'] as string;
      const filePath = this.service.getBackupFilePath(filename);
      res.download(filePath, filename);
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 404).json({
        success: false,
        error: {
          code: error.code || 'FILE_NOT_FOUND',
          message: error.message || 'Backup file not found',
        },
      });
    }
  };

  testDrive = async (req: Request, res: Response): Promise<void> => {
    try {
      const folderIdOrUrl = req.body?.folderId as string | undefined;
      const result = await this.service.testDriveConnection(folderIdOrUrl);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err: unknown) {
      const error = err as { status?: number; code?: string; message?: string };
      res.status(error.status || 500).json({
        success: false,
        error: {
          code: error.code || 'DRIVE_TEST_FAILED',
          message: error.message || 'Failed to test Google Drive connection',
        },
      });
    }
  };
}

export const databaseController = new DatabaseController();

