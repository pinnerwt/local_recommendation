import { openDatabase } from './db.ts';
import type { MemoryDBSchema, StoreName } from './stores.ts';
import { createLogger } from '../logging/logger.ts';

const log = createLogger('memory:query');

type IndexNames<S extends StoreName> = string & keyof MemoryDBSchema[S]['indexes'];

interface QueryConfig<S extends StoreName> {
  storeName: S;
  indexName?: IndexNames<S>;
  range?: IDBKeyRange;
  limitCount?: number;
  direction?: IDBCursorDirection;
}

class QueryExecutor<S extends StoreName> {
  private config: QueryConfig<S>;

  constructor(storeName: S) {
    this.config = { storeName };
  }

  byIndex(indexName: IndexNames<S>): this {
    this.config.indexName = indexName;
    return this;
  }

  range(lower: unknown, upper: unknown): this {
    this.config.range = IDBKeyRange.bound(lower, upper);
    return this;
  }

  above(lower: unknown, open = false): this {
    this.config.range = IDBKeyRange.lowerBound(lower, open);
    return this;
  }

  below(upper: unknown, open = false): this {
    this.config.range = IDBKeyRange.upperBound(upper, open);
    return this;
  }

  equals(value: unknown): this {
    this.config.range = IDBKeyRange.only(value);
    return this;
  }

  limit(n: number): this {
    this.config.limitCount = n;
    return this;
  }

  desc(): this {
    this.config.direction = 'prev';
    return this;
  }

  async execute(): Promise<MemoryDBSchema[S]['value'][]> {
    const db = await openDatabase();
    const tx = db.transaction(this.config.storeName, 'readonly');
    const source = this.config.indexName
      ? tx.objectStore(this.config.storeName).index(this.config.indexName)
      : tx.objectStore(this.config.storeName);

    const results: MemoryDBSchema[S]['value'][] = [];
    let cursor = await source.openCursor(
      this.config.range ?? null,
      this.config.direction,
    );

    while (cursor) {
      results.push(cursor.value as MemoryDBSchema[S]['value']);
      if (this.config.limitCount && results.length >= this.config.limitCount) {
        break;
      }
      cursor = await cursor.continue();
    }

    return results;
  }

  async count(): Promise<number> {
    const db = await openDatabase();
    const tx = db.transaction(this.config.storeName, 'readonly');
    const source = this.config.indexName
      ? tx.objectStore(this.config.storeName).index(this.config.indexName)
      : tx.objectStore(this.config.storeName);

    return source.count(this.config.range);
  }
}

export function query<S extends StoreName>(storeName: S): QueryExecutor<S> {
  return new QueryExecutor(storeName);
}
