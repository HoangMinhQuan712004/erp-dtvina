import { createContext, useContext } from 'react';

export const TablePlaceContext = createContext(0);

/** The width of the place the table draws in, in px (0 before it is measured); for cells with a compact form. */
export function useTablePlace(): number {
  return useContext(TablePlaceContext);
}

/**
 * The place the columns share is measured after every layout, and the columns it chooses change the layout: a row that wraps
 * differently moves the page's height across the window's, the page scrollbar (or the dialog's scroll lock) comes or goes, the
 * place is 15px narrower or wider, and the columns are chosen again. At some widths that never settles: React stops it with
 * error #185 (found by the audit on the payment list, 1440 → 1024 → 1440, then the column-settings dialog opening).
 * `recent` holds the times of the latest changes: while more than four fall in 400 ms the place can only get narrower, never
 * wider again, so the loop ends on the narrower of the two states (the columns fit in both). After a quiet moment it is free.
 */
export function settlePlace(
  recent: number[],
  now: number,
  old: number,
  next: number,
): number {
  if (Math.abs(old - next) <= 1) return old;
  while (recent.length > 0 && now - (recent[0] ?? now) > 400) recent.shift();
  recent.push(now);
  return recent.length > 4 ? Math.min(old, next) : next;
}
