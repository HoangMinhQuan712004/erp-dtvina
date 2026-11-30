import type { InvoiceKindKey } from './kinds.js';

/**
 * The deferred part of an invoice row on the screen (docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md 3.1; ERPNext
 * `get_item_details.calculate_service_end_date` and `get_default_deferred_account`). The server applies the same defaults when the
 * invoice is saved (`server/accounting/deferred-invoice-rules.ts`); the screen applies them as soon as the item is picked or the
 * switch is turned on, so the person sees the dates and the account before saving. Pure, so the tests hold it.
 */

export interface DeferredSide {
  /** `enableDeferredRevenue` / `enableDeferredExpense`: the row's switch, and the item's switch of the same name. */
  readonly flag: 'enableDeferredRevenue' | 'enableDeferredExpense';
  /** `deferredRevenueAccount` / `deferredExpenseAccount`: the row's holding account, and the item's default of the same name. */
  readonly account: 'deferredRevenueAccount' | 'deferredExpenseAccount';
  /** The item's months: `noOfMonths` (revenue) or `noOfMonthsExp` (expense). */
  readonly months: 'noOfMonths' | 'noOfMonthsExp';
  /** The company's default holding account. */
  readonly companyAccount:
    | 'defaultDeferredRevenueAccount'
    | 'defaultDeferredExpenseAccount';
}

export const deferredSideOf = (kind: InvoiceKindKey): DeferredSide =>
  kind === 'sales'
    ? {
        flag: 'enableDeferredRevenue',
        account: 'deferredRevenueAccount',
        months: 'noOfMonths',
        companyAccount: 'defaultDeferredRevenueAccount',
      }
    : {
        flag: 'enableDeferredExpense',
        account: 'deferredExpenseAccount',
        months: 'noOfMonthsExp',
        companyAccount: 'defaultDeferredExpenseAccount',
      };

const DAY = /^(\d{4})-(\d{2})-(\d{2})/u;

/** `add_months`: the day of the month is cut down to the length of the month reached (31 January plus one month is 28 February). */
export function addMonthsText(date: string, months: number): string {
  const match = DAY.exec(date);
  if (!match || !Number.isFinite(months)) return '';
  const total = Number(match[1]) * 12 + (Number(match[2]) - 1) + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(Number(match[3]), last);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  return `${pad(year, 4)}-${pad(month + 1)}-${pad(day)}`;
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/** The months an item defers over, as the item record gives them (`undefined` when it does not defer or has none). */
export function itemMonths(
  side: DeferredSide,
  item: Readonly<Record<string, unknown>> | undefined,
): number {
  const months = Number(item?.[side.months] ?? 0);
  return Number.isFinite(months) && months > 0 ? months : 0;
}

export const itemDefers = (
  side: DeferredSide,
  item: Readonly<Record<string, unknown>> | undefined,
): boolean => item?.[side.flag] === true || item?.[side.flag] === 'true';

/**
 * What an item brings to a deferred row (`calculate_service_end_date`): the switch, the holding account (the row's own, else the
 * item's, its group's, the company's), the start (the row's, else the posting date) and the end (start plus the item's months;
 * a row that already has an end keeps it). Values are the row's text values; the result is what to merge over them.
 */
export function deferredFromItem(input: {
  readonly side: DeferredSide;
  readonly row: Readonly<Record<string, string>>;
  readonly item: Readonly<Record<string, unknown>> | undefined;
  readonly itemAccount: string;
  readonly groupAccount: string;
  readonly companyAccount: string;
  readonly postingDate: string;
  /** The switch was turned on by hand: fill even when the item itself does not defer. */
  readonly force?: boolean;
}): Record<string, string> {
  const { side, row, item } = input;
  if (!input.force && !itemDefers(side, item)) return {};
  const months = itemMonths(side, item);
  const start = text(row.serviceStartDate) || input.postingDate;
  const end =
    text(row.serviceEndDate) || (months && start ? addMonthsText(start, months) : '');
  return {
    [side.flag]: 'true',
    [side.account]:
      text(row[side.account]) ||
      input.itemAccount ||
      input.groupAccount ||
      input.companyAccount,
    serviceStartDate: start,
    serviceEndDate: end,
  };
}

/** The end of a row whose start was typed (`service_start_date` handler of transaction.js): start plus the item's months. */
export function endFromStart(
  side: DeferredSide,
  item: Readonly<Record<string, unknown>> | undefined,
  start: string,
): string | undefined {
  const months = itemMonths(side, item);
  return months && start ? addMonthsText(start, months) : undefined;
}
