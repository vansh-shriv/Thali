import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { memoryBackend } from '@/client/local-db';
import { Store } from '@/client/store';
import type { SyncRequest, SyncResponse } from '@/core/sync';
import type { Db } from '@/server/db';
import { sync, syncRequestSchema } from '@/server/sync';
import { addUser, testDb } from '../helpers/db';
import { entry, profile, walk } from '../helpers/records';

/** These tests join the real browser store to the real server code, with only the network in between replaced */
let db: Db;
beforeAll(async () => ({ db } = await testDb()));

type Net = {
  online: boolean;
  status: number;
  loseAnswer: boolean;
  calls: number;
  delay?: () => Promise<void>;
  as?: string;
};
function network(userId: string) {
  const net: Net = { online: true, status: 200, loseAnswer: false, calls: 0 };
  const fetcher = (async (_url: string, init: RequestInit) => {
    net.calls++;
    if (!net.online) throw new TypeError('Failed to fetch');
    if (net.status !== 200) return new Response('{}', { status: net.status });
    const body = syncRequestSchema.parse(JSON.parse(String(init.body))) as SyncRequest;
    const result = await sync(db, userId, body);
    await net.delay?.();
    if (net.loseAnswer) {
      net.loseAnswer = false;
      throw new TypeError('Connection dropped');
    }
    return Response.json({
      user: { id: net.as ?? userId, name: 'v', email: 'v@example.com' },
      features: { ai: true },
      ...result,
    } satisfies SyncResponse);
  }) as unknown as typeof fetch;
  return { net, fetcher };
}

async function device(userId: string, shared?: ReturnType<typeof network>, memory = true) {
  const { net, fetcher } = shared ?? network(userId);
  const problems: string[] = [];
  const store = new Store(userId, {
    fetch: fetcher,
    onProblem: (m) => problems.push(m),
    ...(memory ? { open: async () => memoryBackend() } : {}),
  });
  await store.open();
  return { store, net, problems, entries: () => Object.values(store.getSnapshot().log).flatMap((d) => d.entries) };
}

describe('one person, two devices', () => {
  it('shows an edit at once and delivers it to the other device', async () => {
    const user = await addUser(db);
    const [phone, pc] = [await device(user), await device(user)];
    expect(phone.store.getSnapshot().ready).toBe(false);
    await phone.store.sync();
    expect(phone.store.getSnapshot()).toMatchObject({
      ready: true,
      profile: null,
      features: { ai: true },
      user: { email: 'v@example.com' },
    });

    phone.store.put('profile', 'me', profile);
    phone.store.put('entry', 'entry-0001', entry());
    expect(phone.entries()).toHaveLength(1);
    expect(phone.store.getSnapshot().sync.waiting).toBe(2);
    await phone.store.sync();
    expect(phone.store.getSnapshot().sync).toMatchObject({ status: 'idle', waiting: 0 });

    await pc.store.sync();
    expect(pc.store.getSnapshot().profile).toEqual(profile);
    expect(pc.entries()).toEqual([{ id: 'entry-0001', ...entry() }]);
  });

  it('keeps edits made offline and merges both sides afterwards', async () => {
    const user = await addUser(db);
    const [phone, pc] = [await device(user), await device(user)];
    phone.net.online = false;
    phone.store.put('day', '2026-12-23', { water: 3 });
    phone.store.put('entry', 'entry-0001', entry());
    await phone.store.sync();
    expect(phone.store.getSnapshot().sync).toMatchObject({ status: 'offline', waiting: 2 });

    pc.store.put('day', '2026-12-23', { steps: 7000 });
    await pc.store.sync();
    phone.net.online = true;
    await phone.store.sync();
    await pc.store.sync();
    for (const d of [phone, pc])
      expect(d.store.getSnapshot().log['2026-12-23']).toMatchObject({
        water: 3,
        steps: 7000,
        entries: [{ id: 'entry-0001' }],
      });
  });

  it('spreads deletions and moves between days', async () => {
    const user = await addUser(db);
    const [phone, pc] = [await device(user), await device(user)];
    phone.store.put('entry', 'entry-0001', entry());
    phone.store.put('entry', 'entry-0002', entry());
    await phone.store.sync();
    await pc.store.sync();
    pc.store.remove('entry', 'entry-0001');
    pc.store.put('entry', 'entry-0002', { date: '2026-12-22' });
    expect(pc.store.getSnapshot().log['2026-12-23'].entries).toEqual([]);
    expect(pc.store.getSnapshot().log['2026-12-22'].entries).toHaveLength(1);
    await pc.store.sync();
    await phone.store.sync();
    expect(phone.entries()).toMatchObject([{ id: 'entry-0002', date: '2026-12-22' }]);
  });
});

