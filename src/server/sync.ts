import { and, count, eq, getTableColumns, gt, inArray, sql } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { keySchemas, recordSchemas } from '../core/records';
import {
  ACCOUNT_FULL,
  ENTITIES,
  MAX_MUTATIONS,
  MAX_RECORDS,
  MAX_ROWS,
  type Mutation,
  type Row,
  type SyncResponse,
} from '../core/sync';
import type { EntityName, Records } from '../core/types';
import type { Db } from './db';
import * as t from './schema';

export const syncRequestSchema = z.object({
  cursor: z.number().int().min(0),
  mutations: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        entity: z.enum(ENTITIES as [EntityName, ...EntityName[]]),
        key: z.string().min(1).max(64),
        patch: z.record(z.string().max(40), z.unknown()).nullable(),
      }),
    )
    .max(MAX_MUTATIONS),
});

type SyncTable = PgTable & { userId: PgColumn; rev: PgColumn; deleted: PgColumn; updatedAt: PgColumn };
/** Where each kind of record lives, and which column holds its key. The profile has one row a person and no key column. */
const TABLES: Record<EntityName, { table: SyncTable; key: PgColumn | null }> = {
  profile: { table: t.profile, key: null },
  day: { table: t.day, key: t.day.date },
  entry: { table: t.entry, key: t.entry.id },
  activity: { table: t.activity, key: t.activity.id },
  food: { table: t.food, key: t.food.id },
  meal: { table: t.meal, key: t.meal.id },
};
const HOUSEKEEPING = new Set(['userId', 'rev', 'deleted', 'updatedAt']);

type StoredRow = Record<string, unknown> & { rev: number; deleted: boolean };
type Loaded = { data: Record<string, unknown> | null };

/** Property name of the key column on a table's rows ("date" or "id") */
function keyProperty(entity: EntityName) {
  const { table, key } = TABLES[entity];
  return key && Object.entries(getTableColumns(table)).find(([, column]) => column === key)![0];
}

function fromStored(entity: EntityName, row: StoredRow): { key: string; data: Record<string, unknown> | null } {
  const property = keyProperty(entity);
  const data = Object.fromEntries(Object.entries(row).filter(([k]) => !HOUSEKEEPING.has(k) && k !== property));
  return { key: property ? String(row[property]) : 'me', data: row.deleted ? null : data };
}

/**
 * One round of sync: save what the device changed, then return everything that changed since it last asked.
 *
 * Writes take a lock on the person's sync_state row, so two devices take turns and `rev` numbers appear in order. That
 * is what makes "everything after rev N" complete. Fields merge: a phone that sets water and a PC that sets steps on the
 * same day both win. When both change the same field, the later arrival wins. Sending the same change twice is harmless.
 */
