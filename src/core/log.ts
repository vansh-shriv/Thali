import { emptyDay, type Activity, type DayLog, type DayRecord, type Entry, type Log } from './types';

const byTime = (a: { loggedAt: number; id: string }, b: { loggedAt: number; id: string }) =>
  a.loggedAt - b.loggedAt || (a.id < b.id ? -1 : 1);

/** Puts one calendar day together from its separate records */
export function buildDay(date: string, day: DayRecord | undefined, entries: Entry[], activities: Activity[]): DayLog {
  return {
    ...emptyDay(date),
    ...day,
    date,
    entries: [...entries].sort(byTime),
    activities: [...activities].sort(byTime),
  };
}

export function buildLog(days: ({ date: string } & DayRecord)[], entries: Entry[], activities: Activity[]): Log {
  const dates = new Set([...days, ...entries, ...activities].map((r) => r.date));
  const group = <T extends { date: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const r of rows) map.set(r.date, [...(map.get(r.date) ?? []), r]);
    return map;
  };
  const e = group(entries);
  const a = group(activities);
  const d = new Map(days.map((r) => [r.date, r]));
  return Object.fromEntries(
    [...dates].map((date) => [date, buildDay(date, d.get(date), e.get(date) ?? [], a.get(date) ?? [])]),
  );
}
