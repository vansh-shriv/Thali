import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { env } from './env';
import * as schema from './schema';

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const migrationsFolder = path.join(process.cwd(), 'drizzle');
const MIGRATION_LOCK = 727_001;

// Kept on globalThis because the dev server reloads modules, and each reload would otherwise open new connections
const shared = globalThis as typeof globalThis & { thaliDb?: Promise<Db> };

/**
 * This version of pg checks the server's certificate in all of these modes, as `verify-full` does. The next one will not,
 * so ask for the check by name. That also keeps a security warning out of the logs.
 */
export const strictTls = (url: string) =>
  url.includes('uselibpqcompat=true')
    ? url
    : url.replace(/([?&]sslmode=)(prefer|require|verify-ca)\b/, '$1verify-full');

export function getDb(): Promise<Db> {
  shared.thaliDb ??= connect(env.databaseUrl).catch((error) => {
    shared.thaliDb = undefined;
    throw error;
  });
  return shared.thaliDb;
}

async function connect(url: string): Promise<Db> {
  if (url.startsWith('pglite:')) return openLocal(url.slice('pglite:'.length));
  if (env.migrateOnStart) await migrateDatabase(url);
  const pool = new Pool({
    connectionString: strictTls(url),
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  // Without a listener, a dropped idle connection would end the process
  pool.on('error', (error) => console.error('Idle database connection failed:', error.message));
  return drizzle(pool, { schema });
}

/**
 * Postgres compiled to WebAssembly, saved in a folder. It makes `npm run dev` and the tests work with nothing to
 * install. "pglite:memory" keeps everything in memory. Only one process can use a folder at a time.
 */
export async function openLocal(dir: string): Promise<Db> {
  const [{ PGlite }, local, { migrate: migrateLocal }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('drizzle-orm/pglite/migrator'),
  ]);
  if (dir !== 'memory') mkdirSync(dir, { recursive: true });
  const db = local.drizzle(dir === 'memory' ? new PGlite() : new PGlite(dir), { schema });
  await migrateLocal(db, { migrationsFolder });
  return db;
}

/** Applies any new files in /drizzle. Safe to run on every deploy. */
export async function migrateDatabase(url: string) {
  const pool = new Pool({ connectionString: strictTls(url), max: 1, connectionTimeoutMillis: 15_000 });
  // A pooler in front of Postgres can hand each statement to a different session, where a session lock would get stuck
  const canLock = !/-pooler\.|pgbouncer=true|:6543\//.test(url);
  try {
    if (canLock) await pool.query('select pg_advisory_lock($1)', [MIGRATION_LOCK]);
    await migrate(drizzle(pool), { migrationsFolder });
  } finally {
    if (canLock) await pool.query('select pg_advisory_unlock($1)', [MIGRATION_LOCK]).catch(() => {});
    await pool.end();
  }
}
