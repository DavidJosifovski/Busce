import { describe, expect, it } from 'vitest';
import { decodeFeed, type Feed } from '../src/data/realtime.ts';
import { arrivalsAt, statusFor } from '../src/data/arrivals.ts';
import { serviceOrigin, clock } from '../src/data/time.ts';
import { matches, rank } from '../src/data/text.ts';
import type { Timetable } from '../src/data/types.ts';

// tiny protobuf writer for fixtures
const varint = (n: number) => { const o: number[] = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; };
const field = (no: number, v: number | string | number[]): number[] => {
  if (typeof v === 'number') return [...varint(no * 8), ...varint(v)];
  const bytes = typeof v === 'string' ? [...new TextEncoder().encode(v)] : v;
  return [...varint(no * 8 + 2), ...varint(bytes.length), ...bytes];
};

describe('decoder', () => {
  it('reads trips, including one with no stop times', () => {
    const trip = [...field(1, '7.1'), ...field(2, '05:00:00'), ...field(3, '20261231'), ...field(5, '138')];
    const full = [...field(1, trip), ...field(2, [...field(1, 1), ...field(2, field(2, 1798691101)), ...field(4, '1800')])];
    const bytes = [...field(1, field(3, 1798691000)), ...field(2, field(3, full)), ...field(2, field(3, field(1, trip)))];
    const feed = decodeFeed(new Uint8Array(bytes));
    expect(feed.timestamp).toBe(1798691000_000);
    expect(feed.trips[0].stops[0]).toEqual({ seq: 1, stopId: '1800', time: 1798691101_000, skipped: false });
    expect(feed.trips[1].stops).toEqual([]);
  });
  it('rejects an error page', () => {
    expect(() => decodeFeed(new TextEncoder().encode('<html>nope</html>'))).toThrow();
  });
});

describe('status', () => {
  const at = (s: number) => statusFor(s * 1000, 0);
  it('classifies', () => {
    expect(at(120)).toEqual({ kind: 'ontime' });
    expect(at(300)).toEqual({ kind: 'late', minutes: 5 });
    expect(at(-300)).toEqual({ kind: 'early', minutes: 5 });
    expect(at(3600).kind).toBe('unsure');
    expect(at(3599).kind).toBe('unsure');
    expect(at(-601).kind).toBe('unsure');
  });
});

const tt: Timetable = {
  built: '', dates: { '20270101': 'sun' },
  routes: [{ id: '138', name: '5' }],
  stops: [{ id: 'A', code: '1', name: 'ЧАИР', lat: 42, lon: 21 }, { id: 'B', code: '2', name: 'ЦЕНТАР', lat: 42, lon: 21 }],
  patterns: [{ route: 0, headsign: 'ЦЕНТАР', dir: 0, stops: [0, 1], offsets: [0, 600] }],
  days: { weekday: [['7.1', 0, 25 * 3600], ['7.2', 0, 8 * 3600]] },
};
const day = '20261230'; // Wednesday
const t = (date: string, s: number) => serviceOrigin(date) + s * 1000;
const feed = (tripId: string, startTime: string, stops: Feed['trips'][0]['stops']): Feed =>
  ({ timestamp: 0, trips: [{ tripId, routeId: '138', startDate: day, startTime, cancelled: false, stops }] });

describe('arrivals', () => {
  it('uses Skopje time', () => expect(clock(t(day, 8 * 3600))).toBe('08:00'));
  it("shows yesterday's after-midnight trip", () => {
    const list = arrivalsAt(tt, 0, null, t('20261231', 50 * 60));
    expect(list[0].key).toBe(`${day}|7.1|0`);
    expect(list[0].status.kind).toBe('scheduled');
  });
  it('keeps a late bus whose scheduled time has passed', () => {
    const live = feed('7.2', '08:00:00', [{ seq: 1, stopId: 'A', time: t(day, 8 * 3600 + 300), skipped: false }]);
    const list = arrivalsAt(tt, 0, live, t(day, 8 * 3600 + 200));
    expect(list[0].status).toEqual({ kind: 'late', minutes: 5 });
  });
  it('matches by route and start time when the ID changed', () => {
    const live = feed('9.9', '08:00:00', [{ seq: 2, stopId: 'B', time: t(day, 8 * 3600 + 600), skipped: false }]);
    const list = arrivalsAt(tt, 1, live, t(day, 8 * 3600));
    expect(list.filter((a) => a.key.startsWith(day))).toHaveLength(1);
    expect(list[0].status.kind).toBe('ontime');
  });
  it('hides a bus that already passed', () => {
    const live = feed('7.2', '08:00:00', [{ seq: 2, stopId: 'B', time: t(day, 8 * 3600 + 600), skipped: false }]);
    expect(arrivalsAt(tt, 0, live, t(day, 8 * 3600 - 30)).some((a) => a.key === `${day}|7.2|0`)).toBe(false);
  });
  it('does not use weekday times on a holiday without data', () => {
    expect(arrivalsAt(tt, 0, null, t('20270101', 8 * 3600 - 60))).toEqual([]);
  });
});

describe('search', () => {
  it('puts the place itself before stops heading there', () => {
    expect(rank('ЦЕНТАР РЕКОРД-КОН ЗАПАД', 'centar')).toBe(0);
    expect(rank('ТРАНСПОРТЕН ЦЕНТАР', 'centar')).toBe(1);
    expect(rank('АВТОДРОМ-КОН ЦЕНТАР', 'centar')).toBe(2);
  });
  it('accepts Latin and Cyrillic', () => {
    for (const q of ['cair', 'chair', 'čair', 'чаир']) expect(matches('ЧАИР', q)).toBe(true);
    expect(matches('ЖЕЛЕЗАРА', 'zhelez')).toBe(true);
    expect(matches('ЧАИР', 'centar')).toBe(false);
    for (const q of ['Centar', 'CENTAR', 'centar', 'tsentar']) expect(matches('ЦЕНТАР', q)).toBe(true);
    expect(matches('ЈУЖЕН БУЛЕВАР', 'yuzhen')).toBe(true);
    expect(matches('ДЕТСКА КЛИНИКА', 'det')).toBe(true);
  });
});
