import { readCsv, toCsv } from '../core/csv';
import { isoDate } from '../core/dates';
import type { Mutation } from '../core/sync';
import type { EntityName, Profile } from '../core/types';
import type { Snapshot } from './store';

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const downloadCsv = (data: Snapshot) =>
  download(`thali-${isoDate(new Date())}.csv`, 'text/csv;charset=utf-8', toCsv(data.log));

/** Everything, in a form that can be put back exactly */
export function toBackup(data: Snapshot) {
  const days = Object.values(data.log);
  const byId = <T extends { id: string }>(rows: T[]) => Object.fromEntries(rows.map(({ id, ...rest }) => [id, rest]));
  return {
    app: 'thali',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: data.profile,
    days: Object.fromEntries(
      days
        .filter((d) => [d.water, d.steps, d.sleep, d.weight, d.waist].some((v) => v !== null))
        .map(({ date, water, steps, sleep, weight, waist }) => [date, { water, steps, sleep, weight, waist }]),
    ),
    entries: byId(days.flatMap((d) => d.entries)),
    activities: byId(days.flatMap((d) => d.activities)),
    foods: byId(data.foods),
    meals: byId(data.meals),
  };
}
export const downloadBackup = (data: Snapshot) =>
  download(`thali-backup-${isoDate(new Date())}.json`, 'application/json', JSON.stringify(toBackup(data), null, 1));

export type Import = {
  changes: { entity: EntityName; key: string; patch: Mutation['patch'] }[];
  foods: number;
  activities: number;
  days: number;
  skipped: number;
  plan: boolean;
};

/**
 * Reads a file made by Thali: a backup, or the spreadsheet that this app and its first version (the Claude artifact)
 * both write. Nothing is saved yet. Records keep the same ids each time, so importing a file twice changes nothing.
 */
export async function readImport(text: string, current: Snapshot): Promise<Import> {
  const out: Import = { changes: [], foods: 0, activities: 0, days: 0, skipped: 0, plan: false };
  const weights: { date: string; kg: number }[] = [];

  if (text.trimStart().startsWith('{')) {
    // The validation library is large, so it is only fetched by people who restore a backup
    const { backupSchema } = await import('../core/records');
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error('This file is damaged and cannot be read.');
    }
    const parsed = backupSchema.safeParse(raw);
    if (!parsed.success) throw new Error('This does not look like a Thali backup, or part of it is damaged.');
    const b = parsed.data;
    const add = (entity: EntityName, rows: Record<string, object>) => {
      for (const [key, patch] of Object.entries(rows))
        out.changes.push({ entity, key, patch: patch as Mutation['patch'] });
      return Object.keys(rows).length;
    };
    out.days = add('day', b.days);
    out.foods = add('entry', b.entries);
    out.activities = add('activity', b.activities);
    add('food', b.foods);
    add('meal', b.meals);
    if (b.profile) {
      out.plan = true;
      out.changes.push({ entity: 'profile', key: 'me', patch: b.profile });
    }
    return out;
  }

  const csv = readCsv(text);
  out.skipped = csv.skipped;
  for (const { date, record } of csv.days) {
    out.changes.push({ entity: 'day', key: date, patch: record });
    if (record.weight) weights.push({ date, kg: record.weight });
  }
  for (const { id, ...e } of csv.entries) out.changes.push({ entity: 'entry', key: id, patch: e });
  for (const { id, ...a } of csv.activities) out.changes.push({ entity: 'activity', key: id, patch: a });
  out.days = csv.days.length;
  out.foods = csv.entries.length;
  out.activities = csv.activities.length;

  // An older first weigh-in moves the start of the journey back to it
  const first = weights.sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  if (first && current.profile && first.date < current.profile.startDate) {
    const patch: Partial<Profile> = { startDate: first.date, startWeight: first.kg };
    out.changes.push({ entity: 'profile', key: 'me', patch });
  }
  return out;
}
