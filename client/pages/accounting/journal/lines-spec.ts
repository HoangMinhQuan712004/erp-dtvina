import { BookOpenText } from 'lucide-react';

import { COMPANY_CURRENCY } from '../../../hooks/use-currencies.js';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import type { LinesSpec, Values } from '../../catalogs/lines-editor.js';

/**
 * The line table of a journal entry (docs/design/accounting-ui.md 7.1): the account, who it is about, the two amounts, then
 * the rest of the line in its details. Which cells show or are required is data (`JOURNAL_LINE_RULES`); this file holds the
 * layout and what a change in one cell does to the rest of its line.
 */

const money = () => 'money' as const;

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** An amount typed as the form holds it; anything else is nothing. */
export function amountOf(value: string | undefined): number {
  const number = Number(value ?? '');
  return Number.isFinite(number) ? number : 0;
}

/** Sums rounded to six places, so 0.1 + 0.2 is 0.3 (the server compares the same way). */
const round = (value: number): number => Math.round(value * 1e6) / 1e6;

/**
 * B17: what one unit of a line's amount is worth in the company's currency. A line on an account in another currency carries that
 * currency and the rate of the day; the amount the entry balances in is the amount in the account's currency times the rate
 * (`set_amounts_in_company_currency`). A line in the company's currency is worth itself.
 */
export function weightOf(row: LineDraft): number {
  const code = row.values.accountCurrency;
  if (!code || code === COMPANY_CURRENCY) return 1;
  return amountOf(row.values.exchangeRate);
}

export interface JournalTotals {
  readonly debit: number;
  readonly credit: number;
  readonly difference: number;
}

export function totalsOf(
  rows: readonly LineDraft[],
  /**
   * Reading a saved entry: a line the server made in the company's currency only (the exchange gain or loss journal: its
   * amounts in the account's currency are 0) counts by its `debit` and `credit`.
   */
  saved = false,
): JournalTotals {
  const sideOf = (
    row: LineDraft,
    inAccount: 'debitInAccountCurrency' | 'creditInAccountCurrency',
    base: 'debit' | 'credit',
  ): number => {
    const own = amountOf(row.values[inAccount]) * weightOf(row);
    return saved && own === 0 ? amountOf(row.values[base]) : own;
  };
  const debit = round(
    rows.reduce(
      (sum, row) => sum + sideOf(row, 'debitInAccountCurrency', 'debit'),
      0,
    ),
  );
  const credit = round(
    rows.reduce(
      (sum, row) => sum + sideOf(row, 'creditInAccountCurrency', 'credit'),
      0,
    ),
  );
  return { debit, credit, difference: round(debit - credit) };
}

/** A new line starts with the amount that balances the others, on the side that is short. */
export function startOf(rows: readonly LineDraft[]): Values {
  const { difference } = totalsOf(rows);
  if (difference > 0) return { creditInAccountCurrency: String(difference) };
  if (difference < 0) return { debitInAccountCurrency: String(-difference) };
  return {};
}

/**
 * A saved line holds both amounts, the unused side as 0; on the form that side is empty, as it is on a new line, so a
 * debit line shows no "0" under Có. Applied to the stored draft and to the one edited, so a line is never "changed" by it.
 */
export function withoutZeroSides(draft: CatalogDraft): CatalogDraft {
  const blank = (value: string | undefined) =>
    value !== undefined && amountOf(value) === 0 ? '' : value;
  return {
    ...draft,
    lines: {
      ...draft.lines,
      accounts: (draft.lines.accounts ?? []).map((row) => ({
        ...row,
        values: {
          ...row.values,
          debitInAccountCurrency:
            blank(row.values.debitInAccountCurrency) ?? '',
          creditInAccountCurrency:
            blank(row.values.creditInAccountCurrency) ?? '',
        },
      })),
    },
  };
}

const PARTY_OF: Readonly<Record<string, string>> = {
  receivable: 'customer',
  payable: 'supplier',
};

const BASE_LINES_SPEC: LinesSpec = {
  tableFrom: 560,
  collapse: true,
  dashWhenHidden: true,
  rowSlot: 'journal-line',
  emptyIcon: BookOpenText,
  enterField: 'creditInAccountCurrency',
  newLine: (rows) => startOf(rows),
  cells: [
    {
      fields: ['account'],
      width: 'minmax(0,1.3fr)',
      need: 15,
      main: true,
    },
    { fields: ['partyType'], width: '8.5rem', need: 8.5, drop: 3 },
    { fields: ['party'], width: 'minmax(0,1fr)', need: 12, drop: 2 },
    {
      fields: ['debitInAccountCurrency'],
      width: '9.5rem',
      need: 9.5,
      heading: 'accountingDocument.lines.debit',
      unit: money,
      noSuffix: true,
      main: true,
    },
    {
      fields: ['creditInAccountCurrency'],
      width: '9.5rem',
      need: 9.5,
      heading: 'accountingDocument.lines.credit',
      unit: money,
      noSuffix: true,
      main: true,
    },
    { fields: ['costCenter'], drop: 1 },
    { fields: ['bankAccount'] },
    { fields: ['referenceType'] },
    { fields: ['referenceName'] },
    { fields: ['referenceDueDate'] },
    { fields: ['isAdvance'] },
    { fields: ['userRemark'] },
  ],
  // A line is a debit or a credit, never both: typing one side empties the other (journal_entry.py).
  afterChange: (field, values) => {
    if (
      field === 'debitInAccountCurrency' &&
      amountOf(values.debitInAccountCurrency) !== 0
    )
      return { ...values, creditInAccountCurrency: '' };
    if (
      field === 'creditInAccountCurrency' &&
      amountOf(values.creditInAccountCurrency) !== 0
    )
      return { ...values, debitInAccountCurrency: '' };
    return values;
  },
  fetchOnPick: {
    account: {
      catalog: 'account',
      // What the account is for decides who the line is about (a receivable names a customer) and whether the line needs
      // a cost centre (a profit-and-loss account does); `accountType` is saved, `reportType` only steers the form.
      apply: (record, values) => {
        const accountType = text(record.accountType);
        const next: Record<string, string> = {
          ...values,
          accountType,
          reportType: text(record.reportType),
          // B17: the account's own currency (`account_currency`); a line in the company's currency has rate 1.
          accountCurrency: text(record.accountCurrency) || COMPANY_CURRENCY,
          exchangeRate:
            (text(record.accountCurrency) || COMPANY_CURRENCY) ===
            COMPANY_CURRENCY
              ? '1'
              : '',
        };
        const party = PARTY_OF[accountType];
        if (party) {
          if (next.partyType !== party) next.party = '';
          next.partyType = party;
        } else {
          next.partyType = '';
          next.party = '';
        }
        return next;
      },
    },
  },
};

/**
 * The same table read in a record's view: the columns that have a width, and a foot line with the sum of each side
 * (the form's own strip under the table says the difference).
 */
export const JOURNAL_LINES_SPEC: LinesSpec = {
  ...BASE_LINES_SPEC,
  view: {
    from: BASE_LINES_SPEC.tableFrom,
    cells: BASE_LINES_SPEC.cells.filter((cell) => cell.width),
    totalLabel: 'accountingDocument.ledger.total',
    totals: (rows) => ({
      debitInAccountCurrency: round(
        rows.reduce(
          (sum, row) => sum + amountOf(row.values.debitInAccountCurrency),
          0,
        ),
      ),
      creditInAccountCurrency: round(
        rows.reduce(
          (sum, row) => sum + amountOf(row.values.creditInAccountCurrency),
          0,
        ),
      ),
    }),
  },
};
