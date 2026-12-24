import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';

/** The overdue payments of a dunning (dunning.json `overdue_payments`). */
export const DUNNING_KEY = 'dunning';
export const DUNNING_LINES = 'overduePayments';
export const DUNNING_PATH = '/dunnings';

const num = (value: string | undefined): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Whole days from `due` to `posting` ("YYYY-MM-DD"), none below zero is not clamped: `calculate_overdue_days` does not. */
export function overdueDays(posting: string, due: string): number {
  const a = /^(\d{4})-(\d{2})-(\d{2})/u.exec(posting);
  const b = /^(\d{4})-(\d{2})-(\d{2})/u.exec(due);
  if (!a || !b) return 0;
  const day = (m: RegExpExecArray): number =>
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000;
  return Math.round(day(a) - day(b));
}

/** `calculate_interest`: the interest of a row is its debt × the yearly rate ÷ 365 × the days overdue, rounded to the currency. */
export function interestOf(
  outstanding: number,
  days: number,
  ratePercent: number,
): number {
  return Math.round(((ratePercent / 100 / 365) * days * outstanding) || 0);
}

/**
 * What a change of the date, the rate, the fee or the rows does to the rest (`calculate_overdue_days`, `calculate_interest`,
 * `calculate_totals` of dunning.js): the days and the interest of each row, then the four totals. The server works them out
 * again when it saves; this is what the person sees while typing.
 */
export function recalculateDunning(draft: CatalogDraft): CatalogDraft {
  const rate = num(draft.values.rateOfInterest);
  const fee = num(draft.values.dunningFee);
  const posting = draft.values.postingDate ?? '';
  const rows: LineDraft[] = (draft.lines[DUNNING_LINES] ?? []).map((row) => {
    const days = row.values.dueDate
      ? overdueDays(posting, row.values.dueDate)
      : num(row.values.overdueDays);
    const interest = interestOf(num(row.values.outstanding), days, rate);
    return {
      ...row,
      values: {
        ...row.values,
        overdueDays: String(days),
        interest: String(interest),
      },
    };
  });
  const totalInterest = rows.reduce((sum, row) => sum + num(row.values.interest), 0);
  const totalOutstanding = rows.reduce(
    (sum, row) => sum + num(row.values.outstanding),
    0,
  );
  const amount = totalInterest + fee;
  return {
    ...draft,
    values: {
      ...draft.values,
      totalInterest: String(totalInterest),
      totalOutstanding: String(totalOutstanding),
      dunningAmount: String(amount),
      baseDunningAmount: String(amount),
      grandTotal: String(totalOutstanding + amount),
    },
    lines: { ...draft.lines, [DUNNING_LINES]: rows },
  };
}

/** The letter text of a type for a language (`get_dunning_letter_text`): the row of that language, else the default one. */
export function letterTextOf(
  rows: readonly LineDraft[],
  language: string,
): { readonly bodyText: string; readonly closingText: string } | undefined {
  const row =
    rows.find((item) => language && item.values.language === language) ??
    rows.find((item) => item.values.isDefaultLanguage === 'true');
  return row
    ? {
        bodyText: row.values.bodyText ?? '',
        closingText: row.values.closingText ?? '',
      }
    : undefined;
}

/** A status chip tone of the dunning. */
export const DUNNING_TONES: Readonly<
  Record<string, 'neutral' | 'info' | 'success' | 'warning' | 'danger'>
> = {
  draft: 'neutral',
  unresolved: 'warning',
  resolved: 'success',
  cancelled: 'danger',
};

/** The header cells the server takes (the rest of the form is what it works out itself). */
export const DUNNING_WRITTEN = [
  'customer',
  'postingDate',
  'dunningType',
  'dunningFee',
  'rateOfInterest',
  'language',
  'bodyText',
  'closingText',
  'incomeAccount',
  'costCenter',
  // B17: the notice's currency and the rate of its day.
  'currency',
  'conversionRate',
] as const;
