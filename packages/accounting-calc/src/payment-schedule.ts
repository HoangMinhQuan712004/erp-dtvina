/**
 * The payment schedule of an invoice, ported from ERPNext `accounts/services/payment_schedule.py`
 * (`set_payment_schedule`, `_get_payment_terms`, `get_payment_term_details`, `get_due_date`, `get_discount_date`,
 * `validate_payment_schedule_dates`, `validate_payment_schedule_amount`, `set_due_date`) and
 * `payment_terms_template.py` (`validate_invoice_portion`).
 *
 * Pure: it takes the figures of `calculateInvoice` and the terms of the Payment Terms Template the caller has loaded.
 * Not ported: fetching terms from a sales or purchase order (`automatically_fetch_payment_terms`), which erp2 has no
 * orders for.
 */
import { addDays, addMonths, lastDayOfMonth } from './dates.ts';
import { rounded, toNumber, type RoundingMethod } from './rounding.ts';
import {
  AccountingCalcError,
  type CalcOptions,
  type InvoiceCalculation,
  type InvoiceKind,
  type Precision,
} from './types.ts';

export type DateBasis =
  | 'daysAfterInvoiceDate'
  | 'daysAfterEndOfInvoiceMonth'
  | 'monthsAfterEndOfInvoiceMonth';

/** One row of a Payment Terms Template (already holding what it fetches from its Payment Term). */
export interface PaymentTermInput {
  readonly paymentTerm?: string | null;
  readonly description?: string | null;
  /** Percent of the amount to pay. */
  readonly invoicePortion?: number | null;
  readonly discountType?: 'percentage' | 'amount' | null;
  readonly discount?: number | null;
  readonly modeOfPayment?: string | null;
  readonly dueDateBasedOn?: DateBasis | null;
  readonly creditDays?: number | null;
  readonly creditMonths?: number | null;
  readonly discountValidityBasedOn?: DateBasis | null;
  readonly discountValidity?: number | null;
}

/** A row of `payment_schedule`, typed by the user or built from a term. */
export interface PaymentScheduleRow extends PaymentTermInput {
  readonly dueDate?: string | null;
  readonly discountDate?: string | null;
  readonly paymentAmount?: number | null;
  readonly basePaymentAmount?: number | null;
  readonly paidAmount?: number | null;
  readonly basePaidAmount?: number | null;
  readonly discountedAmount?: number | null;
  readonly outstanding?: number | null;
  readonly baseOutstanding?: number | null;
}

export interface CalculatedScheduleRow extends PaymentScheduleRow {
  readonly dueDate: string | null;
  readonly discountDate: string | null;
  readonly paymentAmount: number;
  readonly basePaymentAmount: number;
  readonly outstanding: number;
  readonly baseOutstanding: number;
}

export interface PaymentScheduleInput {
  readonly kind: InvoiceKind;
  /** The calculated invoice (or the same figures from elsewhere). */
  readonly totals: Pick<
    InvoiceCalculation,
    | 'grandTotal'
    | 'baseGrandTotal'
    | 'roundedTotal'
    | 'baseRoundedTotal'
    | 'totalAdvance'
    | 'conversionRate'
    | 'currency'
  > & { writeOffAmount?: number; baseWriteOffAmount?: number };
  readonly postingDate: string;
  /** Purchase: the supplier's invoice date, which the terms count from. */
  readonly billDate?: string | null;
  /** The invoice's own due date: the date of the single row when there are no terms. */
  readonly dueDate?: string | null;
  readonly terms?: readonly PaymentTermInput[];
  /** Rows already on the invoice. When there are some, they are kept and only their amounts are recomputed. */
  readonly rows?: readonly PaymentScheduleRow[];
  readonly isReturn?: boolean;
  readonly isOpening?: boolean;
  /** Purchase invoice paid at once. */
  readonly isPaid?: boolean;
  readonly isPos?: boolean;
  readonly companyCurrency?: string;
  readonly partyAccountCurrency?: string;
  /** Re-saving a submitted invoice: what was paid or discounted stays settled (`keep_settled`). */
  readonly keepSettled?: boolean;
  /**
   * Put the rounding left by splitting into the last row, so the rows add up to the amount to pay. ERPNext does not:
   * with whole-number money a 50/50 split of an odd total comes out one short and its own check then refuses the
   * invoice. Default true; false gives ERPNext's rows exactly.
   */
  readonly absorbRoundingInLastRow?: boolean;
}

