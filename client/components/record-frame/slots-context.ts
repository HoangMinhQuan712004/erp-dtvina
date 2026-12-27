import {
  createContext,
  useContext,
  useLayoutEffect,
  type ReactNode,
} from 'react';

/**
 * The places a record screen offers to what its tab draws (record-layout.md rules 1-3, 10, 27, 34). `RecordPage` with
 * `propertyColumn` owns the head, the required-fields row above the tabs, the property column
 * and the bar under both columns; the type's tab draws ONE component that holds the form state and sends each part to its
 * place with `RecordSlot`. That keeps the state in one component while the parts stand where the layout needs them, and
 * lets the page move a part when the pane's width changes (under 64rem the summary groups stand above the tabs and the rest
 * of the column under the body; from 64rem both are the right column).
 */
export interface RecordSlotNodes {
  /** Between the head and the tabs: the facts line, or the required fields of a draft. */
  readonly above: HTMLElement | null;
  /** The summary groups of the property column ("Tiền", "Thanh toán"). */
  readonly summary: HTMLElement | null;
  /** The other groups of the property column. */
  readonly properties: HTMLElement | null;
  /** The bar under both columns ("Đã sửa N ô", "Lưu nháp"). */
  readonly bar: HTMLElement | null;
}

export type RecordSlotName = keyof RecordSlotNodes;

export const RecordSlotsContext = createContext<RecordSlotNodes | null>(null);

/** The slots of the record page around this component, or null outside one (a create page draws everything inline). */
export function useRecordSlots(): RecordSlotNodes | null {
  return useContext(RecordSlotsContext);
}

/**
 * Whether a record page with slots is around, for who only asks that. The nodes themselves arrive one commit after the
 * page, and a form that listened to them was drawn a second time for it.
 */
export const OnRecordPageContext = createContext(false);

export function useOnRecordPage(): boolean {
  return useContext(OnRecordPageContext);
}

/**
 * "Người" (created by, last edited by, owner, assigned) for a document frame the page does not own the column of: the frame
 * draws it at the foot of its own right column, so the bar stays the last thing on the screen (wave 2c; before, the page drew it
 * after the frame and the bar stood in the middle of the screen with "Người" under it).
 */
export const RecordPeopleContext = createContext<ReactNode>(null);

export function useRecordPeople(): ReactNode {
  return useContext(RecordPeopleContext);
}

/**
 * The band's main values for the head's one-line summary (record-layout.md rule 38): a record page offers the setter, a frame
 * calls `useBandSummary` with the strings to show (a payment's "Thu tiền", the party, the amount, the date). The page draws them
 * in the head only while the band is scrolled out of view. Strings only, so the effect has a stable key.
 */
export const RecordSummaryContext = createContext<
  ((items: readonly string[] | null) => void) | null
>(null);

export function useBandSummary(items: readonly string[] | undefined): void {
  const set = useContext(RecordSummaryContext);
  const key = items?.join('\u0000') ?? '';
  useLayoutEffect(() => {
    if (!set) return;
    set(key ? key.split('\u0000') : null);
    return () => set(null);
  }, [set, key]);
}
