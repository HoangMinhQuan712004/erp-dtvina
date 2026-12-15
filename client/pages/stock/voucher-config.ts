/**
 * The vouchers of the Kho module (docs/design/kho-ui.md, mục 1 và 2; server: server/stock/documents.ts). The two types, where
 * their pages live and the order of their line columns. A change of a field name here follows the server's declaration.
 */
export const ENTRY_KEY = 'stockEntry';
export const COUNT_KEY = 'stockReconciliation';
export const ENTRY_TYPE_KEY = 'stockEntryType';

export const ENTRY_PATH = '/stock/entries';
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
