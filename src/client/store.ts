import { buildDay } from '../core/log';
import { newId } from '../core/format';
import {
  ACCOUNT_FULL,
  MAX_MUTATIONS,
  type Features,
  type Mutation,
  type SyncRequest,
  type SyncResponse,
} from '../core/sync';
import type {
  Activity,
  DayRecord,
  Entry,
  EntityName,
  FoodRecord,
  Log,
  MealRecord,
  Profile,
  Records,
  WithId,
} from '../core/types';
import { deleteLocalDb, openLocalDb, type LocalDb, type LocalRow, type Meta } from './local-db';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error' | 'signed-out';

/** Everything the screens read. A new object is made on every change, so React can compare by reference. */
export type Snapshot = {
  /** False until this device knows whether the person already has a plan */
  ready: boolean;
  profile: Profile | null;
  log: Log;
  foods: WithId<FoodRecord>[];
  meals: WithId<MealRecord>[];
  user: { name: string; email: string } | null;
  features: Features;
  sync: { status: SyncStatus; waiting: number; at: number | null };
};

export const EMPTY: Snapshot = {
  ready: false,
  profile: null,
  log: {},
  foods: [],
  meals: [],
  user: null,
  features: { ai: false },
  sync: { status: 'idle', waiting: 0, at: null },
};

type Change = { entity: EntityName; key: string; patch: Mutation['patch'] };
type Options = {
  fetch?: typeof fetch;
  open?: (userId: string) => Promise<LocalDb>;
  /** Told when the server refuses a change, with a sentence for the person */
  onProblem?: (message: string) => void;
  /** Told when this browser is now signed in as somebody else */
  onOtherUser?: (userId: string) => void;
};

const FIRST_RETRY = 2_000;
const LAST_RETRY = 5 * 60_000;
const SEND_AFTER = 400;

const merge = (data: LocalRow['data'], patch: Mutation['patch']) =>
  patch === null ? null : ({ ...data, ...patch } as LocalRow['data']);

/**
 * The person's data on this device. Screens read and write here and never wait for the network: an edit is saved
 * locally with a queued change, and `sync` delivers the queue whenever it can. The server's answer is laid underneath
 * any edits made in the meantime.
 */
export class Store {
  private snapshot = EMPTY;
  private rows = new Map<string, LocalRow>();
  private meta: Meta = { cursor: 0 };
  private db: LocalDb | null = null;
  private listeners = new Set<() => void>();
  private channel: BroadcastChannel | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private retryIn = FIRST_RETRY;
  private closed = false;
  /** Edits that are on screen but not in the queue on disk yet */
  private unsaved: Change[] = [];
  /** Local writes, one after another, so that sync never reads a queue that is still being written */
  private writes: Promise<void> = Promise.resolve();

