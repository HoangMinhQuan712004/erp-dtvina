import { createContext } from 'react';

/**
 * Where a page wants the phone's sort button of the tables under it: beside its own filters, not on a row of its own
 * (bug #151). `null` while that place is not mounted yet.
 */
export const SortSlotContext = createContext<HTMLElement | null>(null);
