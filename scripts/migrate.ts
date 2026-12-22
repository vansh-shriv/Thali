/** Brings the database up to date. Runs before every deploy; safe to run at any time. */
import { existsSync } from 'node:fs';
import { migrateDatabase, openLocal } from '../src/server/db';
import { env } from '../src/server/env';

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  // The first deploy on Vercel usually happens before a database is connected. Let it through; /api/health says what is missing.
  if (process.env.VERCEL && !process.env.DATABASE_URL && !process.env.POSTGRES_URL)
    return 'There is no database yet, so nothing was updated. Connect one under Storage, then redeploy.';
  // A direct connection is better for schema changes than a pooled one. Neon provides both.
  const url = process.env.DATABASE_URL_UNPOOLED?.trim() || env.databaseUrl;
  if (url.startsWith('pglite:')) await openLocal(url.slice('pglite:'.length));
  else await migrateDatabase(url);
  return 'Database is up to date.';
}

main().then(
  (result) => {
    console.log(result);
    process.exit(0);
  },
  (error) => {
    console.error('The database could not be updated:', error);
    process.exit(1);
  },
);
