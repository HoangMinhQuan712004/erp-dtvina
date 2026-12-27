/**
 * Work that may wait (.agents/rules/performance.md, "Preloading never goes first"): `requestIdleCallback` only says the
 * main thread is free, which it is while a screen waits for its code and data, so preloads started then took the
 * connections ahead of them. This waits until nothing has finished downloading for a moment as well. Returns the cancel.
 */
const GAP_MS = 500;
/** A page that never goes quiet still preloads in the end. */
const MOST_MS = 10_000;

export function whenQuiet(run: () => void): () => void {
  const from = performance.now();
  let last = from;
  let timer: number | undefined;
  let idle: number | undefined;
  let observer: PerformanceObserver | undefined;
  if (typeof PerformanceObserver === 'function') {
    observer = new PerformanceObserver(() => {
      last = performance.now();
    });
    observer.observe({ type: 'resource' });
  }
  const go = () => {
    observer?.disconnect();
    run();
  };
  const look = () => {
    const now = performance.now();
    if (now - last < GAP_MS && now - from < MOST_MS) {
      timer = window.setTimeout(look, GAP_MS - (now - last));
    } else if (typeof window.requestIdleCallback === 'function') {
      idle = window.requestIdleCallback(go, { timeout: 2000 });
    } else go();
  };
  timer = window.setTimeout(look, GAP_MS);
  return () => {
    window.clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    observer?.disconnect();
  };
}
