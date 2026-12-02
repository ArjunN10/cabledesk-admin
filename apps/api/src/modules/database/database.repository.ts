import mongoose from 'mongoose';
import { SettingModel, getSettings, type SettingDocument } from '../settings/setting.model.js';
import { AppError } from '../../core/errors/app-error.js';
import type { CollectionStorageInfo } from './database.types.js';

export interface RawMongoStats {
  db: string;
  collections: number;
  objects: number;
  avgObjSize: number;
  dataSize: number;
  storageSize: number;
  indexes: number;
  indexSize: number;
  totalSize?: number;
  fsUsedSize?: number;
  fsTotalSize?: number;
  latencyMs: number;
  ok: number;
}

export class DatabaseRepository {
  async getDbStats(): Promise<RawMongoStats> {
    const db = mongoose.connection.db;
    if (!db) {
      throw new AppError(503, 'DATABASE_DISCONNECTED', 'Database connection not available');
    }
    const pingStart = Date.now();
    await db.admin().ping();
    const latencyMs = Date.now() - pingStart;
    const stats = await db.stats();
    return {
      ...(stats as unknown as Omit<RawMongoStats, 'latencyMs'>),
      latencyMs,
    };
  }

  async getCollectionsBreakdown(): Promise<CollectionStorageInfo[]> {
    const db = mongoose.connection.db;
    if (!db) return [];

    const colls = await db.listCollections().toArray();
    const userColls = colls.filter((c) => !c.name.startsWith('system.') && c.type !== 'view');

    const results = await Promise.all(
      userColls.map(async (c): Promise<CollectionStorageInfo | null> => {
        try {
          const s = (await db.command({ collStats: c.name })) as {
            count?: number;
            size?: number;
            storageSize?: number;
            totalIndexSize?: number;
          };
          const storageSizeBytes = s.storageSize || 0;
          const indexSizeBytes = s.totalIndexSize || 0;
          return {
            name: c.name,
            documents: s.count || 0,
            dataSizeBytes: s.size || 0,
            storageSizeBytes,
            indexSizeBytes,
            totalSizeBytes: storageSizeBytes + indexSizeBytes,
          };
        } catch {
          return null;
        }
      })
    );

    return results
      .filter((item): item is CollectionStorageInfo => item !== null)
      .sort((a, b) => b.totalSizeBytes - a.totalSizeBytes);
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

