import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Runs `measure` after the browser has laid the element out, once after every draw of the caller, before that frame is
 * painted. Reading sizes there costs nothing; reading them in an effect forces a whole layout each time, and a record's
 * screen did that four or five times per opening (owner, 2026-12-26; .agents/rules/performance.md).
 */
export function useMeasureAfterLayout(
  ref: { readonly current: Element | null },
  measure: () => void,
): void {
  const latest = useRef(measure);
  const watch = useRef<ResizeObserver | null>(null);
  useLayoutEffect(() => {
    latest.current = measure;
    const element = ref.current;
    if (!element) return;
    if (typeof ResizeObserver === 'undefined') {
      latest.current();
      return;
    }
    watch.current ??= new ResizeObserver(() => latest.current());
    // Observing again makes the observer report the size again, after the next layout.
    watch.current.unobserve(element);
    watch.current.observe(element);
  });
  useEffect(
    () => () => {
      watch.current?.disconnect();
      watch.current = null;
    },
    [],
  );
}
