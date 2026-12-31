import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Arrival, Status } from './data/arrivals.ts';
import { clock } from './data/time.ts';
import { below, DURATION, leave, place, takePush } from './motion.ts';

export const Chevron = () => <svg class="chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" /></svg>;

export function Page({ title, back, action, onRefresh, above, children }: {
  above?: ComponentChildren; title: string; back?: () => void; action?: ComponentChildren; onRefresh?: () => Promise<void>; children: ComponentChildren;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const page = useRef<HTMLElement>(null);
  const start = useRef<{ x: number; y: number; mode: '' | 'back' | 'pull' | 'none' }>({ x: 0, y: 0, mode: 'none' });
  // recent finger position, to tell a flick from a slow drag
  const track = useRef({ x: 0, t: 0, speed: 0 });

  const dismiss = (ms?: number) => leave(page.current!, below(page.current!), back!, ms);

  useLayoutEffect(() => {
    const el = page.current!;
    if (!back) return;
    const under = below(el);
    if (!takePush()) return place(el, under, 0);
    place(el, under, 1);
    // Start only once the new screen has been drawn. Starting while it is still being built makes
    // the first frame arrive late, and the slide visibly jumps ahead.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => place(el, under, 0, DURATION));
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const touchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    start.current = { x: t.clientX, y: t.clientY, mode: '' };
    track.current = { x: t.clientX, t: e.timeStamp, speed: 0 };
  };
  const touchMove = (e: TouchEvent) => {
    const t = e.touches[0], s = start.current;
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (s.mode === '' && Math.abs(dx) + Math.abs(dy) > 10) {
      if (back && s.x < 40 && dx > Math.abs(dy)) s.mode = 'back';
      else if (onRefresh && dy > Math.abs(dx) && scroller.current!.scrollTop <= 0) s.mode = 'pull';
      else s.mode = 'none';
    }
    if (s.mode === 'back') {
      const last = track.current, dt = e.timeStamp - last.t;
      if (dt > 0) track.current = { x: t.clientX, t: e.timeStamp, speed: (t.clientX - last.x) / dt };
      place(page.current!, below(page.current!), Math.max(0, dx) / page.current!.offsetWidth);
    }
    if (s.mode === 'pull') setPull(Math.min(80, Math.max(0, dy * 0.45)));
  };
  const touchEnd = (e: TouchEvent) => {
    if (start.current.mode === 'back') {
      const el = page.current!;
      const p = Math.max(0, e.changedTouches[0].clientX - start.current.x) / el.offsetWidth;
      // px per ms; a finger that rested before lifting is not a flick
      const speed = e.timeStamp - track.current.t < 80 ? track.current.speed : 0;
      const go = e.type !== 'touchcancel' && (speed > 0.3 || (p > 0.45 && speed > -0.3));
      if (go) dismiss(Math.max(200, DURATION * (1 - p)));
      else place(el, below(el), 0, 300);
    }
    if (start.current.mode === 'pull' && pull > 55 && onRefresh) {
      setBusy(true);
      void onRefresh().finally(() => setBusy(false));
    }
    start.current.mode = 'none';
    setPull(0);
  };

  return (
    <section ref={page} class={`page${back ? ' pushed' : ''}`}
      onTouchStart={touchStart} onTouchMove={touchMove} onTouchEnd={touchEnd} onTouchCancel={touchEnd}>
      <div class="shade" aria-hidden="true" />
      <header class={scrolled ? 'bar scrolled' : 'bar'}>
        <div class="bar-side">{back && <button class="back" onClick={() => dismiss()}><svg viewBox="0 0 10 18" aria-hidden="true"><path d="M9 1L1 9l8 8" /></svg>Назад</button>}</div>
        <div class="bar-title" aria-hidden="true">{title}</div>
        <div class="bar-side end">{action}</div>
      </header>
      <div class="scroll" ref={scroller} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 38)}>
        <div class={`spinner-row${busy || pull ? ' on' : ''}${pull ? ' dragging' : ''}`} style={{ height: busy ? 44 : pull }}>
          <span class={busy ? 'spinner spin' : 'spinner'} />
        </div>
        {above}
        <h1>{title}</h1>
        {children}
      </div>
    </section>
  );
}

