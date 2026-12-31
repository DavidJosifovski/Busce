// Downloads JSP's GTFS zip, remembers each day type it has seen, and writes public/data/timetable.json.
import { unzipSync, strFromU8 } from 'fflate';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { DAY_TYPES, type DayType, type Timetable, type Pattern } from '../src/data/types.ts';
import { addDays, weekdayType } from '../src/data/time.ts';

const URL_ = 'https://www.modeshift.app/api/v1/9814b106-2afe-47c8-919b-bdec6a5e521e/transport/gtfs/gtfs.zip';

type Row = Record<string, string>;
function csv(text: string): Row[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  head[0] = head[0].replace(/^\uFEFF/, '');
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

interface SavedTrip { id: string; route: string; headsign: string; dir: number; start: number; stops: string[]; offsets: number[] }

const res = await fetch(URL_, { headers: { 'User-Agent': 'postojka-timetable/1.0' } });
if (!res.ok) throw new Error(`GTFS download failed: ${res.status}`);
const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
const table = (name: string) => (zip[name] ? csv(strFromU8(zip[name])) : []);

// Which dates each service runs, and what kind of day its weekday flags describe.
const serviceType = new Map<string, DayType>();
const serviceDates = new Map<string, Set<string>>();
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
for (const c of table('calendar.txt')) {
  serviceType.set(c.service_id, c.sunday === '1' ? 'sun' : c.saturday === '1' ? 'sat' : 'weekday');
  const dates = new Set<string>();
  for (let d = c.start_date; d <= c.end_date; d = addDays(d, 1)) {
    const dow = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6))).getUTCDay();
    if (c[WEEK[dow]] === '1') dates.add(d);
  }
  serviceDates.set(c.service_id, dates);
}
for (const e of table('calendar_dates.txt')) {
  const dates = serviceDates.get(e.service_id) ?? new Set<string>();
  if (e.exception_type === '1') dates.add(e.date); else dates.delete(e.date);
  serviceDates.set(e.service_id, dates);
}

const sec = (t: string) => t.split(':').reduce((a, v) => a * 60 + Number(v), 0);
const times = new Map<string, Row[]>();
for (const r of table('stop_times.txt')) {
  let list = times.get(r.trip_id);
  if (!list) times.set(r.trip_id, (list = []));
  list.push(r);
}

const seen = new Map<DayType, Map<string, SavedTrip[]>>();
for (const t of table('trips.txt')) {
  const list = times.get(t.trip_id);
  if (!list?.length) continue;
  list.sort((a, b) => +a.stop_sequence - +b.stop_sequence);
  const start = sec(list[0].departure_time);
  const type = serviceType.get(t.service_id) ?? weekdayType([...(serviceDates.get(t.service_id) ?? [])][0]);
  const byService = seen.get(type) ?? new Map<string, SavedTrip[]>();
  seen.set(type, byService);
  const trips = byService.get(t.service_id) ?? [];
  byService.set(t.service_id, trips);
  trips.push({
    id: t.trip_id, route: t.route_id, headsign: t.trip_headsign, dir: +t.direction_id, start,
    stops: list.map((r) => r.stop_id), offsets: list.map((r) => sec(r.arrival_time) - start),
  });
}

// Merge stops and routes with earlier runs, so archived trips never point at nothing.
mkdirSync('data/archive', { recursive: true });
const load = <T>(file: string, fallback: T): T => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const stopMap = new Map(load<Timetable['stops']>('data/archive/stops.json', []).map((s) => [s.id, s]));
for (const s of table('stops.txt')) {
  stopMap.set(s.stop_id, { id: s.stop_id, code: s.stop_code, name: s.stop_name, lat: +(+s.stop_lat).toFixed(5), lon: +(+s.stop_lon).toFixed(5) });
}
const routeMap = new Map(load<Timetable['routes']>('data/archive/routes.json', []).map((r) => [r.id, r]));
for (const r of table('routes.txt')) routeMap.set(r.route_id, { id: r.route_id, name: r.route_short_name });
writeFileSync('data/archive/stops.json', JSON.stringify([...stopMap.values()]));
writeFileSync('data/archive/routes.json', JSON.stringify([...routeMap.values()]));

// Keep the largest service of each day type from this download.
for (const [type, byService] of seen) {
  const best = [...byService.values()].sort((a, b) => b.length - a.length)[0];
  writeFileSync(`data/archive/${type}.json`, JSON.stringify(best));
}

const stops = [...stopMap.values()], routes = [...routeMap.values()];
const stopIndex = new Map(stops.map((s, i) => [s.id, i]));
const routeIndex = new Map(routes.map((r, i) => [r.id, i]));
const patterns: Pattern[] = [];
const patternIndex = new Map<string, number>();
const out: Timetable = { built: new Date().toISOString(), routes, stops, patterns, days: {}, dates: {} };
for (const type of DAY_TYPES) {
  const trips = load<SavedTrip[] | null>(`data/archive/${type}.json`, null);
  if (!trips) continue;
  out.days[type] = trips.map((t) => {
    const p: Pattern = {
      route: routeIndex.get(t.route)!, headsign: t.headsign, dir: t.dir,
      stops: t.stops.map((id) => stopIndex.get(id)!), offsets: t.offsets,
    };
    const key = JSON.stringify(p);
    let i = patternIndex.get(key);
    if (i === undefined) patternIndex.set(key, (i = patterns.push(p) - 1));
    return [t.id, i, t.start];
  });
}
for (const [service, dates] of serviceDates) {
  const type = serviceType.get(service);
  // A date claimed by both a holiday and a weekday service counts as the holiday.
  if (type) for (const d of dates) if (out.dates[d] !== 'sun') out.dates[d] = type;
}
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/timetable.json', JSON.stringify(out));
console.log('stops', stops.length, 'routes', routes.length, 'patterns', patterns.length,
  Object.fromEntries(Object.entries(out.days).map(([k, v]) => [k, v!.length])));
