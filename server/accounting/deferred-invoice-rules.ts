import type { DatabaseConnection } from '@nocobase/db';

import { addMonths } from './date-math.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import type { ResolvedItemDefaults } from './items.js';
import { dateText, flag, text } from './records.js';

/**
 * The rules of a deferred row of a sales or a purchase invoice (docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md 3.1), ported
 * from ERPNext `accounts/services/deferred_accounting.py` (`validate_income_expense_account`, `validate_start_and_end_date`,
 * `clear_stale_deferred_fields`), `accounts/deferred_revenue.py` (`validate_service_stop_date`) and `stock/get_item_details.py`
 * (`calculate_service_end_date`, `get_default_deferred_account`: what a row takes from its item). They run when the invoice is saved and
 * again when it is approved, from `checkInvoice`, on the rows as they will be stored.
 */

type Row = Record<string, unknown>;

export interface DeferredSide {
  readonly kind: 'sales' | 'purchase';
  /** `enableDeferredRevenue` / `enableDeferredExpense`. */
  readonly flagField: 'enableDeferredRevenue' | 'enableDeferredExpense';
  /** `deferredRevenueAccount` / `deferredExpenseAccount`. */
  readonly accountField: 'deferredRevenueAccount' | 'deferredExpenseAccount';
  /** The item's columns that switch it on and count its months. */
  readonly itemFlag: 'enableDeferredRevenue' | 'enableDeferredExpense';
  readonly itemMonths: 'noOfMonths' | 'noOfMonthsExp';
}

export const deferredSideOf = (kind: 'sales' | 'purchase'): DeferredSide =>
  kind === 'sales'
    ? {
        kind,
        flagField: 'enableDeferredRevenue',
        accountField: 'deferredRevenueAccount',
        itemFlag: 'enableDeferredRevenue',
        itemMonths: 'noOfMonths',
      }
    : {
        kind,
        flagField: 'enableDeferredExpense',
        accountField: 'deferredExpenseAccount',
        itemFlag: 'enableDeferredExpense',
        itemMonths: 'noOfMonthsExp',
      };

/** What the rows stored before this save say: whether each was deferred, and its stop date (by id, else by position). */
export interface StoredDeferredRows {
  readonly byId: ReadonlyMap<
    string,
    { deferred: boolean; stop: string | null }
  >;
  readonly byIndex: readonly { deferred: boolean; stop: string | null }[];
}

export async function readStoredDeferredRows(
  tx: DatabaseConnection,
  side: DeferredSide,
  invoiceId: string | null,
): Promise<StoredDeferredRows> {
  if (!invoiceId) return { byId: new Map(), byIndex: [] };
  const rows = await tx.query
    .selectFrom(
      side.kind === 'sales' ? 'salesInvoiceItems' : 'purchaseInvoiceItems',
    )
    .select(['id', side.flagField, 'serviceStopDate'])
    .where('documentId', '=', invoiceId)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  const list = rows.map((row) => ({
    deferred: flag(row[side.flagField]),
    stop: dateText(row.serviceStopDate),
  }));
  return {
    byId: new Map(rows.map((row, index) => [String(row.id), list[index]])),
    byIndex: list,
  };
}

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  index: number,
  field: string,
): never => {
  throw new AccountingError(reason, message, `lines.items.${index}.${field}`);
};

/**
 * The deferred part of one row, in place. `item` is the row's item (if any), `defaults` what the item, its group and the company say
 * about the holding accounts; `company` holds the company's own default account; `postingDate` is the invoice's.
 */
