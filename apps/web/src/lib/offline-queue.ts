import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { apiClient } from './api-client';
import { type PaymentMethod, PaymentSource } from '@cabledesk/shared';

export interface OfflinePaymentItem {
  idempotencyKey: string;
  clientId: string;
  clientName: string;
  clientCode: string;
  amountMinor: number;
  method: PaymentMethod;
  targetMonth: {
    year: number;
    month: number;
  };
  referenceNo?: string;
  remarks?: string;
  queuedAt: number;
  status: 'PENDING' | 'SYNCING' | 'FAILED';
  error?: string;
}

interface CableDeskDB extends DBSchema {
  'offline-payments': {
    key: string;
    value: OfflinePaymentItem;
    indexes: { 'by-queued': number };
  };
}

const DB_NAME = 'cabledesk-offline-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<CableDeskDB>> | null = null;

function getDb(): Promise<IDBPDatabase<CableDeskDB>> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('IndexedDB is only available in browser'));
  }

  if (!dbPromise) {
    dbPromise = openDB<CableDeskDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('offline-payments')) {
          const store = db.createObjectStore('offline-payments', {
            keyPath: 'idempotencyKey',
          });
          store.createIndex('by-queued', 'queuedAt');
        }
      },
    });
  }

  return dbPromise;
}

/**
 * Enqueues a collection made while offline into IndexedDB.
 */
export async function enqueueOfflinePayment(
  item: Omit<OfflinePaymentItem, 'queuedAt' | 'status'>
): Promise<OfflinePaymentItem> {
  const db = await getDb();
  const record: OfflinePaymentItem = {
    ...item,
    queuedAt: Date.now(),
    status: 'PENDING',
  };

  await db.put('offline-payments', record);
  return record;
}

/**
 * Gets all pending offline payments sorted by queued time.
 */
export async function getOfflineQueue(): Promise<OfflinePaymentItem[]> {
  const db = await getDb();
  const items = await db.getAllFromIndex('offline-payments', 'by-queued');
  return items;
}

/**
 * Removes a synced payment from the offline queue.
 */
export async function removeOfflinePayment(idempotencyKey: string): Promise<void> {
  const db = await getDb();
  await db.delete('offline-payments', idempotencyKey);
}

/**
 * Syncs all pending offline payments to the backend.
 */
export async function syncOfflineQueue(): Promise<{ synced: number; failed: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }

  const items = await getOfflineQueue();
  let synced = 0;
  let failed = 0;

  for (const item of items) {
    try {
      await apiClient('/api/v1/payments', {
        method: 'POST',
        body: JSON.stringify({
          clientId: item.clientId,
          amountMinor: item.amountMinor,
          method: item.method,
          targetMonth: item.targetMonth,
          referenceNo: item.referenceNo,
          remarks: item.remarks ? `${item.remarks} [Synced from offline]` : '[Synced from offline]',
          idempotencyKey: item.idempotencyKey,
          source: PaymentSource.OFFLINE_SYNC,
        }),
      });

      await removeOfflinePayment(item.idempotencyKey);
      synced++;
    } catch {
      failed++;
    }
  }

  return { synced, failed };
}

// Auto-sync on reconnection
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void syncOfflineQueue();
  });
}
