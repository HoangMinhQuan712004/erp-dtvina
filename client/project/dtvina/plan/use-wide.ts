import { useSyncExternalStore } from 'react';

/** Whether the window has room for the table; under it the rows are cards. One of the two is drawn, never both. */
export function useWide(from: '64rem' | '80rem'): boolean {
  const query = `(min-width: ${from})`;
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener('change', changed);
      return () => list?.removeEventListener('change', changed);
    },
    () => window.matchMedia?.(query).matches ?? true,
  );
}
