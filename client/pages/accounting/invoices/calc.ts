import {
  AccountingCalcError,
  buildPaymentSchedule,
  calculateInvoice,
  type CalculatedScheduleRow,
  type ChargeType,
  type InvoiceCalculation,
  type InvoiceInput,
  type ItemTaxTemplateRow,
  type MarginType,
  type PaymentScheduleResult,
  type PaymentTermInput,
  type RoundingMethod,
  type TaxCategory,
} from '@erp2/accounting-calc';

import {
  addedByItemTax,
  withItemTaxRows,
} from '#components/document-form/item-tax-rows';

import {
  isBlankLine,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { COMPANY_CURRENCY } from '../../../hooks/use-currencies.js';
import type { InvoiceKindKey } from './kinds.js';

/**
 * The invoice's money on the form, worked out by the same package the server saves with (`@erp2/accounting-calc`,
 * `.agents/rules/accounting.md` "Tính tiền và thuế hoá đơn (B6a)"), so the totals the person sees while typing are the
 * ones the server stores. The form holds text; this file turns a draft into the package's numbers and the package's
 * answer back into the draft's cells. Nothing here reads the server: what the calculation needs (the item tax templates,
 * the terms of the payment template) is handed in.
 */

export interface CalcContext {
  readonly kind: InvoiceKindKey;
  /** `accountSettings.roundingMethod`. */
  readonly roundingMethod: RoundingMethod;
  /** Item Tax Templates the rows name, by id. */
  readonly itemTaxTemplates: Readonly<
    Record<string, readonly ItemTaxTemplateRow[]>
  >;
  /** The terms of the payment template the invoice names; none without one. */
  readonly terms: readonly PaymentTermInput[];
  /** The schedule's rows came from the person's own typing: kept as they are, only their amounts follow the total. */
  readonly manualSchedule: boolean;
  /** `accountSettings.addTaxesFromItemTaxTemplate`: a line's own tax brings its row. */
  readonly addItemTaxRows?: boolean;
}

export const NO_CONTEXT: Omit<CalcContext, 'kind'> = {
  roundingMethod: 'bankers',
  itemTaxTemplates: {},
  terms: [],
  manualSchedule: false,
};

/** A number typed as the form holds it; anything else is 0. */
export function amountOf(value: string | undefined): number {
  const number = Number(value ?? '');
  return Number.isFinite(number) ? number : 0;
}

/** A number as the form holds it: no exponent, no tail of zeros. */
export function plain(value: number): string {
  if (!Number.isFinite(value)) return '';
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(6).replace(/0+$/u, '').replace(/\.$/u, '');
}

const isOn = (value: string | undefined): boolean => value === 'true';

const CHARGE_TYPES: readonly string[] = [
  'actual',
  'onNetTotal',
  'onPreviousRowAmount',
  'onPreviousRowTotal',
  'onItemQuantity',
];

/** A row the person has not touched is left out, as the form leaves it out of what is saved. */
const filled = (rows: readonly LineDraft[] | undefined): LineDraft[] =>
  (rows ?? []).filter((row) => !isBlankLine(row));

/** The rows of the draft as the package takes them. */
export function inputOf(
  draft: CatalogDraft,
  context: CalcContext,
): InvoiceInput {
  const values = draft.values;
  const invoiceCurrency = values.currency || COMPANY_CURRENCY;
  const items = filled(draft.lines.items).map((row) => ({
    key: row.key,
    qty: amountOf(row.values.qty),
    conversionFactor: amountOf(row.values.conversionFactor) || 1,
    priceListRate: amountOf(row.values.priceListRate),
    marginType: (row.values.marginType || null) as MarginType | null,
    marginRateOrAmount: amountOf(row.values.marginRateOrAmount),
    discountPercentage: amountOf(row.values.discountPercentage),
    discountAmount: amountOf(row.values.discountAmount),
    // An empty box gives no price; a typed 0 does (#315).
    rate: row.values.rate ? amountOf(row.values.rate) : undefined,
    itemTaxTemplate: row.values.itemTaxTemplate || null,
  }));
  const unseen = unseenTaxAccount(draft, context);
  const taxes = filled(draft.lines.taxes)
    .filter((row) => CHARGE_TYPES.includes(row.values.chargeType ?? ''))
    .map((row) => ({
      chargeType: row.values.chargeType as ChargeType,
      rowId: row.values.rowId ? Number(row.values.rowId) : null,
      accountHead:
        row.values.accountHead ||
        (isOn(row.values.setByItemTaxTemplate) ? '' : unseen),
      description: row.values.description ?? '',
      includedInPrintRate: isOn(row.values.includedInPrintRate),
      rate: row.values.rate ? amountOf(row.values.rate) : null,
      taxAmount: amountOf(row.values.taxAmount),
      category: (row.values.category || undefined) as TaxCategory | undefined,
      addDeductTax: (row.values.addDeductTax || undefined) as
        'add' | 'deduct' | undefined,
      setByItemTaxTemplate: isOn(row.values.setByItemTaxTemplate),
      keepsRate:
        context.kind === 'purchase' &&
        row.values.chargeType === 'actual' &&
        amountOf(row.values.rate) !== 0,
    }));
  const advances = filled(draft.lines.advances).map((row) => ({
    allocatedAmount: amountOf(row.values.allocatedAmount),
  }));
  return {
    kind: context.kind,
    items,
    taxes,
    itemTaxTemplates: context.itemTaxTemplates,
    currency: invoiceCurrency,
    companyCurrency: COMPANY_CURRENCY,
    // A foreign currency invoice is converted at the rate in its cell (B17); a company currency one never is.
    conversionRate:
      invoiceCurrency === COMPANY_CURRENCY
        ? 1
        : amountOf(values.conversionRate) || 1,
    isReturn: isOn(values.isReturn),
    isDebitNote: isOn(values.isDebitNote),
    returnAgainst: values.returnAgainst || null,
    updateOutstandingForSelf: values.updateOutstandingForSelf !== 'false',
    applyDiscountOn:
      values.applyDiscountOn === 'netTotal' ? 'netTotal' : 'grandTotal',
    additionalDiscountPercentage: amountOf(values.additionalDiscountPercentage),
    discountAmount: amountOf(values.discountAmount),
    isCashOrNonTradeDiscount: isOn(values.isCashOrNonTradeDiscount),
    disableRoundedTotal: isOn(values.disableRoundedTotal),
    advances,
    writeOffAmount: amountOf(values.writeOffAmount),
    paidAmount: paidAtOnce(values) ? amountOf(values.paidAmount) : 0,
  };
}

/** Paying at once: a purchase's `isPaid`, a sale's `isPos` ("Thu tiền luôn"; a return takes no payment at the counter). */
function paidAtOnce(values: Readonly<Record<string, string>>): boolean {
  return isOn(values.isPaid) || (isOn(values.isPos) && !isOn(values.isReturn));
}

export interface Computed {
  readonly calculation: InvoiceCalculation;
  readonly schedule: PaymentScheduleResult;
  /** The invoice has no schedule at all: a return, or a purchase paid at once. */
  readonly noSchedule: boolean;
}

export type Computation =
  | { readonly ok: true; readonly computed: Computed }
  | { readonly ok: false; readonly code: string; readonly row: number | null };

/** The rows of the schedule as the package takes them: what the person typed, or what the template made. */
function scheduleRows(draft: CatalogDraft) {
  return filled(draft.lines.paymentSchedule).map((row) => ({
    paymentTerm: row.values.paymentTerm || null,
    description: row.values.description || null,
    dueDate: row.values.dueDate || null,
    invoicePortion: row.values.invoicePortion
      ? amountOf(row.values.invoicePortion)
      : null,
    paymentAmount: amountOf(row.values.paymentAmount),
    modeOfPayment: row.values.modeOfPayment || null,
    paidAmount: amountOf(row.values.paidAmount),
    discountedAmount: amountOf(row.values.discountedAmount),
    discountDate: row.values.discountDate || null,
    discountType: (row.values.discountType || null) as
      'percentage' | 'amount' | null,
    discount: amountOf(row.values.discount),
    dueDateBasedOn: (row.values.dueDateBasedOn || null) as
      | 'daysAfterInvoiceDate'
      | 'daysAfterEndOfInvoiceMonth'
      | 'monthsAfterEndOfInvoiceMonth'
      | null,
    creditDays: row.values.creditDays ? amountOf(row.values.creditDays) : null,
    creditMonths: row.values.creditMonths
      ? amountOf(row.values.creditMonths)
      : null,
    discountValidityBasedOn: (row.values.discountValidityBasedOn || null) as
      'daysAfterInvoiceDate' | null,
    discountValidity: row.values.discountValidity
      ? amountOf(row.values.discountValidity)
      : null,
  }));
}

/** Money and schedule of a draft, or the reason the package refused it (the form says it where it belongs). */
export function compute(
  draft: CatalogDraft,
  context: CalcContext,
): Computation {
  const values = draft.values;
  const invoiceCurrency = values.currency || COMPANY_CURRENCY;
  try {
    const calculation = calculateInvoice(inputOf(draft, context), {
      roundingMethod: context.roundingMethod,
    });
    const isReturn = isOn(values.isReturn);
    const paidNow = paidAtOnce(values);
    const noSchedule = isReturn || paidNow;
    const schedule = buildPaymentSchedule(
      {
        kind: context.kind,
        totals: {
          ...calculation,
          writeOffAmount: amountOf(values.writeOffAmount),
          baseWriteOffAmount: amountOf(values.writeOffAmount),
        },
        postingDate: values.postingDate || '',
        billDate: context.kind === 'purchase' ? values.billDate || null : null,
        dueDate: values.dueDate || null,
        terms: context.terms,
        rows: context.manualSchedule ? scheduleRows(draft) : undefined,
        isReturn,
        isPaid: paidNow,
        isOpening: isOn(values.isOpening),
        companyCurrency: COMPANY_CURRENCY,
        partyAccountCurrency: invoiceCurrency,
      },
      { roundingMethod: context.roundingMethod },
    );
    return { ok: true, computed: { calculation, schedule, noSchedule } };
  } catch (error) {
    if (error instanceof AccountingCalcError)
      return { ok: false, code: error.code, row: error.row };
    throw error;
  }
}

const set = (
  values: Record<string, string>,
  name: string,
  value: number | string | null | undefined,
): void => {
  values[name] =
    typeof value === 'number'
      ? plain(value)
      : value === null
        ? ''
        : (value ?? '');
};

/**
 * The draft with the package's figures written into the cells the person cannot type in: the rows' amounts, the tax rows'
 * amounts and running totals, the totals and the schedule. The cells the person types in are left as typed, but a rate
 * the package derived from a discount is written back too (`calculate_item_rate`).
 */
export function applyComputed(
  draft: CatalogDraft,
  computed: Computed,
  context: CalcContext,
): CatalogDraft {
  const { calculation: calc, schedule } = computed;
  const values: Record<string, string> = { ...draft.values };
  set(values, 'totalQty', calc.totalQty);
  set(values, 'total', calc.total);
  set(values, 'netTotal', calc.netTotal);
  set(values, 'baseTotal', calc.baseTotal);
  set(values, 'baseNetTotal', calc.baseNetTotal);
  set(values, 'totalTaxesAndCharges', calc.totalTaxesAndCharges);
  set(values, 'baseTotalTaxesAndCharges', calc.baseTotalTaxesAndCharges);
  if (context.kind === 'purchase') {
    set(values, 'taxesAndChargesAdded', calc.taxesAndChargesAdded);
    set(values, 'taxesAndChargesDeducted', calc.taxesAndChargesDeducted);
  }
  set(values, 'discountAmount', calc.discountAmount);
  set(values, 'baseDiscountAmount', calc.baseDiscountAmount);
  set(
    values,
    'additionalDiscountPercentage',
    calc.additionalDiscountPercentage,
  );
  set(values, 'grandTotal', calc.grandTotal);
  set(values, 'baseGrandTotal', calc.baseGrandTotal);
  set(values, 'roundingAdjustment', calc.roundingAdjustment);
  set(values, 'baseRoundingAdjustment', calc.baseRoundingAdjustment);
  set(values, 'roundedTotal', calc.roundedTotal);
  set(values, 'baseRoundedTotal', calc.baseRoundedTotal);
  set(values, 'totalAdvance', calc.totalAdvance);
  set(values, 'outstandingAmount', calc.outstandingAmount);
  // A fixed amount typed in the discount box is kept as typed; a percentage fills the amount (`tt:989`).
  if (schedule.dueDate && !computed.noSchedule)
    values.dueDate = schedule.dueDate;

  const byKey = new Map(calc.items.map((item) => [item.key, item]));
  const items = (draft.lines.items ?? []).map((row) => {
    const item = byKey.get(row.key);
    if (!item) return row;
    const next: Record<string, string> = { ...row.values };
    set(next, 'stockQty', item.stockQty);
    set(next, 'conversionFactor', item.conversionFactor);
    set(next, 'rate', item.rate);
    set(next, 'amount', item.amount);
    set(next, 'netRate', item.netRate);
    set(next, 'netAmount', item.netAmount);
    set(next, 'rateWithMargin', item.rateWithMargin);
    set(next, 'discountPercentage', item.discountPercentage);
    set(next, 'discountAmount', item.discountAmount);
    set(next, 'marginRateOrAmount', item.marginRateOrAmount);
    next.marginType = item.marginType ?? '';
    set(next, 'distributedDiscountAmount', item.distributedDiscountAmount);
    set(next, 'baseRate', item.baseRate);
    set(next, 'baseAmount', item.baseAmount);
    set(next, 'baseNetRate', item.baseNetRate);
    set(next, 'baseNetAmount', item.baseNetAmount);
    set(next, 'baseRateWithMargin', item.baseRateWithMargin);
    set(next, 'basePriceListRate', item.basePriceListRate);
    set(
      next,
      'stockUomRate',
      item.conversionFactor ? item.rate / item.conversionFactor : item.rate,
    );
    next.itemTaxRate = JSON.stringify(item.itemTaxRate);
    // A row whose figures came out as they stood is returned as it is: the line table draws a row again only when its
    // object changed (`DocLines` `cellDeps`), so a new object for every row on every change would redraw them all.
    const before = row.values;
    const same =
      Object.keys(next).length === Object.keys(before).length &&
      Object.keys(next).every((name) => next[name] === before[name]);
    return same ? row : { ...row, values: next };
  });

  const taxRows = filled(draft.lines.taxes);
  const taxKeys = taxRows
    .filter((row) => CHARGE_TYPES.includes(row.values.chargeType ?? ''))
    .map((row) => row.key);
  const taxByKey = new Map(
    calc.taxes.map((tax, index) => [taxKeys[index], tax] as const),
  );
  const taxes = (draft.lines.taxes ?? []).map((row) => {
    const tax = taxByKey.get(row.key);
    if (!tax) return row;
    const next: Record<string, string> = { ...row.values };
    set(next, 'taxAmount', tax.taxAmount);
    set(next, 'total', tax.total);
    set(next, 'netAmount', tax.netAmount);
    set(next, 'taxAmountAfterDiscountAmount', tax.taxAmountAfterDiscountAmount);
    set(next, 'baseTaxAmount', tax.baseTaxAmount);
    set(next, 'baseTotal', tax.baseTotal);
    set(next, 'baseNetAmount', tax.baseNetAmount);
    set(
      next,
      'baseTaxAmountAfterDiscountAmount',
      tax.baseTaxAmountAfterDiscountAmount,
    );
    // The rate of a row an item tax template added is what the template says, per item: the row shows the package's.
    if (tax.rate !== null && next.chargeType !== 'actual')
      set(next, 'rate', tax.rate);
    return { ...row, values: next };
  });

  const wise = calc.itemWiseTaxDetails.map((detail, index) => ({
    key: `wise-${index}`,
    values: {
      itemRow: String(detail.itemRow),
      taxRow: String(detail.taxRow),
      rate: plain(detail.rate),
      amount: plain(detail.amount),
      taxableAmount: plain(detail.taxableAmount),
    },
  }));

  const scheduleLines = computed.noSchedule
    ? []
    : schedule.rows.map((row, index) => scheduleLine(row, draft, index));

  return {
    ...draft,
    values,
    lines: {
      ...draft.lines,
      items,
      taxes,
      itemWiseTaxDetails: wise,
      paymentSchedule: scheduleLines,
    },
  };
}

/** One row of the schedule written into a form line, keeping the row's own key where one exists. */
function scheduleLine(
  row: CalculatedScheduleRow,
  draft: CatalogDraft,
  index: number,
): LineDraft {
  const held = filled(draft.lines.paymentSchedule)[index];
  const values: Record<string, string> = { ...(held?.values ?? {}) };
  const text = (name: string, value: string | number | null | undefined) =>
    set(values, name, value ?? null);
  text('paymentTerm', row.paymentTerm);
  text('description', row.description);
  text('dueDate', row.dueDate);
  text('invoicePortion', row.invoicePortion);
  text('paymentAmount', row.paymentAmount);
  text('basePaymentAmount', row.basePaymentAmount);
  text('modeOfPayment', row.modeOfPayment);
  text('paidAmount', row.paidAmount ?? 0);
  text('discountedAmount', row.discountedAmount ?? 0);
  text('outstanding', row.outstanding);
  text('baseOutstanding', row.baseOutstanding);
  text('discountDate', row.discountDate);
  text('discountType', row.discountType ?? 'percentage');
  text('discount', row.discount ?? 0);
  text('dueDateBasedOn', row.dueDateBasedOn);
  // The server keeps a missing number of days or months as 0, so a schedule the form rebuilt reads the same as the saved one.
  text('creditDays', row.creditDays ?? 0);
  text('creditMonths', row.creditMonths ?? 0);
  text('discountValidityBasedOn', row.discountValidityBasedOn);
  text('discountValidity', row.discountValidity ?? 0);
  return { key: held?.key ?? `schedule-${index}`, values };
}

/**
 * The account of a tax row whose account nobody may read (books off): the server puts the VAT account of the invoice's side
 * on it, which is the one the lines' item tax templates name. Without this a line's own rate was added on top of the
 * invoice's rate instead of replacing it. More than one account named: nothing is guessed.
 */
function unseenTaxAccount(draft: CatalogDraft, context: CalcContext): string {
  const named = new Set(
    filled(draft.lines.items).flatMap((row) =>
      (context.itemTaxTemplates[row.values.itemTaxTemplate ?? ''] ?? []).map(
        (tax) => tax.taxType,
      ),
    ),
  );
  named.delete('');
  const [first] = named;
  return named.size === 1 ? (first ?? '') : '';
}

/**
 * The tax rows a line's own tax brings, as the save adds them (ERPNext `append_taxes_from_item_tax_template`): an account a
 * line's template names and no row has gets a row "on net total" at 0 %. Rows added before stay while still named. Nothing
 * moves while a template is not read yet, on a return, an opening invoice or imported goods.
 */
export function followItemTax(
  draft: CatalogDraft,
  context: CalcContext,
): CatalogDraft {
  const values = draft.values;
  if (
    !context.addItemTaxRows ||
    isOn(values.isOpening) ||
    (isOn(values.isReturn) && values.returnAgainst) ||
    (context.kind === 'purchase' && isOn(values.isImport))
  )
    return draft;
  const used = filled(draft.lines.items)
    .map((row) => row.values.itemTaxTemplate ?? '')
    .filter(Boolean);
  if (used.some((id) => !context.itemTaxTemplates[id])) return draft;
  const rows = draft.lines.taxes ?? [];
  const own = rows.filter((row) => !addedByItemTax(row));
  const held = rows.filter(addedByItemTax);
  const unseen = unseenTaxAccount(draft, context);
  const added = withItemTaxRows(
    own.map((row) =>
      row.values.accountHead
        ? row
        : { ...row, values: { ...row.values, accountHead: unseen } },
    ),
    context.itemTaxTemplates,
    used,
    true,
  ).slice(own.length);
  const next = added.map((row) => {
    // With Kế toán off a stored row is read without its account: it is still the row of the lines' own tax (#285).
    const before =
      held.find((one) => one.values.accountHead === row.values.accountHead) ??
      held.find((one) => !one.values.accountHead);
    if (before)
      return before.values.accountHead
        ? before
        : {
            ...before,
            values: {
              ...before.values,
              accountHead: row.values.accountHead ?? '',
            },
          };
    const made: Record<string, string> = {
      ...row.values,
      description: 'Thuế GTGT',
    };
    // Only a purchase row says what it counts towards and which way.
    if (context.kind === 'sales') {
      delete made.category;
      delete made.addDeductTax;
    }
    return { ...row, values: made };
  });
  if (next.length === held.length && next.every((row) => held.includes(row)))
    return draft;
  return { ...draft, lines: { ...draft.lines, taxes: [...own, ...next] } };
}

/**
 * The draft after a change, with the money worked out again. A draft the package refuses is returned as typed, with the
 * refusal beside it, so the form can say what is wrong without losing what was typed.
 */
export function recalculate(
  draft: CatalogDraft,
  context: CalcContext,
): {
  readonly draft: CatalogDraft;
  readonly refusal?: { readonly code: string; readonly row: number | null };
} {
  const followed = followItemTax(draft, context);
  const result = compute(followed, context);
  if (!result.ok)
    return {
      draft: followed,
      refusal: { code: result.code, row: result.row },
    };
  return { draft: applyComputed(followed, result.computed, context) };
}