export async function sync(
  db: Db,
  userId: string,
  request: { cursor: number; mutations: Mutation[] },
): Promise<Pick<SyncResponse, 'cursor' | 'hasMore' | 'reset' | 'rows' | 'rejected'>> {
  return db.transaction(async (tx) => {
    const { rejected } = request.mutations.length ? await save(tx, userId, request.mutations) : { rejected: [] };
    const [state] = await tx.select().from(t.syncState).where(eq(t.syncState.userId, userId));
    const latest = state?.rev ?? 0;
    // A cursor from the future means this database was restored from a backup, so the device has to start again
    const reset = request.cursor > latest;
    const cursor = reset ? 0 : request.cursor;
    if (cursor === latest) return { cursor, hasMore: false, reset, rows: [], rejected };

    const rows: Row[] = [];
    for (const entity of ENTITIES) {
      const { table } = TABLES[entity];
      const found = (await tx
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), gt(table.rev, cursor)))
        .orderBy(table.rev)
        .limit(MAX_ROWS + 1)) as StoredRow[];
      for (const row of found) rows.push({ entity, rev: row.rev, ...fromStored(entity, row) } as Row);
    }
    rows.sort((a, b) => a.rev - b.rev);
    const page = rows.slice(0, MAX_ROWS);
    const hasMore = rows.length > page.length;
    return { cursor: hasMore ? page.at(-1)!.rev : latest, hasMore, reset, rows: page, rejected };
  });
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function save(tx: Tx, userId: string, mutations: Mutation[]) {
  await tx.insert(t.syncState).values({ userId, rev: 0 }).onConflictDoNothing();
  const [state] = await tx.select().from(t.syncState).where(eq(t.syncState.userId, userId)).for('update');
  let rev = state.rev;
  const rejected: SyncResponse['rejected'] = [];

  for (const entity of ENTITIES) {
    const own = mutations.filter((m) => m.entity === entity);
    if (!own.length) continue;
    const valid = own.filter((m) => {
      const ok = keySchemas[entity].safeParse(m.key).success;
      if (!ok) rejected.push({ id: m.id, entity, key: m.key, reason: 'Invalid key', current: null });
      return ok;
    });
    const records = await load(tx, userId, entity, [...new Set(valid.map((m) => m.key))]);
    const changed = new Set<string>();
    // Every record used up a rev when it was made, so while rev is small there is room and nothing to count
    let room = rev + valid.length <= MAX_RECORDS[entity] ? valid.length : await roomLeft(tx, userId, entity);

    for (const m of valid) {
      const before = records.get(m.key)?.data ?? null;
      if (m.patch === null) {
        if (before) {
          records.set(m.key, { data: null });
          changed.add(m.key);
        }
        continue;
      }
      const result = recordSchemas[entity].safeParse({ ...before, ...m.patch });
      if (!result.success) {
        const issue = result.error.issues[0];
        rejected.push({
          id: m.id,
          entity,
          key: m.key,
          reason: [issue.path.join('.'), issue.message].filter(Boolean).join(': '),
          current: before as Records[EntityName] | null,
        });
        continue;
      }
      if (!records.has(m.key) && room-- <= 0) {
        rejected.push({ id: m.id, entity, key: m.key, reason: ACCOUNT_FULL, current: null });
        continue;
      }
      records.set(m.key, { data: result.data as Record<string, unknown> });
      changed.add(m.key);
    }

    const updated = [...changed].map((key) => ({ key, data: records.get(key)!.data, rev: ++rev }));
    await store(
      tx,
      userId,
      entity,
      updated.filter((r) => r.data),
    );
    await markDeleted(
      tx,
      userId,
      entity,
      updated.filter((r) => !r.data),
    );
  }
  if (rev !== state.rev) await tx.update(t.syncState).set({ rev }).where(eq(t.syncState.userId, userId));
  return { rejected };
}

/** How many more records of this kind the account can add */
async function roomLeft(tx: Tx, userId: string, entity: EntityName) {
  const { table } = TABLES[entity];
  const [{ used }] = await tx.select({ used: count() }).from(table).where(eq(table.userId, userId));
  return MAX_RECORDS[entity] - used;
}

async function load(tx: Tx, userId: string, entity: EntityName, keys: string[]) {
  const records = new Map<string, Loaded>();
  if (!keys.length) return records;
  const { table, key } = TABLES[entity];
  const mine = eq(table.userId, userId);
  const rows = (await tx
    .select()
    .from(table)
    .where(key ? and(mine, inArray(key, keys)) : mine)) as StoredRow[];
  for (const row of rows) {
    const { key: k, data } = fromStored(entity, row);
    records.set(k, { data });
  }
  return records;
}

async function store(
  tx: Tx,
  userId: string,
  entity: EntityName,
  rows: { key: string; data: Record<string, unknown> | null; rev: number }[],
) {
  if (!rows.length) return;
  const { table, key } = TABLES[entity];
  const property = keyProperty(entity);
  const values = rows.map((r) => ({
    ...r.data,
    ...(property ? { [property]: r.key } : {}),
    userId,
    rev: r.rev,
    deleted: false,
    updatedAt: new Date(),
  }));
  const overwrite = Object.fromEntries(
    Object.entries(getTableColumns(table))
      .filter(([name]) => name !== 'userId' && name !== property)
      .map(([name, column]) => [name, sql.raw(`excluded."${column.name}"`)]),
  );
  await tx
    .insert(table)
    .values(values as never)
    .onConflictDoUpdate({ target: key ? [table.userId, key] : [table.userId], set: overwrite as never });
}

async function markDeleted(tx: Tx, userId: string, entity: EntityName, rows: { key: string; rev: number }[]) {
  const { table, key } = TABLES[entity];
  for (const r of rows)
    await tx
      .update(table)
      .set({ deleted: true, rev: r.rev, updatedAt: new Date() } as never)
      .where(key ? and(eq(table.userId, userId), eq(key, r.key)) : eq(table.userId, userId));
}