export interface PaymentScheduleResult {
  readonly rows: readonly CalculatedScheduleRow[];
  /** The latest due date of the rows, else the invoice's own. */
  readonly dueDate: string | null;
  /** What the rows have to add up to (`grand_total` less write-off and advances), in invoice and company currency. */
  readonly amountToPay: number;
  readonly baseAmountToPay: number;
}

const DAYS_AFTER = 'daysAfterInvoiceDate';
const DAYS_AFTER_END = 'daysAfterEndOfInvoiceMonth';
const MONTHS_AFTER_END = 'monthsAfterEndOfInvoiceMonth';

const whole = (value: number | null | undefined): number =>
  Math.trunc(toNumber(value)) || 0;

/** `get_due_date` (`payment_schedule.py:454`). `date` is the bill date, else the posting date. */
export function dueDateOf(
  term: Pick<
    PaymentTermInput,
    'dueDateBasedOn' | 'creditDays' | 'creditMonths'
  >,
  date: string,
): string | null {
  switch (term.dueDateBasedOn) {
    case DAYS_AFTER:
      return addDays(date, whole(term.creditDays));
    case DAYS_AFTER_END:
      return addDays(lastDayOfMonth(date), whole(term.creditDays));
    case MONTHS_AFTER_END:
      return lastDayOfMonth(addMonths(date, whole(term.creditMonths)));
    default:
      return null;
  }
}

/** `get_discount_date` (`payment_schedule.py:466`): the last day the early-payment discount holds. */
export function discountDateOf(
  term: Pick<PaymentTermInput, 'discountValidityBasedOn' | 'discountValidity'>,
  date: string,
): string | null {
  const count = whole(term.discountValidity);
  switch (term.discountValidityBasedOn) {
    case DAYS_AFTER:
      return addDays(date, count);
    case DAYS_AFTER_END:
      return addDays(lastDayOfMonth(date), count);
    case MONTHS_AFTER_END:
      return lastDayOfMonth(addMonths(date, count));
    default:
      return null;
  }
}

/** `validate_invoice_portion` of the template: the portions add up to 100 % (to two decimals). */
export function validatePaymentTermsTemplate(
  terms: readonly Pick<PaymentTermInput, 'invoicePortion'>[],
  method: RoundingMethod = 'bankers',
): void {
  const total = terms.reduce(
    (sum, term) => sum + toNumber(term.invoicePortion),
    0,
  );
  if (rounded(total, 2, method) !== 100) {
    throw new AccountingCalcError(
      'PAYMENT_TERMS_PORTION_TOTAL',
      'Combined invoice portion must equal 100%.',
    );
  }
}

/** `get_payment_term_details` for each row of a template (`payment_schedule.py:406`). */
export function paymentTermRows(
  terms: readonly PaymentTermInput[],
  date: string,
  grandTotal: number,
  baseGrandTotal: number,
): CalculatedScheduleRow[] {
  return terms.map((term) => {
    const portion = toNumber(term.invoicePortion);
    const paymentAmount = (portion * toNumber(grandTotal)) / 100;
    const basePaymentAmount = (portion * toNumber(baseGrandTotal)) / 100;
    const hasDiscount = Boolean(toNumber(term.discount));
    let dueDate = dueDateOf(term, date);
    // A term never falls due before the invoice.
    if (dueDate !== null && dueDate < date) dueDate = date;
    return {
      ...term,
      dueDate,
      discountDate: hasDiscount ? discountDateOf(term, date) : null,
      paymentAmount,
      basePaymentAmount,
      outstanding: paymentAmount,
      baseOutstanding: basePaymentAmount,
    };
  });
}

