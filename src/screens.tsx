import { useEffect, useMemo, useState } from 'preact/hooks';
import { DAY_TYPES, type DayType, type Timetable } from './data/types.ts';
import { arrivalsAt, dayTypeFor, type Arrival } from './data/arrivals.ts';
import { clockFromSeconds, skopjeDate } from './data/time.ts';
import { matches, rank } from './data/text.ts';
import type { Live } from './data/store.ts';
import { ArrivalRow, Badge, Brand, Empty, Group, Page, Row, Segmented } from './ui.tsx';

export type View = { kind: 'stop'; stop: number } | { kind: 'line'; route: number } | { kind: 'times'; route: number; pattern: number; at: number };

export interface Ctx {
  tt: Timetable; live: Live; open: (v: View) => void;
  favourites: { ids: string[]; toggle: (id: string) => void };
}

const DAY_NAMES: Record<DayType, string> = { weekday: 'Работен ден', sat: 'Сабота', sun: 'Недела' };

/** Tells the rider when what they see is not live. */
function Freshness({ live }: { live: Live }) {
  if (!live.feed) return <p class={live.error ? 'banner' : 'fresh'}>{live.error ? 'Нема врска со податоците во живо. Прикажан е возниот ред.' : 'Се вчитува во живо…'}</p>;
  const age = Math.max(0, Math.round((live.now - live.feed.timestamp) / 1000));
  if (live.error || age > 90) return <p class="banner">Податоците во живо се стари {age < 120 ? `${age} с` : `${Math.round(age / 60)} мин`}.</p>;
  return <p class="fresh"><span class="dot" />Ажурирано пред {age} с</p>;
}

// Scanning every trip per stop is cheap, but not on every re-render of a list.
function useArrivals(tt: Timetable, live: Live, stops: number[]): Arrival[][] {
  const minute = Math.floor(live.now / 15_000);
  return useMemo(() => stops.map((s) => arrivalsAt(tt, s, live.feed, live.now)), [tt, live.feed, minute, stops.join()]);
}

function StopList({ ctx, stops, distance }: { ctx: Ctx; stops: number[]; distance?: number[] }) {
  return (
    <Group>
      {stops.map((s, i) => (
        <Row key={s} title={<span class="stop-name">{ctx.tt.stops[s].name}</span>}
          trail={distance && <span class="distance">{formatDistance(distance[i])}</span>}
          onClick={() => ctx.open({ kind: 'stop', stop: s })} />
      ))}
    </Group>
  );
}

