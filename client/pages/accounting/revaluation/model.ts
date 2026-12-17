/** Đánh giá lại chênh lệch tỷ giá (exchange_rate_revaluation.json, B17): a document that is approved, then makes two journals. */
export const REVALUATION_KEY = 'exchangeRateRevaluation';
export const REVALUATION_LINES = 'accounts';
export const REVALUATION_PATH = '/exchange-rate-revaluations';

/** The cells the server takes: the rest of the head (the three totals) it works out itself on save. */
export const REVALUATION_WRITTEN = [
  'postingDate',
  'roundingLossAllowance',
] as const;

/** The voucher types of the journals the two buttons make (`make_jv_entries`). */
export const REVALUATION_JOURNAL_TYPES = [
  'exchangeRateRevaluation',
  'exchangeGainOrLoss',
] as const;

/** The remark of those journals names the revaluation by its number (`revaluation.ts`, `journal()`). */
export const journalRemarkOf = (number: string): string =>
  `Đánh giá lại tỷ giá ${number}`;

/** A row of "Lấy dòng" (`GET .../exchangeRateRevaluation/entries`) as a line the form holds. */
export interface EntryRow {
  readonly account: string;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly accountCurrency: string;
  readonly bankAccount?: string | null;
  readonly isAdvance?: boolean;
  readonly balanceInAccountCurrency: number;
  readonly currentExchangeRate: number;
  readonly balanceInBaseCurrency: number;
  readonly newExchangeRate: number;
  readonly newBalanceInBaseCurrency: number;
  readonly gainLoss: number;
  readonly zeroBalance: boolean;
  readonly newBalanceInAccountCurrency: number;
}

const text = (value: number | string | boolean | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

export function lineOf(
  row: EntryRow,
  key: string,
): {
  readonly key: string;
  readonly values: Record<string, string>;
} {
  return {
    key,
    values: {
      account: row.account,
      partyType: text(row.partyType),
      party: text(row.party),
      accountCurrency: row.accountCurrency,
      bankAccount: text(row.bankAccount),
      isAdvance: row.isAdvance ? 'true' : '',
      provisionedAmount: '',
      balanceInAccountCurrency: text(row.balanceInAccountCurrency),
      currentExchangeRate: text(row.currentExchangeRate),
      balanceInBaseCurrency: text(row.balanceInBaseCurrency),
      newExchangeRate: text(row.newExchangeRate),
      newBalanceInBaseCurrency: text(row.newBalanceInBaseCurrency),
      gainLoss: text(row.gainLoss),
      zeroBalance: row.zeroBalance ? 'true' : '',
      newBalanceInAccountCurrency: text(row.newBalanceInAccountCurrency),
    },
  };
}

const num = (value: string | undefined): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * `calculate_gain_loss` on the form (exchange_rate_revaluation.js): a rate the person types gives the new balance in the company's currency
 * and the difference from the old one. The server works it out again on save, so this is only what the table shows meanwhile.
 */
export function withNewRate(
  values: Readonly<Record<string, string>>,
  precision = 0,
): Record<string, string> {
  const factor = 10 ** precision;
  const rate = num(values.newExchangeRate);
  const balance =
    values.zeroBalance === 'true' ? 0 : num(values.balanceInAccountCurrency);
  // The part with a provision stays at its book value (TT99 1.5.1).
  const whole = Math.abs(balance);
  const share = whole
    ? (whole - Math.min(Math.max(num(values.provisionedAmount), 0), whole)) /
      whole
    : 1;
  const book = num(values.balanceInBaseCurrency);
  const gain = Math.round((balance * rate - book) * share * factor) / factor;
  const newBase = balance ? Math.round((book + gain) * factor) / factor : 0;
  return {
    ...values,
    newBalanceInBaseCurrency: String(newBase),
    gainLoss: String(gain),
  };
}

/** The three totals of the head, as `gain_loss_unbooked` / `gain_loss_booked` / `total_gain_loss` of the form. */
export function totalsOf(
  rows: readonly { readonly values: Readonly<Record<string, string>> }[],
): {
  readonly unbooked: number;
  readonly booked: number;
  readonly total: number;
} {
  let unbooked = 0;
  let booked = 0;
  for (const row of rows) {
    const gain = num(row.values.gainLoss);
    if (row.values.zeroBalance === 'true') booked += gain;
    else unbooked += gain;
  }
  return { unbooked, booked, total: unbooked + booked };
}
