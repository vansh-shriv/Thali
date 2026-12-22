import {
  bigint,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { Lift, MealItem, MealKey, Nutrients, RoutineKey } from '../core/types';

/* ---- Accounts. Better Auth owns these tables; the names and columns are the ones it expects. ---- */

const at = (name: string) => timestamp(name, { withTimezone: true });

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: at('created_at').notNull().defaultNow(),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

const owner = () =>
  text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    token: text('token').notNull().unique(),
    userId: owner(),
    expiresAt: at('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [index('session_user_idx').on(t.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: owner(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: at('access_token_expires_at'),
    refreshTokenExpiresAt: at('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [index('account_user_idx').on(t.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: at('expires_at').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [index('verification_identifier_idx').on(t.identifier)],
);

export const rateLimit = pgTable('rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

/* ---- The log. Every table is keyed by person first, so one person's rows can never collide with another's. ---- */

/**
 * `rev` counts up with every change to one person's data, and is how a device asks "what changed since I last looked".
 * Deleted rows stay as markers (`deleted`) so that other devices learn about the deletion.
 */
const synced = () => ({
  rev: bigint('rev', { mode: 'number' }).notNull(),
  deleted: boolean('deleted').notNull().default(false),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

/** One row a person. Locking it makes writes from two devices take turns. */
export const syncState = pgTable('sync_state', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  rev: bigint('rev', { mode: 'number' }).notNull().default(0),
});

export const profile = pgTable('profile', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  birthMonth: integer('birth_month').notNull(),
  birthYear: integer('birth_year').notNull(),
  heightCm: doublePrecision('height_cm').notNull(),
  sex: text('sex').$type<'m' | 'f'>().notNull(),
  goalLow: doublePrecision('goal_low').notNull(),
  goalHigh: doublePrecision('goal_high').notNull(),
  activity: doublePrecision('activity').notNull(),
  pace: doublePrecision('pace').notNull(),
  eggs: boolean('eggs').notNull(),
  startDate: date('start_date', { mode: 'string' }).notNull(),
  startWeight: doublePrecision('start_weight').notNull(),
  kcal: integer('kcal').notNull(),
  checkedOn: date('checked_on', { mode: 'string' }),
  swaps: jsonb('swaps').$type<Record<string, number>>().notNull(),
  ...synced(),
});

export const day = pgTable(
  'day',
  {
    userId: owner(),
    date: date('date', { mode: 'string' }).notNull(),
    water: integer('water'),
    steps: integer('steps'),
    sleep: doublePrecision('sleep'),
    weight: doublePrecision('weight'),
    waist: doublePrecision('waist'),
    ...synced(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.date] }), index('day_rev_idx').on(t.userId, t.rev)],
);

const portion = () => ({
  name: text('name').notNull(),
  unit: text('unit').notNull(),
  grams: doublePrecision('grams').notNull(),
  /** Nutrients for one unit, copied at the time so later edits to a food never rewrite history */
  per: jsonb('per').$type<Nutrients>().notNull(),
});

export const entry = pgTable(
  'food_entry',
  {
    userId: owner(),
    id: text('id').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    meal: text('meal').$type<MealKey>().notNull(),
    ...portion(),
    qty: doublePrecision('qty').notNull(),
    foodId: text('food_id'),
    loggedAt: bigint('logged_at', { mode: 'number' }).notNull(),
    ...synced(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('food_entry_rev_idx').on(t.userId, t.rev),
    index('food_entry_date_idx').on(t.userId, t.date),
  ],
);

export const activity = pgTable(
  'activity',
  {
    userId: owner(),
    id: text('id').notNull(),
    date: date('date', { mode: 'string' }).notNull(),
    name: text('name').notNull(),
    minutes: doublePrecision('minutes').notNull(),
    kcal: integer('kcal').notNull(),
    strength: boolean('strength').notNull(),
    routine: text('routine').$type<RoutineKey>(),
    lifts: jsonb('lifts').$type<Record<string, Lift>>(),
    loggedAt: bigint('logged_at', { mode: 'number' }).notNull(),
    ...synced(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index('activity_rev_idx').on(t.userId, t.rev),
    index('activity_date_idx').on(t.userId, t.date),
  ],
);

export const food = pgTable(
  'custom_food',
  {
    userId: owner(),
    id: text('id').notNull(),
    ...portion(),
    barcode: text('barcode'),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    ...synced(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] }), index('custom_food_rev_idx').on(t.userId, t.rev)],
);

export const meal = pgTable(
  'saved_meal',
  {
    userId: owner(),
    id: text('id').notNull(),
    name: text('name').notNull(),
    items: jsonb('items').$type<MealItem[]>().notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
    ...synced(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] }), index('saved_meal_rev_idx').on(t.userId, t.rev)],
);

/** Keys the server makes for itself, so that every copy of it uses the same ones. Never sent to the browser. */
export const serverSecret = pgTable('server_secret', {
  name: text('name').primaryKey(),
  value: text('value').notNull(),
  createdAt: at('created_at').notNull().defaultNow(),
});

/** Counts calls to Claude, so that neither one account nor many together can run up the bill */
export const aiUsage = pgTable(
  'ai_usage',
  { userId: owner(), day: date('day', { mode: 'string' }).notNull(), used: integer('used').notNull().default(0) },
  (t) => [primaryKey({ columns: [t.day, t.userId] })],
);
