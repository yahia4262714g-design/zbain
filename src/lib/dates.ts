export const DAY = 86_400_000;

// Levantine month names with Latin digits, which are easier to match with phone numbers and prices.
const LOCALE = 'ar-PS-u-nu-latn';

export function startOfDay(time: number): number {
  const d = new Date(time);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export const endOfDay = (time: number) => addDays(startOfDay(time), 1) - 1;

/** Calendar-safe day shift (does not drift when daylight saving changes). */
export function addDays(time: number, days: number): number {
  const d = new Date(time);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function dayDiff(from: number, to: number): number {
  return Math.round((startOfDay(to) - startOfDay(from)) / DAY);
}

export function countDays(n: number): string {
  if (n === 1) return 'يوم';
  if (n === 2) return 'يومين';
  return n <= 10 ? `${n} أيام` : `${n} يوم`;
}

export const formatTime = (time: number) =>
  new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit', hour12: true }).format(time);

export function formatDate(time: number, now = Date.now()): string {
  const sameYear = new Date(time).getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(time);
}

export function relativeDay(time: number, now = Date.now()): string {
  const diff = dayDiff(now, time);
  if (diff === 0) return 'اليوم';
  if (diff === 1) return 'بكرا';
  if (diff === -1) return 'مبارح';
  if (diff > 1 && diff <= 6) return `بعد ${countDays(diff)}`;
  if (diff < -1 && diff >= -13) return `قبل ${countDays(-diff)}`;
  return formatDate(time, now);
}

export const relativeDayTime = (time: number, now = Date.now()) => `${relativeDay(time, now)} ${formatTime(time)}`;

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateInput(time: number): string {
  const d = new Date(time);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toTimeInput(time: number): string {
  const d = new Date(time);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromInputs(date: string, time: string): number | null {
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) return null;
  const [hh, mm] = (time || '18:00').split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0).getTime();
}

/** Sensible default time for a planned day: 18:00, or the next full hour when that already passed. */
export function defaultTimeOn(day: number, now = Date.now()): number {
  const evening = new Date(day);
  evening.setHours(18, 0, 0, 0);
  if (evening.getTime() > now) return evening.getTime();
  if (dayDiff(now, day) !== 0) return evening.getTime();
  const next = new Date(now);
  next.setHours(next.getHours() + 1, 0, 0, 0);
  return dayDiff(now, next.getTime()) === 0 ? next.getTime() : now;
}
