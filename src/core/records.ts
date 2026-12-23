import { z } from 'zod';
import { isRealDate } from './dates';
import { ACTIVITY_LEVELS, PACES, profileProblem } from './nutrition';
import { MEALS, type EntityName, type Records } from './types';

/**
 * Validation for everything a person can save. The server runs these on every write and the browser runs them on a
 * restored backup, so nothing outside these limits is ever stored.
 */
const between = (min: number, max: number) => z.number().min(min).max(max);
const whole = (min: number, max: number) => z.number().int().min(min).max(max);
const text = (max: number) => z.string().trim().min(1).max(max);
const atMost = (max: number) => (v: object | null) => !v || Object.keys(v).length <= max;
export const dateSchema = z
  .string()
  .refine(isRealDate, 'Not a calendar date')
  .refine((d) => d >= '2000-01-01' && d <= '2200-01-01', 'Date out of range');
export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const timestamp = whole(0, 8.64e15);
const meal = z.enum(MEALS.map((m) => m.key) as [string, ...string[]]) as unknown as z.ZodType<Records['entry']['meal']>;

const nutrients = z.object({
  kcal: between(0, 10000),
  protein: between(0, 1000),
  carbs: between(0, 2000),
  fat: between(0, 1000),
  fibre: between(0, 500),
  sugar: between(0, 2000),
  satFat: between(0, 1000),
  sodium: between(0, 50000),
  iron: between(0, 500),
  calcium: between(0, 10000),
  b12: between(0, 5000),
});

const profile = z
  .object({
    birthMonth: whole(1, 12),
    birthYear: whole(1920, 2200),
    heightCm: between(120, 230),
    sex: z.enum(['m', 'f']),
    goalLow: between(30, 250),
    goalHigh: between(30, 250),
    activity: z.number().refine((v) => ACTIVITY_LEVELS.some((l) => l.value === v)),
    pace: z.number().refine((v) => PACES.some((p) => p.value === v)),
    eggs: z.boolean(),
    startDate: dateSchema,
    startWeight: between(35, 260),
    // 1200 is the lowest target the app ever sets
    kcal: whole(1200, 6000),
    checkedOn: dateSchema.nullable(),
    swaps: z.record(z.string().regex(/^[0-6][a-z]{1,20}$/), whole(0, 50)).refine(atMost(100)),
  })
  .superRefine((p, ctx) => {
    if (p.sex === 'm' && p.kcal < 1500) ctx.addIssue({ code: 'custom', message: 'Target below the safe floor' });
    const problem = profileProblem(p, null, new Date().toISOString().slice(0, 10));
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });

const day = z.object({
  water: whole(0, 60).nullable().default(null),
  steps: whole(0, 200000).nullable().default(null),
  sleep: between(0, 24).nullable().default(null),
  weight: between(35, 260).nullable().default(null),
  waist: between(40, 220).nullable().default(null),
});

const portion = {
  name: text(120),
  unit: text(40),
  grams: between(0, 5000),
  qty: z.number().gt(0).max(100),
  per: nutrients,
  foodId: z.string().max(64).nullable(),
};
const entry = z.object({ date: dateSchema, meal, ...portion, loggedAt: timestamp });

const activity = z.object({
  date: dateSchema,
  name: text(80),
  minutes: between(0, 1440),
  kcal: whole(0, 10000),
  strength: z.boolean(),
  routine: z.enum(['A', 'B']).nullable(),
  lifts: z
    .record(z.string().max(4), z.object({ kg: z.string().max(12), reps: z.string().max(40) }))
    .nullable()
    .refine(atMost(40)),
  loggedAt: timestamp,
});

const food = z.object({
  name: text(120),
  unit: text(40),
  grams: between(0, 5000),
  per: nutrients,
  barcode: z
    .string()
    .regex(/^\d{8,14}$/)
    .nullable(),
  createdAt: timestamp,
});

const savedMeal = z.object({ name: text(60), items: z.array(z.object(portion)).min(1).max(40), createdAt: timestamp });

export const recordSchemas: { [E in EntityName]: z.ZodType<Records[E]> } = {
  profile,
  day,
  entry,
  activity,
  food,
  meal: savedMeal,
};

/** A record's key: the date for a day, "me" for the profile, otherwise the id the client made */
export const keySchemas: Record<EntityName, z.ZodType<string>> = {
  profile: z.literal('me'),
  day: dateSchema,
  entry: idSchema,
  activity: idSchema,
  food: idSchema,
  meal: idSchema,
};

export const backupSchema = z.object({
  app: z.literal('thali'),
  version: z.literal(1),
  exportedAt: z.string(),
  profile: profile.nullable(),
  days: z.record(dateSchema, day),
  entries: z.record(idSchema, entry),
  activities: z.record(idSchema, activity),
  foods: z.record(idSchema, food),
  meals: z.record(idSchema, savedMeal),
});
export type Backup = z.infer<typeof backupSchema>;
