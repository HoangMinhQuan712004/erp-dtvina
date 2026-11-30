import { companyDate } from '#lib/company-day';
import { dayKey } from '../reports/model.js';
import { monthPeriod } from '../reports/tax-model.js';

/**
 * What the Day Book (R9) and the ledger checks (R10) share: the shapes `POST /api/accounting/reports/dayBook`,
 * `voucherBalance` and `invalidEntries` answer with, and the filters on the URL (the same names as the server's body).
 */

export interface DayBookLine {
  readonly id: string;
  readonly account: string;
  readonly accountNumber: string | null;
  readonly accountName: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly remarks: string | null;
  readonly debit: number;
  readonly credit: number;
  readonly against: string | null;
  readonly costCenter: string | null;
  readonly reversal: boolean;
}

export interface DayBookVoucher {
  readonly postingDate: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly debit: number;
  readonly credit: number;
  readonly mainAccount: string | null;
  readonly lines: readonly DayBookLine[];
}

export interface DayBookPage {
  readonly from: string;
  readonly to: string;
  readonly vouchers: readonly DayBookVoucher[];
  readonly nextCursor: string | null;
  readonly page: number;
  readonly total: {
    readonly debit: number;
    readonly credit: number;
    readonly lines: number;
    /** The vouchers of the whole filter. */
    readonly vouchers: number;
  };
  readonly immutable: boolean;
}

export interface VoucherImbalance {
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly debit: number;
  readonly credit: number;
  readonly difference: number;
}

export interface InvalidEntry {
  readonly ledger: 'general' | 'payment';
  readonly postingDate: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly account: string;
  readonly debit: number;
  readonly credit: number;
  readonly reason: 'cancelled' | 'missing';
}

/** The voucher types the ledger holds that have a name in the words; any other is "Chứng từ khác". */
export const VOUCHER_TYPE_NAMES: readonly string[] = [
  'salesInvoice',
  'purchaseInvoice',
  'journalEntry',
  'paymentEntry',
  'periodClosingVoucher',
  'exchangeRateRevaluation',
  'exchangeGainOrLoss',
];

export interface DayFilters {
  readonly from: string;
  readonly to: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly accounts: readonly string[];
  readonly partyType: string;
  readonly party: string;
  readonly costCenters: readonly string[];
  /** `undefined` leaves it to the server (shown when the ledger is immutable). */
  readonly withReversal: boolean | undefined;
  /** day_book.js `detailed`: off shows one line for each voucher (its main leg), on shows every leg. Only the screen reads it. */
  readonly detailed: boolean;
  /** day_book.js `show_remarks`: the Remarks column. Only the screen reads it. */
  readonly showRemarks: boolean;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const list = (value: string | null): readonly string[] =>
  value ? value.split(',').filter(Boolean) : [];

export function readDayFilters(
  params: URLSearchParams,
  now: Date = companyDate(),
): DayFilters {
  const month = monthPeriod(now, 0);
  const from = params.get('from');
  const to = params.get('to');
  const reversal = params.get('withReversal');
  return {
    from: from && DAY.test(from) ? from : month.from,
    to: to && DAY.test(to) ? to : month.to,
    voucherType: params.get('voucherType') ?? '',
    voucherNo: params.get('voucherNo') ?? '',
    accounts: list(params.get('accounts')),
    partyType: params.get('partyType') ?? '',
    party: params.get('party') ?? '',
    costCenters: list(params.get('costCenters')),
    withReversal: reversal === '1' ? true : reversal === '0' ? false : undefined,
    detailed: params.get('detailed') === '1',
    showRemarks: params.get('showRemarks') === '1',
  };
}

/** The server's body for a Day Book read. */
export function dayBody(filters: DayFilters): Record<string, unknown> {
  return {
    from: filters.from,
    to: filters.to,
    ...(filters.voucherType ? { voucherType: filters.voucherType } : {}),
    ...(filters.voucherNo ? { voucherNo: filters.voucherNo } : {}),
    ...(filters.accounts.length ? { accounts: filters.accounts } : {}),
    ...(filters.partyType ? { partyType: filters.partyType } : {}),
    ...(filters.party ? { party: filters.party } : {}),
    ...(filters.costCenters.length ? { costCenters: filters.costCenters } : {}),
    ...(filters.withReversal !== undefined ? { withReversal: filters.withReversal } : {}),
  };
}

/** The first and last day of this month, the default of both reports. */
export function thisMonth(now: Date = companyDate()): { from: string; to: string } {
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: dayKey(first), to: dayKey(last) };
}
