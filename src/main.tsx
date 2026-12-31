import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useFavourites, useLive, useTimetable } from './data/store.ts';
import { LineScreen, Nearby, Schedule, Search, StopScreen, TimesScreen, type Ctx, type View } from './screens.tsx';
import { Empty } from './ui.tsx';
import { leave, willPush } from './motion.ts';
import { keepUpToDate } from './update.ts';
import './styles.css';

const TABS = [
  ['nearby', 'Во близина', 'M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11zm0-8.5a2.5 2.5 0 110-5 2.5 2.5 0 010 5z'],
  ['schedule', 'Возен ред', 'M12 3a9 9 0 110 18 9 9 0 010-18zm0 4v5l3.5 2'],
  ['search', 'Барај', 'M10.5 4a6.5 6.5 0 110 13 6.5 6.5 0 010-13zM15.5 15.5L21 21'],
] as const;
type Tab = (typeof TABS)[number][0];

function App() {
  const { tt, failed, retry } = useTimetable();
  const live = useLive();
  const favourites = useFavourites();
  const [tab, setTab] = useState<Tab>('nearby');
  const [stacks, setStacks] = useState<Record<Tab, View[]>>({ nearby: [], schedule: [], search: [] });
  const stack = stacks[tab];
  const setStack = (next: View[]) => setStacks((s) => ({ ...s, [tab]: next }));
  const back = () => setStack(stack.slice(0, -1));

  useEffect(() => { if (tt) document.getElementById('splash')?.remove(); }, [tt]);

  if (failed) document.getElementById('splash')?.remove();
  if (failed) return <main><Empty title="Не може да се вчита возниот ред" text="Проверете ја врската и обидете се повторно."><button class="primary" onClick={retry}>Обиди се пак</button></Empty></main>;
  if (!tt) return null;
  const ctx: Ctx = { tt, live, favourites, open: (v) => { willPush(); setStack([...stack, v]); } };

  // Tapping the current tab slides straight back to its first screen.
  const popToRoot = () => {
    const pages = [...document.querySelectorAll<HTMLElement>('.tab:not([hidden]) .page')];
    if (pages.length < 2) return;
    pages.slice(1, -1).forEach((p) => (p.style.visibility = 'hidden'));
    leave(pages[pages.length - 1], pages[0], () => setStack([]));
  };

  return (
    <>
      <main>
        {TABS.map(([id]) => (
          <div class="tab" key={id} hidden={id !== tab}>
            {/* Hidden tabs are unmounted, but their navigation stack is kept. */}
            {id === tab && (
              <>
                <div class="layer" key="root">
                  {id === 'nearby' ? <Nearby ctx={ctx} /> : id === 'schedule' ? <Schedule ctx={ctx} /> : <Search ctx={ctx} />}
                </div>
                {stack.map((v, i) => (
                  <div class="layer" key={`${i}-${JSON.stringify(v)}`}>
                    {v.kind === 'stop' ? <StopScreen ctx={ctx} stop={v.stop} back={back} />
                      : v.kind === 'line' ? <LineScreen ctx={ctx} route={v.route} back={back} />
                      : <TimesScreen ctx={ctx} route={v.route} pattern={v.pattern} at={v.at} back={back} />}
                  </div>
                ))}
              </>
            )}
          </div>
        ))}
      </main>
      <nav class="tabs">
        {TABS.map(([id, label, path]) => (
          <button key={id} aria-current={id === tab} onClick={() => (id === tab ? popToRoot() : setTab(id))}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>{label}
          </button>
        ))}
      </nav>
    </>
  );
}

// iOS Safari only shows pressed states when something listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });
render(<App />, document.getElementById('app')!);
if (import.meta.env.PROD && 'serviceWorker' in navigator) keepUpToDate();
