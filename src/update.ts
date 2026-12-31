// Registers the offline cache and moves to a newly published version as soon as the app is (re)opened.
// Only right after opening: later, a reload would throw the rider off the screen they are reading.
const JUST_OPENED = 8000;

export function keepUpToDate() {
  const sw = navigator.serviceWorker;
  let asked = false;
  sw.addEventListener('controllerchange', () => { if (asked) location.reload(); });
  void sw.register('./sw.js').then((reg) => {
    const apply = (worker: ServiceWorker) => {
      // No controller means this is the first install, so the page is already the newest.
      if (!sw.controller || performance.now() > JUST_OPENED || document.querySelector('.page.pushed')) return;
      asked = true;
      worker.postMessage('update');
    };
    const watch = (worker: ServiceWorker | null) => {
      if (!worker) return;
      if (worker.state === 'installed') apply(worker);
      else worker.addEventListener('statechange', () => { if (worker.state === 'installed') apply(worker); });
    };
    watch(reg.waiting);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    void reg.update().catch(() => {});
  });
}
