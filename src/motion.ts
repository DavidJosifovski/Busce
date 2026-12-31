// iOS-style screen transitions. p is how far the top screen is dismissed: 0 = fully open, 1 = gone.
export const DURATION = 500;
const EASE = 'cubic-bezier(.32,.72,0,1)'; // fast start, long soft landing; close to the iOS spring

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let animateNext = false;
/** Call just before opening a screen, so that only new screens slide in (not ones restored by a tab switch). */
export const willPush = () => { animateNext = true; };
export const takePush = () => { const v = animateNext; animateNext = false; return v; };

/** The screen that shows through behind `page`. */
export const below = (page: HTMLElement) => page.parentElement?.previousElementSibling?.querySelector<HTMLElement>(':scope > .page') ?? null;

export function place(page: HTMLElement, under: HTMLElement | null, p: number, ms = 0) {
  const time = reduced() ? 0 : ms;
  page.style.transition = time ? `transform ${time}ms ${EASE}` : 'none';
  page.style.transform = p ? `translate3d(${p * 100}%,0,0)` : '';
  if (!under) return;
  under.style.transition = page.style.transition;
  under.style.transform = p < 1 ? `translate3d(${-30 * (1 - p)}%,0,0)` : '';
  // The shade is its own layer: fading it costs nothing per frame, unlike restyling the whole screen.
  const shade = under.querySelector<HTMLElement>(':scope > .shade')!;
  shade.style.transition = time ? `opacity ${time}ms ${EASE}` : 'none';
  shade.style.opacity = String(0.12 * (1 - p));
}

/** Slides the screen away, then calls `done`. Taps are ignored meanwhile. */
export function leave(page: HTMLElement, under: HTMLElement | null, done: () => void, ms = DURATION) {
  const main = page.closest('main');
  if (main?.classList.contains('moving')) return;
  main?.classList.add('moving');
  place(page, under, 1, ms);
  setTimeout(() => { main?.classList.remove('moving'); done(); }, reduced() ? 0 : ms);
}
