import type { EntityName, Records } from './types';

/** The shapes that travel between the browser and /api/sync */

export const ENTITIES: readonly EntityName[] = ['profile', 'day', 'entry', 'activity', 'food', 'meal'];
/** Most changes the browser sends, and most rows the server returns, in one round */
export const MAX_MUTATIONS = 200;
export const MAX_ROWS = 1000;
/**
 * Most records of each kind one account can hold, counting deleted ones. That is many years of honest use. Without it, a
 * single account could fill the database and stop the app for everyone.
 */
export const MAX_RECORDS: Record<EntityName, number> = {
  profile: 1,
  day: 10_000,
  entry: 40_000,
  activity: 10_000,
  food: 2_000,
  meal: 300,
};
export const ACCOUNT_FULL = 'Account full';

/** One change. `patch` holds the fields that changed, or null to delete. New records send every field. */
export type Mutation<E extends EntityName = EntityName> = {
  id: string;
  entity: E;
  key: string;
  patch: Partial<Records[E]> | null;
};

/** A saved record as the server knows it. `rev` counts up with every change to this person's data. */
export type Row<E extends EntityName = EntityName> = { entity: E; key: string; rev: number; data: Records[E] | null };

export type SyncRequest = { cursor: number; mutations: Mutation[] };
/** What this server is set up for: estimates and the coach, and spoken questions for it */
export type Features = { ai: boolean; voice?: boolean };
export type SyncResponse = {
  user: { id: string; name: string; email: string };
  features: Features;
  /** Send this back next time to get only what changed since */
  cursor: number;
  hasMore: boolean;
  /** The server's data is older than the cursor (it was restored from a backup): forget local copies and start again */
  reset: boolean;
  rows: Row[];
  /** Changes that failed validation, with the record as it stands on the server */
  rejected: { id: string; entity: EntityName; key: string; reason: string; current: Records[EntityName] | null }[];
};
