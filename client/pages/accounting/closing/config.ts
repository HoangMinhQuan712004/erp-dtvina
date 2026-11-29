import { CalendarCheck } from 'lucide-react';

/**
 * The period closing voucher's screens (docs/design/accounting-fields/gd2-so-ky-chieu.md 1.3). The count of cells each screen
 * draws against the table 1.3 is checked by `tests/client/accounting-closing.test.tsx`.
 */
export const CLOSING_KEY = 'periodClosingVoucher';
export const CLOSING_ICON = CalendarCheck;
export const CLOSING_PATH = '/period-closings';
export const CLOSING_ROUTE_NAME = 'accountingPeriodClosings';

/**
 * Where each field of the table 1.3 stands on the screen, in reading order (`period_closing_voucher.json` `field_order`).
 *  - `form`: a cell of the head, typed while the voucher is a draft and read after.
 *  - `badge`: the state of the voucher, in the header and the progress panel (`gleProcessingStatus`).
 *  - `progress`: said inside the progress panel when the job failed (`errorMessage`).
 *  - `hidden`: not drawn at all (`stockValueDifference` waits for stock, `company` is the only company, `amendedFrom` is not made).
 */
export const CLOSING_PLACES = {
  transactionDate: 'form',
  fiscalYear: 'form',
  periodStartDate: 'form',
  periodEndDate: 'form',
  closingAccountHead: 'form',
  remarks: 'form',
  gleProcessingStatus: 'badge',
  errorMessage: 'progress',
  stockValueDifference: 'hidden',
  company: 'hidden',
  amendedFrom: 'hidden',
} as const;

/** The cells of the head, in the order they are drawn. */
export const CLOSING_FORM_FIELDS: readonly string[] = Object.entries(
  CLOSING_PLACES,
)
  .filter(([, place]) => place === 'form')
  .map(([name]) => name);

/** The columns of the list: what an accountant scans for (number, state, the period and the year). */
export const CLOSING_COLUMNS = [
  'number',
  'status',
  'gleProcessingStatus',
  'fiscalYear',
  'periodStartDate',
  'periodEndDate',
  'closingAccountHead',
  'transactionDate',
  'ownerId',
  'createdAt',
  'updatedAt',
] as const;