/**
 * `set_payment_schedule` (`payment_schedule.py:15`) and the guards of `validate_invoice_documents_schedule` that decide
 * whether a schedule exists at all: none for a return, a sales POS invoice or an opening invoice.
 */
export function buildPaymentSchedule(
  input: PaymentScheduleInput,
  options: Pick<CalcOptions, 'precision' | 'roundingMethod'> = {},
): PaymentScheduleResult {
  const precision: Precision = options.precision ?? { currency: 0, float: 3 };
  const method = options.roundingMethod ?? 'bankers';
  const c = (value: number) => rounded(value, precision.currency, method);

  const { totals } = input;
  const date = input.billDate || input.postingDate;
  const noSchedule =
    input.isReturn ||
    input.isOpening ||
    (input.kind === 'sales' && input.isPos);
  const existingDue = input.dueDate ?? null;
  if (noSchedule) {
    return {
      rows: [],
      dueDate: existingDue,
      amountToPay: 0,
      baseAmountToPay: 0,
    };
  }

  const cr = toNumber(totals.conversionRate) || 1;
  let baseGrandTotal = toNumber(
    totals.baseRoundedTotal || totals.baseGrandTotal,
  );
  let grandTotal = toNumber(totals.roundedTotal || totals.grandTotal);
  baseGrandTotal -= toNumber(totals.baseWriteOffAmount);
  grandTotal -= toNumber(totals.writeOffAmount);

  if (totals.totalAdvance) {
    const companyCurrency = input.companyCurrency ?? 'VND';
    const partyCurrency = input.partyAccountCurrency ?? totals.currency;
    if (partyCurrency === companyCurrency) {
      baseGrandTotal -= totals.totalAdvance;
      grandTotal = c(baseGrandTotal / cr);
    } else {
      grandTotal -= totals.totalAdvance;
      baseGrandTotal = c(grandTotal * cr);
    }
  }

  // A purchase invoice paid at once forgets its template but still gets one row.
  const terms =
    input.kind === 'purchase' && input.isPaid ? [] : (input.terms ?? []);
  const typed =
    input.kind === 'purchase' && input.isPaid ? [] : (input.rows ?? []);

  let rows: PaymentScheduleRow[];
  if (typed.length > 0) {
    rows = typed.map((row) => ({ ...row }));
  } else if (terms.length > 0) {
    rows = paymentTermRows(terms, date, grandTotal, baseGrandTotal);
  } else {
    rows = [
      {
        dueDate: existingDue || date,
        invoicePortion: 100,
        paymentAmount: grandTotal,
        basePaymentAmount: baseGrandTotal,
      },
    ];
  }

  const keepSettled = Boolean(input.keepSettled);
  const out: CalculatedScheduleRow[] = rows.map((row) => {
    const portion = toNumber(row.invoicePortion);
    // A row with a portion is recomputed from the total; one without keeps its typed amount (`:98`).
    const paymentAmount = portion
      ? c((grandTotal * portion) / 100)
      : toNumber(row.paymentAmount);
    const basePaymentAmount = portion
      ? c((baseGrandTotal * portion) / 100)
      : c(paymentAmount * cr);
    return finishRow(row, paymentAmount, basePaymentAmount, keepSettled, cr, c);
  });

  const allByPortion =
    out.length > 0 && out.every((row) => toNumber(row.invoicePortion));
  if ((input.absorbRoundingInLastRow ?? true) && allByPortion) {
    const portions = out.reduce(
      (sum, row) => sum + toNumber(row.invoicePortion),
      0,
    );
    if (rounded(portions, 2, method) === 100) {
      const diff = c(
        grandTotal - out.reduce((sum, row) => sum + row.paymentAmount, 0),
      );
      const baseDiff = c(
        baseGrandTotal -
          out.reduce((sum, row) => sum + row.basePaymentAmount, 0),
      );
      if (diff || baseDiff) {
        const last = out[out.length - 1];
        out[out.length - 1] = finishRow(
          last,
          c(last.paymentAmount + diff),
          c(last.basePaymentAmount + baseDiff),
          keepSettled,
          cr,
          c,
        );
      }
    }
  }

  const dueDates = out
    .map((row) => row.dueDate)
    .filter((d): d is string => Boolean(d));
  const dueDate =
    dueDates.length > 0
      ? dueDates.reduce((a, b) => (a > b ? a : b))
      : existingDue;
  return {
    rows: out,
    dueDate,
    amountToPay: grandTotal,
    baseAmountToPay: baseGrandTotal,
  };
}

