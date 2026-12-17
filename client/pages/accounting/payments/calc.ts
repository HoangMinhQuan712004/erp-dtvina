import {
  calculatePayment,
  PaymentCalcError,
  rounded,
  VND_PRECISION,
  type CalcTax,
  type PaymentCalcKind,
  type RoundingMethod,
} from '@erp2/accounting-calc';

import {
  isBlankLine,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';

/**
 * The figures of a payment entry on the form (docs/design/accounting-fields/so-va-thanh-toan.md 3.1, "Luật kiểm và tính tự
 * động"): the package `@erp2/accounting-calc` is the code the server runs, so what the form shows is what is saved. This file
 * is the bridge: the form holds text, the package takes numbers.
 */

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

const set = (
  values: Record<string, string>,
  name: string,
  value: number,
): void => {
  values[name] = plain(value);
};

const filled = (rows: readonly LineDraft[] | undefined): LineDraft[] =>
  (rows ?? []).filter((row) => !isBlankLine(row));

/** Whether a row of the deductions is the one the screen keeps for what a transfer pays out and does not receive. */
export const isExchangeRow = (row: LineDraft): boolean =>
  row.values.isExchangeGainLoss === 'true';

export interface PaymentContext {
  readonly roundingMethod: RoundingMethod;
  /** The account and the cost centre a transfer's loss goes to (the company's bank charges account). */
  readonly bankChargesAccount: string;
  readonly costCenter: string;
  /** B17: the company's currency ("VND") and the digits of each currency of the books; left out, one currency (everything rounds as VND). */
  readonly companyCurrency?: string;
  readonly precisions?: Readonly<Record<string, number>>;
}

export interface Refusal {
  readonly code: string;
  readonly row: number | null;
}

export interface Recalculated {
  readonly draft: CatalogDraft;
  readonly refusal: Refusal | undefined;
}

const kindOf = (draft: CatalogDraft): PaymentCalcKind => {
  const type = draft.values.paymentType;
  return type === 'pay' || type === 'internalTransfer' ? type : 'receive';
};

/**
 * Works the figures out again for a draft: the received amount of a receipt or a payment follows the paid one, the exchange row
 * of a transfer follows what is paid out and not received, and the totals, the unallocated part, the difference, the taxes and
 * the amount in each currency follow. A refusal (a tax row that refers to itself) leaves the figures as typed.
 */
export function recalculate(
  draft: CatalogDraft,
  context: PaymentContext,
): Recalculated {
  const kind = kindOf(draft);
  const transfer = kind === 'internalTransfer';
  const round = (value: number) =>
    rounded(value, VND_PRECISION.currency, context.roundingMethod);
  const values: Record<string, string> = { ...draft.values };
  // B17 (`payment_entry.js`, `set_received_amount`): each account has a currency (the company's when the form has not read one) and a
  // rate to the company's. A receipt or a payment inside one currency receives what it pays; across two it receives the base amount over
  // the target rate. A form of the company's currency has both rates at 1 and works exactly as before.
  const company = context.companyCurrency ?? 'VND';
  const fromCurrency = values.paidFromAccountCurrency || company;
  const toCurrency = values.paidToAccountCurrency || company;
  const sourceRate =
    fromCurrency === company ? 1 : amountOf(values.sourceExchangeRate) || 1;
  const targetRate =
    toCurrency === company ? 1 : amountOf(values.targetExchangeRate) || 1;
  const roundIn = (code: string) => (value: number) =>
    code === company
      ? round(value)
      : rounded(value, context.precisions?.[code] ?? 2, context.roundingMethod);
  const paid = roundIn(fromCurrency)(amountOf(values.paidAmount));
  if (!transfer) {
    const receives =
      fromCurrency === toCurrency
        ? paid
        : roundIn(toCurrency)(round(paid * sourceRate) / targetRate);
    set(values, 'receivedAmount', receives);
  } else if (!values.receivedAmount && paid)
    set(
      values,
      'receivedAmount',
      fromCurrency === toCurrency
        ? paid
        : roundIn(toCurrency)(round(paid * sourceRate) / targetRate),
    );

  const references = filled(draft.lines.references);
  const taxes = filled(draft.lines.taxes);
  let deductions = filled(draft.lines.deductions);

  // The row of what a transfer pays out and does not receive (`set_exchange_gain_loss`): the company's bank charges.
  if (transfer) {
    const lost = round(paid - amountOf(values.receivedAmount));
    const others = deductions.filter((row) => !isExchangeRow(row));
    const ordinary = others.reduce(
      (sum, row) => sum + amountOf(row.values.amount),
      0,
    );
    const exchange = round(lost - ordinary);
    const kept = deductions.find(isExchangeRow);
    if (exchange > 0 && context.bankChargesAccount)
      deductions = [
        ...others,
        {
          key: kept?.key ?? 'exchange-row',
          values: {
            ...(kept?.values ?? {}),
            account: context.bankChargesAccount,
            costCenter: values.costCenter || context.costCenter,
            amount: plain(exchange),
            isExchangeGainLoss: 'true',
          },
        },
      ];
    else deductions = others;
  } else deductions = deductions.filter((row) => !isExchangeRow(row));

  let refusal: Refusal | undefined;
  let result: ReturnType<typeof calculatePayment>;
  const calcTaxes: CalcTax[] = taxes.map((row) => ({
    chargeType: row.values.chargeType || 'onPaidAmount',
    rowId: row.values.rowId ? Number(row.values.rowId) : null,
    rate: amountOf(row.values.rate),
    taxAmount: amountOf(row.values.taxAmount),
    addDeductTax: row.values.addDeductTax === 'deduct' ? 'deduct' : 'add',
    includedInPaidAmount: row.values.includedInPaidAmount === 'true',
  }));
  try {
    result = calculatePayment({
      kind,
      hasParty: Boolean(values.partyType && values.party),
      paidAmount: paid,
      receivedAmount: amountOf(values.receivedAmount),
      allocated: references.map((row) => amountOf(row.values.allocatedAmount)),
      deductions: deductions.map((row) => ({
        amount: amountOf(row.values.amount),
        isExchangeGainLoss: isExchangeRow(row),
      })),
      taxes: calcTaxes,
      round,
      sourceRate,
      targetRate,
      roundPaid: roundIn(fromCurrency),
      roundReceived: roundIn(toCurrency),
      roundParty: roundIn(
        kind === 'receive'
          ? fromCurrency
          : kind === 'pay'
            ? toCurrency
            : company,
      ),
    });
  } catch (error) {
    if (error instanceof PaymentCalcError) {
      refusal = { code: error.code, row: error.row - 1 };
      return { draft, refusal };
    }
    throw error;
  }

  set(values, 'basePaidAmount', result.basePaidAmount);
  set(values, 'baseReceivedAmount', result.baseReceivedAmount);
  set(values, 'totalAllocatedAmount', result.totalAllocatedAmount);
  set(values, 'baseTotalAllocatedAmount', result.baseTotalAllocatedAmount);
  set(values, 'unallocatedAmount', result.unallocatedAmount);
  set(values, 'differenceAmount', result.differenceAmount);
  set(values, 'totalTaxesAndCharges', result.totalTaxesAndCharges);
  set(values, 'baseTotalTaxesAndCharges', result.baseTotalTaxesAndCharges);
  set(values, 'paidAmountAfterTax', result.paidAmountAfterTax);
  set(values, 'basePaidAmountAfterTax', result.basePaidAmountAfterTax);
  set(values, 'receivedAmountAfterTax', result.receivedAmountAfterTax);
  set(values, 'baseReceivedAmountAfterTax', result.baseReceivedAmountAfterTax);
  // A rate that is not typed is 1 (the company's currency).
  for (const rate of ['sourceExchangeRate', 'targetExchangeRate'])
    if (!values[rate]) values[rate] = '1';

  const taxRows = taxes.map((row, index) => {
    const calculated = result.taxes[index];
    if (!calculated) return row;
    return {
      ...row,
      values: {
        ...row.values,
        taxAmount: plain(calculated.taxAmount),
        baseTaxAmount: plain(calculated.baseTaxAmount),
        total: plain(calculated.total),
        baseTotal: plain(calculated.baseTotal),
        netAmount: plain(calculated.netAmount),
        baseNetAmount: plain(calculated.baseNetAmount),
      },
    };
  });
  // The rows the person has not touched stay in their places; the worked rows replace the ones they came from.
  const merge = (
    all: readonly LineDraft[] | undefined,
    worked: readonly LineDraft[],
  ): LineDraft[] => {
    const byKey = new Map(worked.map((row) => [row.key, row]));
    const out = (all ?? []).map((row) => byKey.get(row.key) ?? row);
    for (const row of worked)
      if (!(all ?? []).some((item) => item.key === row.key)) out.push(row);
    return out.filter(
      (row) => worked.some((item) => item.key === row.key) || isBlankLine(row),
    );
  };
  return {
    draft: {
      values,
      lines: {
        ...draft.lines,
        deductions: merge(draft.lines.deductions, deductions),
        taxes: merge(draft.lines.taxes, taxRows),
      },
    },
    refusal,
  };
}

// ---- Allocation ---------------------------------------------------------------------------------------------------------

export interface Outstanding {
  readonly type: string;
  readonly id: string;
  readonly number: string;
  readonly dueDate: string | null;
  readonly total: number;
  readonly outstanding: number;
  readonly billNo: string;
  readonly account: string;
  readonly postingDate: string | null;
  /** What the debt is owed in (the company's currency when left out). */
  readonly currency?: string;
  /** A credit note (a return): its amount owed is negative and it is named as a return, not as a plain invoice. */
  readonly isReturn?: boolean;
}

/**
 * The amount to take for each of these documents, the oldest due first (`allocate_amount_to_references`, the branch of a
 * customer who pays or a supplier who is paid). As ERPNext does: what is paid less the deductions is spread over the
 * documents owed in turn, never more than each still owes; the returns (a negative amount owed) are taken only as far as
 * they make room, so that what is taken from the documents owed, less what is given back, is what is paid. A return takes
 * what it owes whole only when the documents owed are not enough to use the money.
 */
export function allocateOldestFirst(
  documents: readonly Outstanding[],
  amount: number,
  round: (value: number) => number = (value) => value,
  deductions = 0,
): Map<string, number> {
  const order = [...documents].sort((a, b) =>
    (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
  );
  const paid = round(amount - deductions);
  const owed = order.reduce(
    (sum, item) => (item.outstanding > 0 ? sum + item.outstanding : sum),
    0,
  );
  const returns = order.reduce(
    (sum, item) => (item.outstanding < 0 ? sum - item.outstanding : sum),
    0,
  );
  const giveBack = owed > paid ? Math.min(round(owed - paid), returns) : 0;
  let left = round(paid + giveBack);
  let leftBack = giveBack;
  const taken = new Map<string, number>();
  for (const document of order) {
    if (document.outstanding < 0) {
      const back = Math.min(leftBack, -document.outstanding);
      taken.set(document.id, back > 0 ? round(-back) : 0);
      leftBack = round(leftBack - back);
      continue;
    }
    const take = Math.max(0, Math.min(left, document.outstanding));
    taken.set(document.id, round(take));
    left = round(left - take);
  }
  return taken;
}

/** A row of the allocation table for a document still owed. */
export function referenceRow(
  document: Outstanding,
  allocated: number,
  paymentType: string,
  key: string,
): LineDraft {
  return {
    key,
    values: {
      referenceDoctype: document.type,
      referenceName: document.id,
      dueDate: document.dueDate ?? '',
      billNo: document.billNo,
      totalAmount: plain(document.total),
      outstandingAmount: plain(document.outstanding),
      allocatedAmount: plain(allocated),
      account: document.account,
      paymentType,
    },
  };
}

/** The nearest cause to tell a person when the package refuses (`PaymentCalcError`). */
export const REFUSAL_KEYS = [
  'TAX_ROW_REFERENCE_FIRST_ROW',
  'TAX_ROW_REFERENCE_FORWARD',
  'TAX_INCLUDED_ACTUAL',
] as const;
