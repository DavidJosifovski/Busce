import { useEffect, useState } from 'preact/hooks';
import type { Timetable } from './types.ts';
import { fetchFeed, type Feed } from './realtime.ts';

export function useTimetable() {
  const [tt, setTt] = useState<Timetable | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    fetch('./data/timetable.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setTt, () => setFailed(true));
  };
  useEffect(load, []);
  return { tt, failed, retry: load };
}

export interface Live { feed: Feed | null; error: boolean; fetchedAt: number; now: number; refresh: () => Promise<void> }

const INTERVAL = 15_000;
let feed: Feed | null = null;
let fetchedAt = 0;
let error = false;
let failures = 0;
let timer: ReturnType<typeof setTimeout>;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

function refresh(): Promise<void> {
  clearTimeout(timer);
  pending ??= fetchFeed()
    .then((f) => { feed = f; fetchedAt = Date.now(); error = false; failures = 0; }, () => { error = true; failures++; })
    .finally(() => {
      pending = null;
      listeners.forEach((l) => l());
      // Back off while failing, up to two minutes; stop entirely in the background.
      if (!document.hidden) timer = setTimeout(refresh, Math.min(INTERVAL * 2 ** failures, 120_000));
    });
  return pending;
}

export function useLive(): Live {
  const [, tick] = useState(0);
  useEffect(() => {
    const bump = () => tick((n) => n + 1);
    listeners.add(bump);
    const clock = setInterval(bump, 1000 * 5);
    const visibility = () => { if (document.hidden) clearTimeout(timer); else { bump(); void refresh(); } };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', refresh);
    void refresh();
    return () => {
      listeners.delete(bump);
      clearInterval(clock);
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', refresh);
    };
  }, []);
  return { feed, error, fetchedAt, now: Date.now(), refresh };
}

const KEY = 'favourites';
const readFavourites = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } };

export function useFavourites() {
  const [ids, setIds] = useState<string[]>(readFavourites);
  const toggle = (id: string) => {
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    localStorage.setItem(KEY, JSON.stringify(next));
    setIds(next);
  };
  return { ids, toggle };
}
