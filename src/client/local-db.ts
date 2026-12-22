import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import type { Features, Mutation, Row } from '../core/sync';

/** The copy of a person's data kept on this device, plus the changes that still have to reach the server */
export type LocalRow = Pick<Row, 'entity' | 'key' | 'data'>;
export type Queued = Mutation & { seq: number };
export type Meta = { cursor: number; user?: { name: string; email: string }; features?: Features; syncedAt?: number };

export interface LocalDb {
  load(): Promise<{ rows: LocalRow[]; meta: Meta; queued: number }>;
  /** Saves local edits and queues them for the server, together or not at all */
  record(rows: LocalRow[], mutations: Mutation[]): Promise<void>;
  /** The oldest queued changes */
  queue(limit?: number): Promise<Queued[]>;
  /** Stores the result of a sync round and drops the changes it delivered */
  commit(result: { delivered: number[]; rows: LocalRow[]; meta: Meta; reset: boolean }): Promise<void>;
  close(): void;
}

const NAME = (userId: string) => `thali-${userId}`;
const rowKey = (r: Pick<LocalRow, 'entity' | 'key'>) => `${r.entity}:${r.key}`;

export async function openLocalDb(userId: string): Promise<LocalDb> {
  try {
    return idbBackend(
      await openDB(NAME(userId), 1, {
        upgrade(db) {
          db.createObjectStore('rows');
          db.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true });
          db.createObjectStore('meta');
        },
        // Another tab wants to upgrade or delete the database: let it
        blocking: (_from, _to, event) => (event.target as IDBDatabase).close(),
      }),
    );
  } catch (error) {
    // Some private windows refuse storage. The app still works; it just needs the network to save.
    console.warn('No storage on this device, keeping data in memory:', error);
    return memoryBackend();
  }
}

export const deleteLocalDb = (userId: string) => deleteDB(NAME(userId)).catch(() => {});

function idbBackend(db: IDBPDatabase): LocalDb {
  return {
    async load() {
      const tx = db.transaction(['rows', 'queue', 'meta']);
      const [rows, meta, queued] = await Promise.all([
        tx.objectStore('rows').getAll(),
        tx.objectStore('meta').get('state'),
        tx.objectStore('queue').count(),
      ]);
      return { rows, meta: meta ?? { cursor: 0 }, queued };
    },
    async record(rows, mutations) {
      const tx = db.transaction(['rows', 'queue'], 'readwrite', { durability: 'strict' });
      const queue = tx.objectStore('queue');
      const store = tx.objectStore('rows');
      await Promise.all([
        ...rows.map((r) => (r.data ? store.put(r, rowKey(r)) : store.delete(rowKey(r)))),
        ...mutations.map((m) => queue.add(m)),
        tx.done,
      ]);
    },
    queue: (limit) => db.getAll('queue', undefined, limit),
    async commit({ delivered, rows, meta, reset }) {
      const tx = db.transaction(['rows', 'queue', 'meta'], 'readwrite');
      const store = tx.objectStore('rows');
      if (reset) await store.clear();
      await Promise.all([
        ...delivered.map((seq) => tx.objectStore('queue').delete(seq)),
        ...rows.map((r) =>
          r.data ? store.put({ entity: r.entity, key: r.key, data: r.data }, rowKey(r)) : store.delete(rowKey(r)),
        ),
        tx.objectStore('meta').put(meta, 'state'),
        tx.done,
      ]);
    },
    close: () => db.close(),
  };
}

export function memoryBackend(): LocalDb {
  const rows = new Map<string, LocalRow>();
  let queue: Queued[] = [];
  let meta: Meta = { cursor: 0 };
  let seq = 0;
  const apply = (list: LocalRow[]) => list.forEach((r) => (r.data ? rows.set(rowKey(r), r) : rows.delete(rowKey(r))));
  return {
    load: async () => ({ rows: [...rows.values()], meta, queued: queue.length }),
    async record(list, mutations) {
      apply(list);
      queue.push(...mutations.map((m) => ({ ...m, seq: ++seq })));
    },
    queue: async (limit = Infinity) => queue.slice(0, limit),
    async commit(result) {
      if (result.reset) rows.clear();
      queue = queue.filter((q) => !result.delivered.includes(q.seq));
      apply(result.rows);
      meta = result.meta;
    },
    close() {},
  };
}
