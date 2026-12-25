/**
 * The short purchase invoice of a project of short forms (`fullEntry` off; storage/ui-workflow/qt-bo-o/mau-hoa-don-mua-2): the
 * rules of its tax row and of the lines' tax column. Pure, so a test can hold them; `invoice-short.tsx` draws the form.
 */
import { amountOf, plain } from '../../accounting/invoices/calc.js';
import { addedByItemTax } from '#components/document-form/item-tax-rows';

import { isBlankLine, type LineDraft } from '../../catalogs/form-model.js';

/** The short form is the plain invoice: a buying list, a return and a debit note keep the full one. */
export function usesShortInvoice(
  values: Readonly<Record<string, string | undefined>>,
): boolean {
  return (
    values.purchaseKind !== 'buyingList' &&
    !values.returnAgainst &&
    values.isReturn !== 'true' &&
    values.isDebitNote !== 'true'
  );
}

/** The tax rows that say something (a blank row the engine keeps is not one). */
export const taxRowsOf = (rows: readonly LineDraft[]): readonly LineDraft[] =>
  rows.filter((row) => !isBlankLine(row));

/** What a tax row adds to the bill: a discount taken off the total lowers the tax after `taxAmount` was worked out. */
export const shownTax = (values: LineDraft['values']): number =>
  amountOf(values.taxAmountAfterDiscountAmount || values.taxAmount);

/**
 * The one tax row the totals block edits: a tax by rate that adds to the bill, or one whose amount was typed over the rate.
 * Anything else (several rows, a deduction, an amount with no rate) is read, one row each, and nothing of it is changed.
 */
export function editableTax(rows: readonly LineDraft[]): LineDraft | undefined {
  // A row a line's own tax brought is not the invoice's to type over; with no amount it says nothing beside another.
  const [row, ...more] = taxRowsOf(rows).filter(
    (one) => !addedByItemTax(one) || amountOf(one.values.taxAmount),
  );
  if (
    !row ||
    more.length ||
    addedByItemTax(row) ||
    row.values.addDeductTax === 'deduct'
  )
    return undefined;
  if (row.values.chargeType === 'onNetTotal') return row;
  if (row.values.chargeType === 'actual' && amountOf(row.values.rate) !== 0)
    return row;
  return undefined;
}

export const isTyped = (row: LineDraft | undefined): boolean =>
  row?.values.chargeType === 'actual';

/** What the rate makes of the lines: the figure beside a typed one ("Máy tính …") and what "Lấy lại" goes back to. */
export function machineTax(
  items: readonly LineDraft[],
  row: LineDraft,
  precision: number,
): number {
  const account = row.values.accountHead ?? '';
  const head = amountOf(row.values.rate);
  const sum = items.reduce((total, item) => {
    let rates: Record<string, unknown>;
    try {
      rates = JSON.parse(item.values.itemTaxRate || '{}') as Record<
        string,
        unknown
      >;
    } catch {
      rates = {};
    }
    // A row whose account nobody may read (books off) is the one account the line's own tax names.
    const named = account ? [] : Object.values(rates);
    const own =
      account in rates
        ? rates[account]
        : named.length === 1
          ? named[0]
          : head;
    // "Không chịu thuế" of an item's template is text: it pays nothing of this row.
    const rate = Number(own);
    return Number.isFinite(rate)
      ? total + (amountOf(item.values.netAmount) * rate) / 100
      : total;
  }, 0);
  const scale = 10 ** precision;
  return Math.round(sum * scale) / scale;
}

/** The row after the tax was typed over: empty, or the machine's own figure, goes back to the rate. */
export function typedTax(
  row: LineDraft,
  typed: string,
  machine: number,
): LineDraft {
  const auto = !typed.trim() || amountOf(typed) === machine;
  return {
    ...row,
    values: {
      ...row.values,
      chargeType: auto ? 'onNetTotal' : 'actual',
      taxAmount: auto ? '' : plain(amountOf(typed)),
    },
  };
}

/** The tax of each line that is written on screen, by its key; nothing while no line has any. */
export function lineTaxes(
  items: readonly LineDraft[],
  wise: readonly LineDraft[],
): ReadonlyMap<string, number> {
  // `itemRow` counts the lines the calculation was given: the blank ones are not among them.
  const given = items.filter((row) => !isBlankLine(row));
  const found = new Map<string, number>();
  for (const detail of wise) {
    const row = given[Number(detail.values.itemRow) - 1];
    if (row)
      found.set(
        row.key,
        (found.get(row.key) ?? 0) + amountOf(detail.values.amount),
      );
  }
  return found;
}

/** The goods taxed at each rate, highest first; said only when the invoice has two or more. */
export function rateBases(
  wise: readonly LineDraft[],
): readonly { readonly rate: number; readonly base: number }[] {
  const found = new Map<number, number>();
  for (const detail of wise) {
    const rate = amountOf(detail.values.rate);
    found.set(
      rate,
      (found.get(rate) ?? 0) + amountOf(detail.values.taxableAmount),
    );
  }
  return found.size < 2
    ? []
    : [...found]
        .map(([rate, base]) => ({ rate, base }))
        .sort((a, b) => b.rate - a.rate);
}