export async function applyDeferredRow(input: {
  readonly tx: DatabaseConnection;
  readonly side: DeferredSide;
  readonly row: Row;
  readonly index: number;
  readonly item: Row | undefined;
  readonly defaults: ResolvedItemDefaults;
  readonly companyDefault: string | null;
  readonly postingDate: string;
  readonly stored: StoredDeferredRows;
  /** The invoice is past draft: a stop date that is set can no longer change. */
  readonly stopLocked: boolean;
  readonly accountOk: (id: string) => Promise<boolean>;
}): Promise<void> {
  const { side, row, index, item } = input;
  // `get_item_details`: a row that does not say takes the item's switch, its months and its account (`calculate_service_end_date`).
  if (row[side.flagField] === undefined || row[side.flagField] === null)
    row[side.flagField] = item ? flag(item[side.itemFlag]) : false;
  const was =
    (row.id ? input.stored.byId.get(row.id as string) : undefined) ??
    input.stored.byIndex[index];
  if (!flag(row[side.flagField])) {
    row[side.flagField] = false;
    // `clear_stale_deferred_fields`: a row that was deferred and no longer is forgets its dates and account.
    if (was?.deferred) {
      row.serviceStartDate = null;
      row.serviceEndDate = null;
      row.serviceStopDate = null;
      row[side.accountField] = null;
    }
    return;
  }
  const months = item ? Number(item[side.itemMonths] ?? 0) : 0;
  if (!dateText(row.serviceStartDate) && months > 0) {
    row.serviceStartDate = input.postingDate;
    if (!dateText(row.serviceEndDate))
      row.serviceEndDate = addMonths(input.postingDate, months);
  } else if (
    !dateText(row.serviceEndDate) &&
    months > 0 &&
    dateText(row.serviceStartDate)
  )
    row.serviceEndDate = addMonths(dateText(row.serviceStartDate)!, months);
  // `validate_income_expense_account`: the row's account, else the item's, its group's and the company's.
  let account = text(row[side.accountField]);
  if (!account)
    account = input.defaults[side.accountField]?.value ?? input.companyDefault;
  if (!account)
    refuse(
      'ACCOUNTING_DEFERRED_ACCOUNT_REQUIRED',
      `Row ${index + 1}: update the deferred revenue/expense account in the item row or the default account of the company.`,
      index,
      side.accountField,
    );
  if (!(await input.accountOk(account!)))
    refuse(
      'ACCOUNTING_DEFERRED_ACCOUNT_INVALID',
      `Row ${index + 1}: the deferred account must be a ledger account in use.`,
      index,
      side.accountField,
    );
  row[side.accountField] = account;
  // `validate_start_and_end_date`.
  const start = dateText(row.serviceStartDate);
  const end = dateText(row.serviceEndDate);
  if (!start || !end)
    refuse(
      'ACCOUNTING_DEFERRED_DATES_REQUIRED',
      `Row ${index + 1}: the service start and end dates are required for deferred accounting.`,
      index,
      start ? 'serviceEndDate' : 'serviceStartDate',
    );
  if (start! > end!)
    refuse(
      'ACCOUNTING_DEFERRED_START_AFTER_END',
      `Row ${index + 1}: the service start date cannot be after the service end date.`,
      index,
      'serviceStartDate',
    );
  if (input.postingDate > end!)
    refuse(
      'ACCOUNTING_DEFERRED_END_BEFORE_POSTING',
      `Row ${index + 1}: the service end date cannot be before the invoice posting date.`,
      index,
      'serviceEndDate',
    );
  // `validate_service_stop_date`.
  const stop = dateText(row.serviceStopDate);
  row.serviceStopDate = stop;
  if (stop) {
    if (stop < start!)
      refuse(
        'ACCOUNTING_DEFERRED_STOP_BEFORE_START',
        `Row ${index + 1}: the service stop date cannot be before the service start date.`,
        index,
        'serviceStopDate',
      );
    if (stop > end!)
      refuse(
        'ACCOUNTING_DEFERRED_STOP_AFTER_END',
        `Row ${index + 1}: the service stop date cannot be after the service end date.`,
        index,
        'serviceStopDate',
      );
    if (input.stopLocked && was?.stop && was.stop !== stop)
      refuse(
        'ACCOUNTING_DEFERRED_STOP_CHANGED',
        `Row ${index + 1}: the service stop date cannot be changed once it is set.`,
        index,
        'serviceStopDate',
      );
  }
}

/**
 * The invoice's rows that book to a holding account. `rowIsDeferred(row)` is the test the posting path uses: a deferred row of an
 * invoice that is not a return (`not item.enable_deferred_revenue or doc.is_return`, sales_invoice/services/gl_composer.py:122).
 */
export const rowBooksDeferred = (
  side: DeferredSide,
  row: Row,
  isReturn: boolean,
): boolean => flag(row[side.flagField]) && !isReturn;

/**
 * `validate_docs_for_deferred_accounting` (repost_accounting_ledger.py): an invoice with a deferred row is not posted again. The
 * deferral runs write their entries under the invoice's own voucher, and a repost would delete or reverse them with the rest.
 */
export async function assertNotDeferredInvoice(
  tx: DatabaseConnection,
  type: string,
  id: string,
): Promise<void> {
  const side =
    type === 'salesInvoice'
      ? deferredSideOf('sales')
      : type === 'purchaseInvoice'
        ? deferredSideOf('purchase')
        : null;
  if (!side) return;
  const found = await tx.query
    .selectFrom(
      side.kind === 'sales' ? 'salesInvoiceItems' : 'purchaseInvoiceItems',
    )
    .select(['id'])
    .where('documentId', '=', id)
    .where(side.flagField, '=', true)
    .executeTakeFirst<Row>();
  if (found)
    throw new AccountingError(
      'ACCOUNTING_DEFERRED_REPOST_BLOCKED',
      'An invoice with deferred revenue or expense cannot be posted again.',
    );
}