describe('when things go wrong', () => {
  it('sends again after a lost answer without doubling anything', async () => {
    const user = await addUser(db);
    const phone = await device(user);
    phone.net.loseAnswer = true;
    phone.store.put('entry', 'entry-0001', entry());
    await phone.store.sync();
    expect(phone.store.getSnapshot().sync.waiting).toBe(1);
    await phone.store.sync();
    expect(phone.store.getSnapshot().sync.waiting).toBe(0);
    expect(phone.entries()).toHaveLength(1);
  });

  it('does not lose an edit made while a sync is on its way', async () => {
    const user = await addUser(db);
    const phone = await device(user);
    phone.store.put('day', '2026-12-23', { water: 1, steps: 100 });
    phone.net.delay = async () => {
      phone.net.delay = undefined;
      await phone.store.put('day', '2026-12-23', { water: 2 });
    };
    await phone.store.sync();
    expect(phone.store.getSnapshot().log['2026-12-23']).toMatchObject({ water: 2, steps: 100 });
    const pc = await device(user);
    await pc.store.sync();
    expect(pc.store.getSnapshot().log['2026-12-23']).toMatchObject({ water: 2, steps: 100 });
  });

  it('keeps an edit made in the very moment an answer is being stored', async () => {
    const user = await addUser(db);
    const pc = await device(user);
    pc.store.put('day', '2026-12-23', { steps: 500 });
    await pc.store.sync();

    const backend = memoryBackend();
    const commit = backend.commit;
    const { net, fetcher } = network(user);
    const phone = new Store(user, { fetch: fetcher, open: async () => backend });
    await phone.open();
    backend.commit = async (result) => {
      backend.commit = commit;
      void phone.put('day', '2026-12-23', { water: 9 });
      await commit(result);
    };
    await phone.sync();
    expect(phone.getSnapshot().log['2026-12-23']).toMatchObject({ water: 9, steps: 500 });
    await phone.sync();
    expect((await backend.load()).rows[0].data).toMatchObject({ water: 9, steps: 500 });
    expect(net.calls).toBeGreaterThan(1);
  });

  it('undoes a change the server refuses and says so', async () => {
    const user = await addUser(db);
    const phone = await device(user);
    phone.store.put('entry', 'entry-0001', entry());
    await phone.store.sync();
    phone.store.put('entry', 'entry-0001', { qty: 5000 });
    phone.store.put('entry', 'entry-0002', entry({ name: '' }));
    await phone.store.sync();
    expect(phone.entries()).toEqual([{ id: 'entry-0001', ...entry() }]);
    expect(phone.problems).toEqual(['2 changes were not valid, so they were undone.']);
  });

  it('stops when signed out, keeps the queue, and never mixes two people', async () => {
    const user = await addUser(db);
    const phone = await device(user);
    phone.store.put('entry', 'entry-0001', entry());
    phone.net.status = 401;
    await phone.store.sync();
    expect(phone.store.getSnapshot().sync).toMatchObject({ status: 'signed-out', waiting: 1 });
    phone.net.status = 200;
    phone.net.as = 'someone-else';
    await phone.store.sync();
    expect(phone.store.getSnapshot().sync).toMatchObject({ status: 'signed-out', waiting: 1 });
  });

  it('reports a server fault and backs off', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const phone = await device(await addUser(db));
    phone.net.status = 500;
    await phone.store.sync();
    expect(phone.store.getSnapshot().sync.status).toBe('error');
    await phone.store.close();
  });
});

describe('storage on the device', () => {
  it('opens offline with everything, including changes not yet sent', async () => {
    const user = await addUser(db);
    const shared = network(user);
    const first = await device(user, shared, false);
    first.store.put('profile', 'me', profile);
    first.store.put('entry', 'entry-0001', entry());
    await first.store.sync();
    shared.net.online = false;
    await first.store.put('activity', 'walk-0001', walk());
    await first.store.close();

    const second = await device(user, shared, false);
    expect(second.store.getSnapshot()).toMatchObject({
      ready: true,
      profile,
      user: { email: 'v@example.com' },
      sync: { waiting: 1 },
    });
    expect(second.store.getSnapshot().log['2026-12-23']).toMatchObject({
      entries: [{ id: 'entry-0001' }],
      activities: [{ id: 'walk-0001' }],
    });
    await second.store.close(true);
    const third = await device(user, shared, false);
    expect(third.store.getSnapshot()).toMatchObject({ ready: false, profile: null, sync: { waiting: 0 } });
    await third.store.close();
  });

  it('sends a big import in batches and reads it back in pages', async () => {
    const user = await addUser(db);
    const phone = await device(user);
    await phone.store.change(
      Array.from({ length: 1450 }, (_, i) => ({
        entity: 'entry' as const,
        key: `import-${1000 + i}`,
        patch: entry({ date: `2026-${String(1 + (i % 12)).padStart(2, '0')}-10`, loggedAt: i }),
      })),
    );
    await phone.store.sync();
    expect(phone.net.calls).toBe(8);
    const pc = await device(user);
    await pc.store.sync();
    expect(pc.entries()).toHaveLength(1450);
    expect(pc.net.calls).toBe(2);
  });

  it('only rebuilds the days that changed', async () => {
    const phone = await device(await addUser(db));
    phone.store.put('entry', 'entry-0001', entry());
    phone.store.put('entry', 'entry-0002', entry({ date: '2026-12-22' }));
    const before = phone.store.getSnapshot().log;
    phone.store.put('day', '2026-12-23', { water: 1 });
    const after = phone.store.getSnapshot().log;
    expect(after['2026-12-22']).toBe(before['2026-12-22']);
    expect(after['2026-12-23']).not.toBe(before['2026-12-23']);
  });
});