/** `set_term_outstanding` (`payment_schedule.py:104`). */
function finishRow(
  row: PaymentScheduleRow,
  paymentAmount: number,
  basePaymentAmount: number,
  keepSettled: boolean,
  conversionRate: number,
  c: (value: number) => number,
): CalculatedScheduleRow {
  let settled = 0;
  let baseSettled = 0;
  if (keepSettled) {
    settled = toNumber(row.paidAmount) + toNumber(row.discountedAmount);
    baseSettled =
      toNumber(row.basePaidAmount) +
      toNumber(row.discountedAmount) * conversionRate;
  }
  return {
    ...row,
    dueDate: row.dueDate ?? null,
    discountDate: row.discountDate ?? null,
    paymentAmount,
    basePaymentAmount,
    outstanding: c(paymentAmount - settled),
    baseOutstanding: c(basePaymentAmount - baseSettled),
  };
}

/** `validate_payment_schedule_dates` (`payment_schedule.py:140`): the discount date and duplicate due dates. */
export function validatePaymentScheduleDates(
  rows: readonly Pick<
    PaymentScheduleRow,
    'dueDate' | 'discountDate' | 'discount'
  >[],
): void {
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const number = index + 1;
    const discountDate = toNumber(row.discount) ? row.discountDate : null;
    if (discountDate && row.dueDate && discountDate > row.dueDate) {
      throw new AccountingCalcError(
        'PAYMENT_SCHEDULE_DISCOUNT_DATE',
        `Row ${number}: the discount date cannot be after the due date.`,
        number,
      );
    }
    if (row.dueDate) {
      if (seen.has(row.dueDate)) {
        throw new AccountingCalcError(
          'PAYMENT_SCHEDULE_DUPLICATE_DUE_DATE',
          `Row ${number}: another row has the same due date ${row.dueDate}.`,
          number,
        );
      }
      seen.add(row.dueDate);
    }
  });
}

/**
 * `validate_payment_schedule_amount` (`payment_schedule.py:165`): the rows add up to what is to pay, within 0.1.
 * Pass the `amountToPay` and `baseAmountToPay` of `buildPaymentSchedule`.
 */
export function validatePaymentScheduleAmount(
  rows: readonly Pick<
    PaymentScheduleRow,
    'paymentAmount' | 'basePaymentAmount'
  >[],
  amountToPay: number,
  baseAmountToPay: number,
  options: Pick<CalcOptions, 'precision' | 'roundingMethod'> = {},
): void {
  if (rows.length === 0) return;
  const precision = options.precision ?? { currency: 0, float: 3 };
  const method = options.roundingMethod ?? 'bankers';
  const c = (value: number) => rounded(value, precision.currency, method);
  let total = 0;
  let baseTotal = 0;
  for (const row of rows) {
    total += c(toNumber(row.paymentAmount));
    baseTotal += c(toNumber(row.basePaymentAmount));
  }
  if (
    Math.abs(c(total) - c(amountToPay)) > 0.1 ||
    Math.abs(c(baseTotal) - c(baseAmountToPay)) > 0.1
  ) {
    throw new AccountingCalcError(
      'PAYMENT_SCHEDULE_TOTAL',
      'Total Payment Amount in Payment Schedule must be equal to Grand / Rounded Total.',
    );
  }
}
