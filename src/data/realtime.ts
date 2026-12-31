// A minimal GTFS-realtime reader: only the fields the app shows.
export const FEED_URL = 'https://www.modeshift.app/api/v1/9814b106-2afe-47c8-919b-bdec6a5e521e/transport/gtfsrt/tripupdates.pb';

export interface LiveStop { seq: number; stopId: string; time: number | null; skipped: boolean }
export interface LiveTrip { tripId: string; routeId: string; startDate: string; startTime: string; cancelled: boolean; stops: LiveStop[] }
export interface Feed { timestamp: number; trips: LiveTrip[] }

type Fields = Map<number, (number | Uint8Array)[]>;

function read(buf: Uint8Array): Fields {
  const out: Fields = new Map();
  let i = 0;
  const varint = () => {
    let result = 0, scale = 1, byte: number;
    do {
      if (i >= buf.length) throw new Error('truncated feed');
      byte = buf[i++];
      result += (byte & 0x7f) * scale;
      scale *= 128;
    } while (byte & 0x80);
    return result;
  };
  while (i < buf.length) {
    const key = varint();
    const field = Math.floor(key / 8), wire = key & 7;
    let value: number | Uint8Array;
    if (wire === 0) value = varint();
    else {
      const length = wire === 2 ? varint() : wire === 1 ? 8 : wire === 5 ? 4 : -1;
      if (length < 0 || i + length > buf.length) throw new Error('bad feed');
      value = buf.subarray(i, (i += length));
    }
    const list = out.get(field);
    if (list) list.push(value); else out.set(field, [value]);
  }
  return out;
}

const decoder = new TextDecoder();
const msg = (f: Fields, n: number): Fields | undefined => { const v = f.get(n)?.[0]; return v instanceof Uint8Array ? read(v) : undefined; };
const str = (f: Fields, n: number): string => { const v = f.get(n)?.[0]; return v instanceof Uint8Array ? decoder.decode(v) : ''; };
const num = (f: Fields, n: number): number => { const v = f.get(n)?.[0]; return typeof v === 'number' ? v : 0; };

export function decodeFeed(bytes: Uint8Array): Feed {
  const root = read(bytes);
  const header = msg(root, 1);
  if (!header) throw new Error('not a GTFS-realtime feed');
  const trips: LiveTrip[] = [];
  for (const raw of root.get(2) ?? []) {
    const update = msg(read(raw as Uint8Array), 3);
    const trip = update && msg(update, 1);
    if (!update || !trip) continue;
    const stops = (update.get(2) ?? []).map((bytes) => {
      const s = read(bytes as Uint8Array);
      const event = msg(s, 2) ?? msg(s, 3);
      return { seq: num(s, 1), stopId: str(s, 4), time: event && num(event, 2) ? num(event, 2) * 1000 : null, skipped: num(s, 5) === 1 };
    });
    trips.push({
      tripId: str(trip, 1), startTime: str(trip, 2), startDate: str(trip, 3),
      cancelled: num(trip, 4) === 3, routeId: str(trip, 5), stops,
    });
  }
  return { timestamp: num(header, 3) * 1000, trips };
}

export async function fetchFeed(): Promise<Feed> {
  const res = await fetch(FEED_URL, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  return decodeFeed(new Uint8Array(await res.arrayBuffer()));
}
