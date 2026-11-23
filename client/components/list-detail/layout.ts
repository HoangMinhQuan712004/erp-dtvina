import { createContext, useContext, useSyncExternalStore } from 'react';

/**
 * The widths of the list-and-detail pattern (docs/design/roles-page-ui.md, mục 4, "Các khổ"): two panes from 1024px,
 * one pane below with the list in a sheet (from the left on a tablet, from the bottom on a phone, under 768px).
 */
export const TWO_PANES_QUERY = '(min-width: 1024px)';
export const PHONE_QUERY = '(max-width: 767px)';

export type ListDetailWidth = 'wide' | 'tablet' | 'phone';

/** Whether a media query matches now, following changes; false where `matchMedia` is missing (tests, server). */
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

/**
 * The width class of the screen. Without `matchMedia` (a test) it reads as wide, so tests see both panes.
 */
export function useListDetailWidth(): ListDetailWidth {
  const hasMedia =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function';
  const wide = useMediaQuery(TWO_PANES_QUERY);
  const phone = useMediaQuery(PHONE_QUERY);
  if (!hasMedia) return 'wide';
  return wide ? 'wide' : phone ? 'phone' : 'tablet';
}

export interface ListDetailState {
  readonly width: ListDetailWidth;
  /** The list stands beside the detail; otherwise it opens in a sheet from the detail header's switcher. */
  readonly listInline: boolean;
  readonly openList: () => void;
  /** Closes the list's sheet, after a pick; nothing when the list is inline. */
  readonly closeList: () => void;
}

export const ListDetailContext = createContext<ListDetailState>({
  width: 'wide',
  listInline: true,
  openList: () => {},
  closeList: () => {},
});

/** The state of the enclosing `ListDetail`; outside one, a wide screen with the list inline. */
export function useListDetail(): ListDetailState {
  return useContext(ListDetailContext);
}