export const Group = ({ title, note, children }: { title?: ComponentChildren; note?: ComponentChildren; children: ComponentChildren }) => (
  <div class="group">
    {title && <h2>{title}</h2>}
    <div class="list">{children}</div>
    {note && <p class="note">{note}</p>}
  </div>
);

export const Row = ({ lead, title, sub, trail, onClick }: {
  lead?: ComponentChildren; title: ComponentChildren; sub?: ComponentChildren; trail?: ComponentChildren; onClick?: () => void;
}) => {
  const body = (
    <>
      {lead}
      <span class="main"><span class="title">{title}</span>{sub && <span class="sub">{sub}</span>}</span>
      {trail}
      {onClick && <Chevron />}
    </>
  );
  return onClick ? <button class="row" onClick={onClick}>{body}</button> : <div class="row">{body}</div>;
};

/** A minimal bus: a red body with the line number, on two wheels. */
export const Badge = ({ line }: { line: string }) => (
  <svg class="bus" viewBox="0 0 64 48" role="img" aria-label={`Линија ${line}`}>
    <path fill="#d0112b" d="M9 1H52Q61 1 62.5 10L63 15V36Q63 42 57 42H7Q1 42 1 36V9Q1 1 9 1Z" />
    <text x="32" y="22" text-anchor="middle" dominant-baseline="central" fill="#fff" textLength={line.length > 3 ? 48 : undefined} lengthAdjust="spacingAndGlyphs">{line}</text>
    <g fill="#8e8e93"><circle cx="15" cy="42" r="5" /><circle cx="49" cy="42" r="5" /></g>
  </svg>
);

/** The Бусче mark and name. */
export const Brand = () => (
  <div class="brand">
    <img src="./icon.svg" alt="" width="40" height="40" />
    Бусче
  </div>
);

export const Segmented = <T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) => (
  <div class="segmented" role="tablist" style={`--n:${options.length};--i:${options.findIndex(([v]) => v === value)}`}>
    {options.map(([v, label]) => (
      <button key={v} role="tab" aria-selected={v === value} onClick={() => onChange(v)}>{label}</button>
    ))}
  </div>
);

export const Empty = ({ title, text, children }: { title: string; text?: string; children?: ComponentChildren }) => (
  <div class="empty"><strong>{title}</strong>{text && <p>{text}</p>}{children}</div>
);

export function statusText(s: Status): string {
  switch (s.kind) {
    case 'ontime': return 'Навреме';
    case 'late': return `Доцни ${s.minutes} мин`;
    case 'early': return `Порано ${s.minutes} мин`;
    case 'unsure': return 'Непотврдено';
    case 'scheduled': return 'Според возен ред';
    case 'live': return 'Во живо';
    case 'cancelled': return 'Откажан';
  }
}

export function ArrivalRow({ a, now }: { a: Arrival; now: number }) {
  const minutes = Math.floor((a.time - now) / 60_000);
  const estimated = a.status.kind === 'scheduled' || a.status.kind === 'unsure';
  // Blue marks a bus that is close: indigo from 10 minutes away, blue from 5.
  const near = a.status.kind === 'cancelled' || minutes > 10 ? '' : minutes > 5 ? ' near' : ' soon';
  return (
    <Row lead={<Badge line={a.route} />} title={a.headsign}
      sub={statusText(a.status)}
      trail={
        <span class={`eta${estimated ? ' estimated' : ''}${a.status.kind === 'cancelled' ? ' struck' : ''}${near}`}>
          <b>{minutes >= 60 ? clock(a.time) : minutes < 1 ? 'сега' : `${minutes} мин`}</b>
          {minutes < 60 && <small>{clock(a.time)}</small>}
        </span>
      } />
  );
}