const formatDistance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} м` : `${(m / 1000).toFixed(1)} км`);

function metres(aLat: number, aLon: number, bLat: number, bLon: number) {
  const x = (bLon - aLon) * Math.cos(((aLat + bLat) * Math.PI) / 360), y = bLat - aLat;
  return Math.hypot(x, y) * 111_320;
}

type Position = { lat: number; lon: number };
// Kept outside the component so switching tabs does not forget it.
let lastPosition: Position | null = null;

export function Nearby({ ctx }: { ctx: Ctx }) {
  const [position, setPosition] = useState(lastPosition);
  const [state, setState] = useState<'' | 'asking' | 'denied'>('');
  const locate = () => {
    if (!navigator.geolocation) return setState('denied');
    setState('asking');
    navigator.geolocation.getCurrentPosition(
      (p) => { lastPosition = { lat: p.coords.latitude, lon: p.coords.longitude }; setPosition(lastPosition); setState(''); },
      () => setState('denied'),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 });
  };
  // If location was already allowed, use it straight away. This never opens a permission prompt.
  useEffect(() => {
    navigator.permissions?.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') locate(); }, () => {});
  }, []);
  const favourites = ctx.favourites.ids.map((id) => ctx.tt.stops.findIndex((s) => s.id === id)).filter((i) => i >= 0);
  const near = position
    ? ctx.tt.stops.map((s, i) => [i, metres(position.lat, position.lon, s.lat, s.lon)])
        .filter(([i, d]) => d < 2000 && !favourites.includes(i)).sort((a, b) => a[1] - b[1]).slice(0, 10)
    : [];
  return (
    <Page title="Во близина" above={<Brand />}>
      {!!favourites.length && <><h3>Омилени</h3><StopList ctx={ctx} stops={favourites} /></>}
      {position ? (
        <>
          <h3>Најблиски постојки</h3>
          {near.length ? <StopList ctx={ctx} stops={near.map((n) => n[0])} distance={near.map((n) => n[1])} />
            : <Empty title="Нема постојки во радиус од 2 км" />}
          <button class="secondary" onClick={locate}>{state === 'asking' ? 'Се бара…' : 'Освежи локација'}</button>
        </>
      ) : (
        <Empty title="Најдете ги постојките околу вас" text={state === 'denied' ? 'Локацијата не е достапна. Дозволете ја во поставките на телефонот или побарајте постојка во „Барај“.' : 'Локацијата останува на вашиот телефон.'}>
          <button class="primary" onClick={locate}>{state === 'asking' ? 'Се бара…' : 'Користи ја мојата локација'}</button>
        </Empty>
      )}
      <p class="note center">Неофицијална апликација. Податоци: ЈСП Скопје преку Modeshift.</p>
    </Page>
  );
}

export function StopScreen({ ctx, stop, back }: { ctx: Ctx; stop: number; back: () => void }) {
  const s = ctx.tt.stops[stop];
  const [list] = useArrivals(ctx.tt, ctx.live, [stop]);
  const fav = ctx.favourites.ids.includes(s.id);
  return (
    <Page title={s.name} back={back} onRefresh={ctx.live.refresh}
      action={<button class={fav ? 'star on' : 'star'} aria-pressed={fav} aria-label="Омилена постојка" onClick={() => ctx.favourites.toggle(s.id)}>
        <svg viewBox="0 0 24 24"><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" /></svg></button>}>
      <Freshness live={ctx.live} />
      {list.length
        ? <Group title={`Постојка ${s.code}`}>{list.slice(0, 30).map((a) => <ArrivalRow key={a.key} a={a} now={ctx.live.now} />)}</Group>
        : <Empty title="Нема поаѓања во следните 3 часа" />}
    </Page>
  );
}

const byName = (a: string, b: string) => a.localeCompare(b, 'mk', { numeric: true });

export function Schedule({ ctx }: { ctx: Ctx }) {
  const routes = useMemo(() => {
    const used = new Set(ctx.tt.patterns.map((p) => p.route));
    return [...used].sort((a, b) => byName(ctx.tt.routes[a].name, ctx.tt.routes[b].name));
  }, [ctx.tt]);
  return (
    <Page title="Возен ред">
      <Group>
        {routes.map((r) => <LineRow key={r} ctx={ctx} route={r} />)}
      </Group>
    </Page>
  );
}

function LineRow({ ctx, route }: { ctx: Ctx; route: number }) {
  const ends = [...new Set(ctx.tt.patterns.filter((p) => p.route === route).map((p) => p.headsign))];
  return <Row lead={<Badge line={ctx.tt.routes[route].name} />} title={ends.slice(0, 2).join(' · ')} onClick={() => ctx.open({ kind: 'line', route })} />;
}

export function LineScreen({ ctx, route, back }: { ctx: Ctx; route: number; back: () => void }) {
  // The most used stop sequence in each direction stands for that direction.
  const directions = useMemo(() => {
    const counts = new Map<number, number>();
    for (const t of DAY_TYPES.flatMap((d) => ctx.tt.days[d] ?? [])) counts.set(t[1], (counts.get(t[1]) ?? 0) + 1);
    const best = new Map<number, number>();
    ctx.tt.patterns.forEach((p, i) => {
      if (p.route !== route) return;
      const current = best.get(p.dir);
      if (current === undefined || (counts.get(i) ?? 0) > (counts.get(current) ?? 0)) best.set(p.dir, i);
    });
    return [...best.values()];
  }, [ctx.tt, route]);
  const [index, setIndex] = useState('0');
  const pattern = ctx.tt.patterns[directions[+index]];
  return (
    <Page title={`Линија ${ctx.tt.routes[route].name}`} back={back}>
      {directions.length > 1 && <Segmented value={index} onChange={setIndex}
        options={directions.map((p, i) => [String(i), `кон ${ctx.tt.patterns[p].headsign}`])} />}
      <Group note="Допрете постојка за часовите на поаѓање.">
        {pattern.stops.map((s, k) => (
          <Row key={`${index}-${k}`} lead={<span class="step">{k + 1}</span>} title={ctx.tt.stops[s].name}
            onClick={() => ctx.open({ kind: 'times', route, pattern: directions[+index], at: k })} />
        ))}
      </Group>
    </Page>
  );
}

export function TimesScreen({ ctx, route, pattern, at, back }: { ctx: Ctx; route: number; pattern: number; at: number; back: () => void }) {
  const { tt } = ctx;
  const base = tt.patterns[pattern];
  const stop = base.stops[at];
  const [day, setDay] = useState<DayType>(() => dayTypeFor(tt, skopjeDate(Date.now())));
  const hours = useMemo(() => {
    const seconds: number[] = [];
    for (const [, pi, start] of tt.days[day] ?? []) {
      const p = tt.patterns[pi];
      if (p.route !== route || p.dir !== base.dir) continue;
      const k = p.stops.indexOf(stop);
      if (k >= 0) seconds.push(start + p.offsets[k]);
    }
    const out = new Map<string, string[]>();
    for (const s of [...new Set(seconds)].sort((a, b) => a - b)) {
      const [h, m] = clockFromSeconds(s).split(':');
      const list = out.get(h);
      if (list) list.push(m); else out.set(h, [m]);
    }
    return [...out];
  }, [tt, day, route, pattern, at]);
  return (
    <Page title={tt.stops[stop].name} back={back}>
      <p class="fresh">Линија {tt.routes[route].name} кон {base.headsign}</p>
      <Segmented value={day} onChange={setDay} options={DAY_TYPES.map((d) => [d, DAY_NAMES[d]])} />
      {!tt.days[day] ? <Empty title="Сè уште не е достапно" text="ЈСП засега не го објавил овој возен ред во податоците." />
        : !hours.length ? <Empty title="Нема поаѓања" />
        : <Group>{hours.map(([h, m]) => <div class="row hour" key={h}><b>{h}</b><span>{m.map((x) => <i key={x}>{x}</i>)}</span></div>)}</Group>}
      <button class="secondary" onClick={() => ctx.open({ kind: 'stop', stop })}>Пристигнувања во живо</button>
    </Page>
  );
}

export function Search({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState('');
  const q = query.trim();
  const lines = q ? [...new Set(ctx.tt.patterns.map((p) => p.route))]
    .filter((r) => matches(ctx.tt.routes[r].name, q)).sort((a, b) => byName(ctx.tt.routes[a].name, ctx.tt.routes[b].name)).slice(0, 6) : [];
  const stops = q ? ctx.tt.stops.map((s, i) => [s, i] as const)
    .filter(([s]) => s.code === q || matches(s.name, q))
    .sort((a, b) => Number(b[0].code === q) - Number(a[0].code === q) || rank(a[0].name, q) - rank(b[0].name, q) || byName(a[0].name, b[0].name)).slice(0, 40) : [];
  return (
    <Page title="Барај">
      <input class="search" type="search" placeholder="Постојка, број или линија" value={query}
        autocomplete="off" autocorrect="off" spellcheck={false} enterkeyhint="search"
        onInput={(e) => setQuery(e.currentTarget.value)} />
      {!!lines.length && <Group title="Линии">{lines.map((r) => <LineRow key={r} ctx={ctx} route={r} />)}</Group>}
      {!!stops.length && <Group title="Постојки">{stops.map(([s, i]) => <Row key={s.id} title={s.name} sub={`Постојка ${s.code}`} onClick={() => ctx.open({ kind: 'stop', stop: i })} />)}</Group>}
      {q && !lines.length && !stops.length && <Empty title="Нема резултати" />}
    </Page>
  );
}