  constructor(
    readonly userId: string,
    private options: Options = {},
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  async open() {
    this.db = await (this.options.open ?? openLocalDb)(this.userId);
    await this.reload();
    if (typeof BroadcastChannel !== 'undefined') {
      // Another tab saved something: read it again from the shared database
      this.channel = new BroadcastChannel(`thali-${this.userId}`);
      this.channel.onmessage = () => void this.reload();
    }
  }

  private async reload() {
    if (!this.db || this.closed) return;
    const { rows, meta, queued } = await this.db.load();
    this.rows = new Map(rows.map((r) => [`${r.entity}:${r.key}`, r]));
    this.meta = meta;
    for (const c of this.unsaved) {
      const id = `${c.entity}:${c.key}`;
      const data = merge(this.rows.get(id)?.data ?? null, c.patch);
      if (data) this.rows.set(id, { entity: c.entity, key: c.key, data });
      else this.rows.delete(id);
    }
    this.publish({
      ...this.assemble(),
      ready: this.snapshot.ready || meta.cursor > 0 || rows.length > 0,
      sync: { ...this.snapshot.sync, waiting: queued, at: meta.syncedAt ?? null },
    });
  }

  /* ---- Editing ---- */

  put<E extends EntityName>(entity: E, key: string, patch: Partial<Records[E]>) {
    return this.change([{ entity, key, patch: patch as Mutation['patch'] }]);
  }
  remove(entity: EntityName, key: string) {
    return this.change([{ entity, key, patch: null }]);
  }

  /** Applies edits at once on screen, then saves them with their queued changes. The returned promise is the save. */
  change(changes: Change[]): Promise<void> {
    if (!changes.length || this.closed) return this.writes;
    for (const { entity, key, patch } of changes) {
      const id = `${entity}:${key}`;
      const data = merge(this.rows.get(id)?.data ?? null, patch);
      if (data) this.rows.set(id, { entity, key, data });
      else this.rows.delete(id);
    }
    this.unsaved.push(...changes);
    const waiting = this.snapshot.sync.waiting + changes.length;
    this.publish({ ...this.assemble(changes), sync: { ...this.snapshot.sync, waiting } });

    const mutations = changes.map((c) => ({ id: newId(), ...c }));
    this.writes = this.writes.then(async () => {
      // Read the rows now rather than when the edit was made: a sync may have brought in other fields since
      const touched = new Map(changes.map((c) => [`${c.entity}:${c.key}`, c]));
      const rows = [...touched].map(([id, c]) => this.rows.get(id) ?? { entity: c.entity, key: c.key, data: null });
      try {
        await this.db?.record(rows, mutations);
      } finally {
        this.unsaved = this.unsaved.filter((c) => !changes.includes(c));
      }
      this.channel?.postMessage('changed');
    });
    this.writes.then(
      () => this.schedule(SEND_AFTER),
      (error) => {
        console.error('Could not save on this device:', error);
        this.options.onProblem?.('This device is out of storage, so your last change may not be kept.');
      },
    );
    return this.writes;
  }

  /* ---- Syncing ---- */

  private schedule(delay: number) {
    clearTimeout(this.timer);
    if (!this.closed) this.timer = setTimeout(() => void this.sync(), delay);
  }

  /** Delivers queued changes and collects new ones. Calls made while one is running are folded into it. */
  sync(): Promise<void> {
    if (this.closed) return Promise.resolve();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    clearTimeout(this.timer);
    this.running = this.exclusive(() => this.rounds()).finally(() => {
      this.running = null;
      if (this.again && !this.closed) {
        this.again = false;
        void this.sync();
      }
    });
    return this.running;
  }

  /** Only one tab syncs at a time; the others hear about the result through the channel */
  private async exclusive(work: () => Promise<void>) {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    if (locks) await locks.request(`thali-sync-${this.userId}`, () => work());
    else await work();
  }

  private async rounds() {
    this.status('syncing');
    try {
      for (let more = true; more && !this.closed;) more = await this.round();
      this.retryIn = FIRST_RETRY;
      if (this.snapshot.sync.status === 'syncing') this.status('idle');
    } catch (error) {
      if (this.closed) return;
      const offline = error instanceof TypeError || (typeof navigator !== 'undefined' && navigator.onLine === false);
      if (!offline) console.warn('Sync failed:', error);
      this.status(offline ? 'offline' : 'error');
      this.schedule(this.retryIn);
      this.retryIn = Math.min(LAST_RETRY, this.retryIn * 2);
    }
  }

  private async round(): Promise<boolean> {
    await this.writes.catch(() => {});
    const db = this.db!;
    const batch = await db.queue(MAX_MUTATIONS);
    const request: SyncRequest = {
      cursor: this.meta.cursor,
      mutations: batch.map(({ id, entity, key, patch }) => ({ id, entity, key, patch })),
    };
    const response = await (this.options.fetch ?? fetch)('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 401) {
      this.status('signed-out');
      return false;
    }
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    const answer = (await response.json()) as SyncResponse;
    // The cookie now belongs to someone else. Their data must not land in this person's copy.
    if (answer.user.id !== this.userId) {
      this.status('signed-out');
      this.options.onOtherUser?.(answer.user.id);
      return false;
    }

    // Take part in the write order, so that an edit made during the request is either in the queue below or not yet applied
    const settle = this.writes
      .catch(() => {})
      .then(() =>
        this.settle(
          db,
          batch.map((b) => b.seq),
          answer,
        ),
      );
    this.writes = settle;
    await settle;
    if (answer.rejected.length)
      this.options.onProblem?.(
        answer.rejected.some((r) => r.reason === ACCOUNT_FULL)
          ? 'Your account holds as much as it can, so the newest entries were not saved.'
          : answer.rejected.length === 1
            ? 'One change was not valid, so it was undone.'
            : `${answer.rejected.length} changes were not valid, so they were undone.`,
      );
    return answer.hasMore || this.snapshot.sync.waiting > 0;
  }

  private async settle(db: LocalDb, delivered: number[], answer: SyncResponse) {
    const pending: Change[] = [...(await db.queue()).filter((q) => !delivered.includes(q.seq)), ...this.unsaved];
    const incoming = new Map<string, LocalRow>();
    for (const r of answer.rejected)
      incoming.set(`${r.entity}:${r.key}`, { entity: r.entity, key: r.key, data: r.current });
    for (const r of answer.rows) incoming.set(`${r.entity}:${r.key}`, { entity: r.entity, key: r.key, data: r.data });
    if (answer.reset) this.rows.clear();
    for (const q of pending) {
      const id = `${q.entity}:${q.key}`;
      const base = incoming.get(id) ?? (answer.reset ? { entity: q.entity, key: q.key, data: null } : undefined);
      if (base) incoming.set(id, { ...base, data: merge(base.data, q.patch) });
    }
    for (const [id, row] of incoming) {
      if (row.data) this.rows.set(id, row);
      else this.rows.delete(id);
    }
    const { name, email } = answer.user;
    this.meta = { cursor: answer.cursor, user: { name, email }, features: answer.features, syncedAt: Date.now() };
    await db.commit({ delivered, rows: [...incoming.values()], meta: this.meta, reset: answer.reset });
    this.publish({
      ...this.assemble(),
      ready: this.snapshot.ready || !answer.hasMore,
      sync: { ...this.snapshot.sync, waiting: pending.length, at: this.meta.syncedAt! },
    });
    if (incoming.size) this.channel?.postMessage('changed');
  }

  private status(status: SyncStatus) {
    if (this.snapshot.sync.status !== status)
      this.publish({ ...this.snapshot, sync: { ...this.snapshot.sync, status } });
  }

  /* ---- Reading ---- */

  /**
   * Builds what the screens read. After a local edit only the days it touched are rebuilt, and the rest keep their
   * identity, which keeps typing and tapping fast with years of history.
   */
  private assemble(changes?: Change[]): Snapshot {
    const of = <E extends EntityName>(entity: E) =>
      [...this.rows.values()].filter((r) => r.entity === entity).map((r) => ({ id: r.key, ...(r.data as Records[E]) }));
    const base = {
      ...this.snapshot,
      profile: (this.rows.get('profile:me')?.data as Profile | undefined) ?? null,
      user: this.meta.user ?? this.snapshot.user,
      features: this.meta.features ?? this.snapshot.features,
    };
    if (changes && !changes.some((c) => c.entity !== 'profile')) return base;

    const entries = of('entry') as Entry[];
    const activities = of('activity') as Activity[];
    const byName = (a: { createdAt: number }, b: { createdAt: number }) => b.createdAt - a.createdAt;
    const foods = !changes || changes.some((c) => c.entity === 'food') ? of('food').sort(byName) : base.foods;
    const meals = !changes || changes.some((c) => c.entity === 'meal') ? of('meal').sort(byName) : base.meals;

    const dates = new Set<string>();
    if (changes) {
      for (const c of changes) {
        if (c.entity === 'day') dates.add(c.key);
        if (c.entity === 'entry' || c.entity === 'activity') {
          const now = this.rows.get(`${c.entity}:${c.key}`)?.data as { date: string } | undefined;
          if (now) dates.add(now.date);
          for (const d of Object.values(base.log))
            if ([...d.entries, ...d.activities].some((x) => x.id === c.key)) dates.add(d.date);
        }
      }
    } else {
      for (const r of this.rows.values()) if (r.entity === 'day') dates.add(r.key);
      for (const r of [...entries, ...activities]) dates.add(r.date);
    }

    const group = <T extends { date: string }>(rows: T[]) => {
      const map = new Map<string, T[]>();
      for (const r of rows) if (dates.has(r.date)) (map.get(r.date) ?? map.set(r.date, []).get(r.date)!).push(r);
      return map;
    };
    const e = group(entries);
    const a = group(activities);
    const log: Log = changes ? { ...base.log } : {};
    for (const date of dates)
      log[date] = buildDay(
        date,
        this.rows.get(`day:${date}`)?.data as DayRecord | undefined,
        e.get(date) ?? [],
        a.get(date) ?? [],
      );
    return { ...base, log, foods, meals };
  }

  private publish(next: Snapshot) {
    this.snapshot = next;
    for (const l of this.listeners) l();
  }

  /** Stops syncing. With `erase`, also removes this person's data from the device. */
  async close(erase = false) {
    this.closed = true;
    clearTimeout(this.timer);
    this.channel?.close();
    await this.writes.catch(() => {});
    this.db?.close();
    if (erase) await deleteLocalDb(this.userId);
  }
}
