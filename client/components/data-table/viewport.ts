import { useCallback, useSyncExternalStore } from 'react';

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
  return useSyncExternalStore(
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
}
