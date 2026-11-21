import { useSyncExternalStore } from 'react';

/**
 * Whether a media query matches now, following changes; false where `matchMedia` is missing. The Organization page
 * picks its layout by it (owner rule 2026-11-21: tablets and phones are first-class): one pane under 1280px (where the shell
 * stops pinning its sidebar, so tablets in either orientation) and no dragging on a touch screen.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener?.('change', onChange);
      return () => list?.removeEventListener?.('change', onChange);
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}

/** Below this width the tree and the selected unit take turns in one pane. */
export const SINGLE_PANE_QUERY = '(max-width: 1279px)';
