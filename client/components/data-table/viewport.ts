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
