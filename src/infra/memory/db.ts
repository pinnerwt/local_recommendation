import { type IDBPDatabase, openDB } from 'idb';
import {
  DB_NAME,
  DB_VERSION,
  type MemoryDBSchema,
  type StoreName,
} from './stores.ts';
import { createLogger } from '../logging/logger.ts';

const log = createLogger('memory:db');

let dbInstance: IDBPDatabase<MemoryDBSchema> | null = null;
let dbDisabled = false;

export function isDbDisabled(): boolean {
  return dbDisabled;
}

export async function openDatabase(): Promise<IDBPDatabase<MemoryDBSchema>> {
  if (dbInstance) return dbInstance;

  try {
    dbInstance = await openDB<MemoryDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
      if (!db.objectStoreNames.contains('signals')) {
        const signals = db.createObjectStore('signals', {
          keyPath: 'id',
          autoIncrement: true,
        });
        signals.createIndex('by-timestamp', 'timestamp');
        signals.createIndex('by-domain', 'domain');
        signals.createIndex('by-domain-timestamp', ['domain', 'timestamp']);
      }

      if (!db.objectStoreNames.contains('history')) {
        const history = db.createObjectStore('history', { keyPath: 'url' });
        history.createIndex('by-lastVisit', 'lastVisit');
        history.createIndex('by-domain', 'domain');
        history.createIndex('by-updatedAt', 'updatedAt');
      }

      if (!db.objectStoreNames.contains('pageSummaries')) {
        const summaries = db.createObjectStore('pageSummaries', {
          keyPath: 'url',
        });
        summaries.createIndex('by-extractedAt', 'extractedAt');
      }

      if (!db.objectStoreNames.contains('temporalPatterns')) {
        const patterns = db.createObjectStore('temporalPatterns', {
          keyPath: 'id',
          autoIncrement: true,
        });
        patterns.createIndex('by-timeSlot', 'timeSlot');
        patterns.createIndex('by-detectedAt', 'detectedAt');
      }

      if (!db.objectStoreNames.contains('feedback')) {
        const feedback = db.createObjectStore('feedback', {
          keyPath: 'id',
          autoIncrement: true,
        });
        feedback.createIndex('by-timestamp', 'timestamp');
        feedback.createIndex('by-updatedAt', 'updatedAt');
      }

      if (!db.objectStoreNames.contains('embeddings')) {
        const embeddings = db.createObjectStore('embeddings', {
          keyPath: 'version',
          autoIncrement: true,
        });
        embeddings.createIndex('by-createdAt', 'createdAt');
        embeddings.createIndex('by-updatedAt', 'updatedAt');
      }

      if (!db.objectStoreNames.contains('trendingContent')) {
        const trending = db.createObjectStore('trendingContent', {
          keyPath: 'url',
        });
        trending.createIndex('by-addedAt', 'addedAt');
      }

      if (!db.objectStoreNames.contains('topicPreferences')) {
        const topicPreferences = db.createObjectStore('topicPreferences', {
          keyPath: 'topic',
        });
        topicPreferences.createIndex('by-updatedAt', 'updatedAt');
      }

      if (!db.objectStoreNames.contains('vectorEntries')) {
        const vectorEntries = db.createObjectStore('vectorEntries', {
          keyPath: 'id',
        });
        vectorEntries.createIndex('by-lastSeen', 'metadata.lastSeen');
      }

      if (!db.objectStoreNames.contains('emotionPreferences')) {
        const emotionPreferences = db.createObjectStore('emotionPreferences', {
          keyPath: 'id',
        });
        emotionPreferences.createIndex('by-timestamp', 'timestamp');
      }
    },
  });
  } catch (err) {
    log.error('database initialization failed', err);
    dbDisabled = true;
    throw err;
  }

  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function resetDatabaseInstance(): void {
  dbInstance = null;
  dbDisabled = false;
}

export function forceDisableDatabase(): void {
  dbDisabled = true;
}

export async function put<S extends StoreName>(
  storeName: S,
  record: MemoryDBSchema[S]['value'],
): Promise<MemoryDBSchema[S]['key']> {
  const db = await openDatabase();
  return db.put(storeName, record) as Promise<MemoryDBSchema[S]['key']>;
}

export async function get<S extends StoreName>(
  storeName: S,
  key: MemoryDBSchema[S]['key'],
): Promise<MemoryDBSchema[S]['value'] | undefined> {
  const db = await openDatabase();
  return db.get(storeName, key);
}

export async function del<S extends StoreName>(
  storeName: S,
  key: MemoryDBSchema[S]['key'],
): Promise<void> {
  const db = await openDatabase();
  await db.delete(storeName, key);
}

export async function bulkPut<S extends StoreName>(
  storeName: S,
  records: MemoryDBSchema[S]['value'][],
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readwrite');
  const store = tx.objectStore(storeName);
  for (const record of records) {
    store.put(record);
  }
  await tx.done;
}

export async function clear<S extends StoreName>(
  storeName: S,
): Promise<void> {
  const db = await openDatabase();
  await db.clear(storeName);
}

export async function count<S extends StoreName>(
  storeName: S,
): Promise<number> {
  const db = await openDatabase();
  return db.count(storeName);
}

export async function getAll<S extends StoreName>(
  storeName: S,
): Promise<MemoryDBSchema[S]['value'][]> {
  const db = await openDatabase();
  return db.getAll(storeName);
}

export type { IDBPDatabase } from 'idb';
