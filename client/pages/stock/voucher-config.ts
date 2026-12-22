/**
 * The vouchers of the Kho module (docs/design/kho-ui.md, mục 1 và 2; server: server/stock/documents.ts). The two types, where
 * their pages live and the order of their line columns. A change of a field name here follows the server's declaration.
 */
export const ENTRY_KEY = 'stockEntry';
export const COUNT_KEY = 'stockReconciliation';
export const ENTRY_TYPE_KEY = 'stockEntryType';

export const ENTRY_PATH = '/stock/entries';

/** The list of stock papers narrowed the way its own filter button writes the address; the list reads no other parameter. */
export const entriesWhere = (filter: readonly object[]): string =>
  `${ENTRY_PATH}?${new URLSearchParams({ filter: JSON.stringify(filter) }).toString()}`;

export const DRAFT_ENTRIES_PATH = entriesWhere([
  { field: 'status', op: 'in', value: ['draft'] },
]);
export const COUNT_PATH = '/stock/counts';

/** The three purposes of a stock entry (the type of entry decides, never the person). */
export type EntryPurpose =
  'materialReceipt' | 'materialIssue' | 'materialTransfer';

export const TRANSIT_STATUSES = [
  'inTransit',
  'partlyReceived',
  'received',
] as const;
export type TransitStatus = (typeof TRANSIT_STATUSES)[number];

/** Past this many lines the "Lấy hàng từ kho" of a count is cut (server `FETCH_LIMIT`). */
export const FETCH_LIMIT = 2000;
