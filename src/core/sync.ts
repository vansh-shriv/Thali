import type { EntityName, Records } from './types';

/** The shapes that travel between the browser and /api/sync */

export const ENTITIES: readonly EntityName[] = ['profile', 'day', 'entry', 'activity', 'food', 'meal'];
/** Most changes the browser sends, and most rows the server returns, in one round */
export const MAX_MUTATIONS = 200;
export const MAX_ROWS = 1000;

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
export type Features = { ai: boolean };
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
