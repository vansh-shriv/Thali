/**
 * Calendar days are handled as local YYYY-MM-DD strings. They sort correctly as text and never shift with time zones.
 * Noon is used when a Date is needed so that a daylight saving change cannot move the day.
 */
const pad = (n: number) => String(n).padStart(2, '0');

export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function toDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(date: string, days: number): string {
  const d = toDate(date);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

export const daysBetween = (from: string, to: string) =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / 864e5);

export const weekday = (date: string) => toDate(date).getDay();

/** The Monday to Sunday week that contains `date` */
export function weekOf(date: string): string[] {
  const back = (weekday(date) + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => addDays(date, i - back));
}

export function formatDate(
  date: string,
  options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'short' },
) {
  return toDate(date).toLocaleDateString('en-IN', options);
}

export function dayName(date: string, today: string) {
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  return formatDate(date);
}

export function isRealDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && isoDate(toDate(date)) === date;
}
