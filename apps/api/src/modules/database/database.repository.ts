import mongoose from 'mongoose';
import { SettingModel, getSettings, type SettingDocument } from '../settings/setting.model.js';
import { AppError } from '../../core/errors/app-error.js';

export interface RawMongoStats {
  db: string;
  collections: number;
  objects: number;
  avgObjSize: number;
  dataSize: number;
  storageSize: number;
  indexes: number;
  indexSize: number;
  totalSize: number;
  fsUsedSize?: number;
  fsTotalSize?: number;
  ok: number;
}

export class DatabaseRepository {
  async getDbStats(): Promise<RawMongoStats> {
    const db = mongoose.connection.db;
    if (!db) {
      throw new AppError(503, 'DATABASE_DISCONNECTED', 'Database connection not available');
    }
    const stats = await db.stats();
    return stats as unknown as RawMongoStats;
  }

  async listCollections(): Promise<string[]> {
    const db = mongoose.connection.db;
    if (!db) {
      throw new AppError(503, 'DATABASE_DISCONNECTED', 'Database connection not available');
    }
    const colls = await db.listCollections().toArray();
    return colls
      .map((c) => c.name)
      .filter((name) => !name.startsWith('system.'));
  }

  async dumpCollection(collectionName: string): Promise<Record<string, unknown>[]> {
    const db = mongoose.connection.db;
    if (!db) {
      throw new AppError(503, 'DATABASE_DISCONNECTED', 'Database connection not available');
    }
    return db.collection(collectionName).find({}).toArray();
  }

  async getSettings(): Promise<SettingDocument> {
    return getSettings();
  }

  async updateLastBackupAt(date: Date): Promise<SettingDocument> {
    const settings = await getSettings();
    settings.lastBackupAt = date;
    await settings.save();
    return settings;
  }
}

export const databaseRepository = new DatabaseRepository();

