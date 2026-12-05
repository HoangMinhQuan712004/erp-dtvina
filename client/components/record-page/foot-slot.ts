import { createContext, useContext } from 'react';

/**
 * Where a document frame wants the record page's foot (assignments, files, comments) drawn. From 64rem the frame bounds its
 * own height and scrolls its left area, so the foot, which used to close the page under the frame, goes at the end of that
 * area (`RecordPage` portals it in). `null` outside a record page.
 */
export const RecordFootSlotContext = createContext<
  ((node: HTMLElement | null) => void) | null
>(null);

export function useRecordFootSlot():
  ((node: HTMLElement | null) => void) | null {
  return useContext(RecordFootSlotContext);
}
