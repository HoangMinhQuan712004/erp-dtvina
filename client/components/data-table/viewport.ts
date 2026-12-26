import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/** Below the `md` breakpoint, the width `useIsMobile` and the sidebar also use. */
const PHONE_QUERY = '(max-width: 767px)';

export function phoneMedia(): MediaQueryList | undefined {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function'
    ? window.matchMedia(PHONE_QUERY)
    : undefined;
}

/** Whether the viewport is phone-sized, read on the first render so a phone never flashes the table. */
export function useIsPhone(enabled: boolean, query = phoneMedia): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = enabled ? query() : undefined;
      if (typeof media?.addEventListener !== 'function') return () => {};
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    [enabled, query],
  );
  return useSyncExternalStore(
    subscribe,
    () => enabled && query()?.matches === true,
    () => false,
  );
}

let fontEpoch = 0;
const fontListeners = new Set<() => void>();
let fontWatching = false;

/**
 * A number that goes up each time a web font finishes loading. A column measured while the page still draws in the
 * fallback font is narrower than its heading once the real font arrives (a "Trạng t…" cut with room to spare on the
 * right), so the table measures again when it changes (docs: `.agents/rules/components.md`, "Tiêu đề cột không bị cắt").
 */
export function useFontEpoch(): number {
  const global = useSyncExternalStore(
    (onChange) => {
      fontListeners.add(onChange);
      const fonts =
        typeof document === 'undefined' ? undefined : document.fonts;
      if (
        fonts &&
        !fontWatching &&
        typeof fonts.addEventListener === 'function'
      ) {
        fontWatching = true;
        fonts.addEventListener('loadingdone', () => {
          fontEpoch += 1;
          for (const listener of fontListeners) listener();
        });
      }
      return () => fontListeners.delete(onChange);
    },
    () => fontEpoch,
    () => 0,
  );
  // `loadingdone` is missed when the font finishes (a cached file does, within a frame) before this hook has subscribed,
  // which left a table measured in the fallback font for good (owner, 2026-11-28). The `ready` promise settles whenever
  // the fonts are done, however early, so each table measures once more after it.
  // perf-client4b: a table mounted after the fonts are done started at 0 and measured a second time for nothing when `ready`
  // resolved a microtask later (sổ cái 3 passes, one of them this). It starts at 1 then; a font still loading keeps 0, and
  // `loadingdone` / `ready` bump it as before.
  const [settled, setSettled] = useState(() =>
    typeof document !== 'undefined' && document.fonts?.status === 'loaded'
      ? 1
      : 0,
  );
  // Nothing left to wait for once it is settled, and reading `ready` then lays the page out (lib/after-fonts.ts).
  useEffect(() => {
    if (settled) return;
    let live = true;
    void document.fonts?.ready?.then(() => {
      if (live) setSettled(1);
    });
    return () => {
      live = false;
    };
  }, [settled]);
  return global * 2 + settled;
}
