import type { Timetable, Trip, DayType } from './types.ts';
import type { Feed, LiveTrip } from './realtime.ts';
import { addDays, serviceOrigin, skopjeDate, weekdayType } from './time.ts';

export type Status =
  | { kind: 'ontime' }
  | { kind: 'late' | 'early'; minutes: number }
  | { kind: 'unsure'; minutes: number } // prediction too far from the timetable to trust
  | { kind: 'scheduled' }
  | { kind: 'live' } // live bus with no timetable entry to compare with
  | { kind: 'cancelled' };

export interface Arrival {
  key: string;
  route: string;
  headsign: string;
  /** best known arrival, epoch ms */
  time: number;
  scheduled: number | null;
  status: Status;
}

export const dayTypeFor = (tt: Timetable, date: string): DayType => tt.dates[date] ?? weekdayType(date);

export function statusFor(predicted: number, scheduled: number): Status {
  const s = (predicted - scheduled) / 1000;
  const minutes = Math.round(Math.abs(s) / 60);
  if ((s > 0 && minutes >= 60) || s < -600) return { kind: 'unsure', minutes: s < 0 ? -minutes : minutes };
  if (Math.abs(s) <= 120) return { kind: 'ontime' };
  return { kind: s > 0 ? 'late' : 'early', minutes };
}

const startSeconds = (t: string) => t.split(':').reduce((a, v) => a * 60 + Number(v), 0);

const WINDOW = 3 * 3600_000; // how far ahead the stop screen looks
const PAST = 60_000;

export function arrivalsAt(tt: Timetable, stop: number, feed: Feed | null, now: number): Arrival[] {
  const stopId = tt.stops[stop].id;
  const today = skopjeDate(now);
  const byId = new Map<string, LiveTrip>();
  const byStart = new Map<string, LiveTrip>();
  for (const t of feed?.trips ?? []) {
    byId.set(`${t.startDate}|${t.tripId}`, t);
    byStart.set(`${t.startDate}|${t.routeId}|${startSeconds(t.startTime)}`, t);
  }
  const used = new Set<LiveTrip>();
  const out: Arrival[] = [];

  // Yesterday's service day still runs after midnight (times past 24:00).
  for (const date of [addDays(today, -1), today, addDays(today, 1)]) {
    const trips: Trip[] = tt.days[dayTypeFor(tt, date)] ?? [];
    const origin = serviceOrigin(date);
    for (const [id, pi, start] of trips) {
      const p = tt.patterns[pi];
      for (let k = 0; k < p.stops.length; k++) {
        if (p.stops[k] !== stop) continue;
        const scheduled = origin + (start + p.offsets[k]) * 1000;
        const route = tt.routes[p.route];
        let live = byId.get(`${date}|${id}`);
        if (!live) {
          // IDs change between timetable versions: fall back to route + start + same stop position.
          const c = byStart.get(`${date}|${route.id}|${start}`);
          if (c?.stops.some((s) => s.stopId === stopId)) live = c;
        }
        let time = scheduled;
        let status: Status = { kind: 'scheduled' };
        if (live) {
          used.add(live);
          const u = live.stops.find((s) => s.stopId === stopId && (s.seq === k + 1 || !s.seq)) ?? live.stops.find((s) => s.stopId === stopId);
          if (live.cancelled || u?.skipped) status = { kind: 'cancelled' };
          else if (u?.time) { time = u.time; status = statusFor(u.time, scheduled); }
          // Updates that start further along mean the bus has already passed here.
          else if (live.stops.length && live.stops[0].seq > k + 1) continue;
        }
        if (time < now - PAST || time > now + WINDOW) continue;
        out.push({ key: `${date}|${id}|${k}`, route: route.name, headsign: p.headsign, time, scheduled, status });
      }
    }
  }

  // Live buses the stored timetable does not know (e.g. a day type we have not collected yet).
  const routes = new Map(tt.routes.map((r) => [r.id, r.name]));
  const names = new Map(tt.stops.map((s) => [s.id, s.name]));
  for (const t of feed?.trips ?? []) {
    if (used.has(t) || t.cancelled) continue;
    const u = t.stops.find((s) => s.stopId === stopId);
    if (!u?.time || u.skipped || u.time < now - PAST || u.time > now + WINDOW) continue;
    out.push({
      key: `${t.startDate}|${t.tripId}|live`, route: routes.get(t.routeId) ?? '?',
      headsign: names.get(t.stops[t.stops.length - 1].stopId) ?? '',
      time: u.time, scheduled: null, status: { kind: 'live' },
    });
  }
  return out.sort((a, b) => a.time - b.time);
}
