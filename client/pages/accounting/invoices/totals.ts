import type { LineDraft } from '../../catalogs/form-model.js';
import { amountOf } from './calc.js';
import type { InvoiceKind } from './kinds.js';

/**
 * The lines of the totals card (`DocTotals`), worked out from the draft's figures: the one place a total appears
 * (docs/design/accounting-ui.md, "Khối tổng"). The total itself is the card's top tier, so there is no "Tổng" row here; a line
 * that equals what the line above says (the net total, a discount of nothing) is left out. Pure, so a test can hold that the
 * card follows an edited row.
 */
export interface TotalsLine {
  readonly key: string;
  /** A key under `accountingInvoice.totals`, or the tax row's own words. */
  readonly label: string;
  readonly text?: boolean;
  readonly value: number;
  readonly tone?: 'danger' | 'warning' | 'ok';
  /**
   * Drawn without its sign: the label already says which way it goes ("Đã thanh toán 2.000.000", not "-2.000.000"). `value`
   * keeps the sign, since the card adds up with it.
   */
  readonly unsigned?: boolean;
}

/** What a line of the card shows: its figure, unsigned when the label carries the direction. */
export const shownValue = (line: TotalsLine): number =>
  line.unsigned ? Math.abs(line.value) : line.value;

export interface InvoiceTotalsView {
  /** What the card's head calls the figure: a key under `accountingInvoice.totals`. */
  readonly head: 'payable' | 'grandTotal' | 'returned';
  readonly total: number;
  readonly lines: readonly TotalsLine[];
  /** Set once the invoice is approved or something already took off the debt: what is still owed. */
  readonly outstanding?: number;
  /** Paid share (0 to 1), once approved. */
  readonly progress?: number;
}

const flag = (value: string | undefined): boolean => value === 'true';

export function invoiceTotals(
  kind: InvoiceKind,
  values: Readonly<Record<string, string>>,
  taxes: readonly LineDraft[],
  options: {
    readonly approved: boolean;
    readonly view: boolean;
    /** Billed but not arrived, waiting for the supplier's adjusting invoice: off the debt, though nothing was paid. */
    readonly waiting?: number;
  },
): InvoiceTotalsView {
  const n = (name: string): number => amountOf(values[name]);
  const printed = n('roundedTotal') || n('grandTotal');
  const lines: TotalsLine[] = [];
  // The goods line is left out when it is the figure the card's head already says (no discount, tax or rounding): a number
  // appears once ("a total is drawn once", components.md).
  if (n('total') !== printed)
    lines.push({ key: 'total', label: 'total', value: n('total') });
  if (n('netTotal') !== n('total'))
    lines.push({ key: 'netTotal', label: 'netTotal', value: n('netTotal') });
  if (n('discountAmount') !== 0)
    lines.push({
      key: 'discount',
      label: 'discount',
      value: -Math.abs(n('discountAmount')),
    });
  const taxRows = taxes.filter(
    (row) => amountOf(row.values.taxAmount) !== 0 || row.values.description,
  );
  for (const row of taxRows) {
    const sign = row.values.addDeductTax === 'deduct' ? -1 : 1;
    const named = row.values.description || row.values.accountHead || '';
    lines.push({
      key: `tax-${row.key}`,
      // With Kế toán off the row has neither a description nor an account to read: it is "Thuế và phí" then.
      label: named || 'taxes',
      text: Boolean(named),
      // After the discount on the total, as the server books it.
      value:
        sign *
        amountOf(
          row.values.taxAmountAfterDiscountAmount || row.values.taxAmount,
        ),
    });
  }
  // Without tax rows (a draft whose template has not come in) the sum still shows, so the card adds up.
  if (!taxRows.length) {
    const sum =
      kind.key === 'purchase'
        ? n('taxesAndChargesAdded') - n('taxesAndChargesDeducted')
        : n('totalTaxesAndCharges');
    if (sum !== 0) lines.push({ key: 'taxes', label: 'taxes', value: sum });
  }
  if (n('roundingAdjustment') !== 0)
    lines.push({
      key: 'rounding',
      label: 'rounding',
      value: n('roundingAdjustment'),
    });
  const writeOff = n('writeOffAmount');
  const paidNow = flag(values.isPaid) ? n('paidAmount') : 0;
  const advance = n('totalAdvance');
  const waiting =
    options.approved && flag(values.awaitingAdjustment)
      ? (options.waiting ?? 0)
      : 0;
  const settled = Math.max(
    0,
    printed - advance - writeOff - paidNow - waiting - n('outstandingAmount'),
  );
  if (advance !== 0)
    lines.push({ key: 'advance', label: 'advance', value: -advance });
  if (writeOff !== 0)
    lines.push({ key: 'writeOff', label: 'writeOff', value: -writeOff });
  if (paidNow !== 0)
    lines.push({
      key: 'paid',
      label: 'paid',
      value: -paidNow,
      unsigned: true,
    });
  const owes =
    options.approved || advance !== 0 || writeOff !== 0 || paidNow !== 0;
  if (options.approved && settled > 0.0001)
    lines.push({
      key: 'settled',
      label: 'settled',
      value: -settled,
      unsigned: true,
    });
  if (waiting > 0)
    lines.push({
      key: 'waiting',
      label: 'waiting',
      value: -waiting,
      unsigned: true,
    });
  // What is owed: always on an approved invoice (rule 17's "each figure once" is kept: it is the one figure of its group).
  const owed = n('outstandingAmount');
  const share =
    options.approved && printed !== 0
      ? Math.min(1, Math.max(0, 1 - owed / printed))
      : undefined;
  return {
    head: flag(values.isReturn)
      ? 'returned'
      : options.view
        ? 'grandTotal'
        : 'payable',
    total: printed,
    lines,
    // An approved invoice always says what is still owed (the mockup's "Còn nợ"); a draft only when something was taken off.
    outstanding: options.approved
      ? owed
      : owes && owed !== printed && owed !== 0
        ? owed
        : undefined,
    // The bar says something only between nothing paid and all paid.
    progress: share !== undefined && share > 0 && share < 1 ? share : undefined,
  };
}
