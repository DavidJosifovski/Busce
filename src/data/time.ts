import type { DayType } from './types.ts';

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Skopje', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function parts(ms: number): Record<string, string> {
  return Object.fromEntries(fmt.formatToParts(ms).map((p) => [p.type, p.value]));
}

/** Calendar date in Skopje as yyyymmdd. */
export function skopjeDate(ms: number): string {
  const p = parts(ms);
  return `${p.year}${p.month}${p.day}`;
}

export function addDays(date: string, n: number): string {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6) + n));
  return d.toISOString().slice(0, 10).replaceAll('-', '');
}

/** Epoch ms of the GTFS service-day origin ("noon minus 12 h") in Skopje. */
export function serviceOrigin(date: string): number {
  const noonUtc = Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6), 12);
  const p = parts(noonUtc);
  const offset = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - noonUtc;
  return noonUtc - offset - 12 * 3600_000;
}

export function weekdayType(date: string): DayType {
  const day = new Date(Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6))).getUTCDay();
  return day === 0 ? 'sun' : day === 6 ? 'sat' : 'weekday';
}

export function clock(ms: number): string {
  const p = parts(ms);
  return `${p.hour}:${p.minute}`;
}

export function clockFromSeconds(s: number): string {
  const h = Math.floor(s / 3600) % 24;
  return `${String(h).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`;
}
