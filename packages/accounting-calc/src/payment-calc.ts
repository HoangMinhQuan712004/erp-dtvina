/** The three kinds of payment entry (`PAYMENT_KINDS` of the server). */
export type PaymentKind = 'receive' | 'pay' | 'internalTransfer';

/**
 * The amounts of a payment entry, pure (`payment_entry.py`: `set_amounts`, `apply_taxes`, `set_amounts_after_tax`,
 * `get_base_unallocated_amount`, `set_difference_amount`; docs/design/accounting-fields/so-va-thanh-toan.md 3.1, "Luật kiểm và tính
 * tự động"). One currency: every rate is 1 and the base amounts equal the amounts, which the database keeps in the columns of both.
 *
 * Differences from ERPNext, all in `.agents/rules/accounting.md` ("Chứng từ thanh toán"):
 * - The taxes are calculated before the amounts that read the included ones (ERPNext reads the tax amounts of the last save).
 * - There is no exchange gain or loss on a reference; on an internal transfer the part of the paid amount that is not received is
 *   the exchange row's amount (a bank charge in one currency).
 */

export class PaymentCalcError extends Error {
  constructor(
    readonly code:
      | 'TAX_ROW_REFERENCE_FIRST_ROW'
      | 'TAX_ROW_REFERENCE_FORWARD'
      | 'TAX_INCLUDED_ACTUAL',
    /** 1-based row of the taxes table. */
    readonly row: number,
  ) {
    super(code);
    this.name = 'PaymentCalcError';
  }
}

export interface CalcDeduction {
  readonly amount: number;
  readonly isExchangeGainLoss: boolean;
}

export interface CalcTax {
  readonly chargeType: string;
  readonly rowId: number | null;
  readonly rate: number;
  readonly taxAmount: number;
  readonly addDeductTax: 'add' | 'deduct';
  readonly includedInPaidAmount: boolean;
}

export interface PaymentCalcInput {
  readonly kind: PaymentKind;
  readonly hasParty: boolean;
  readonly paidAmount: number;
  /** Given for an internal transfer; the others receive what they pay (one currency). */
  readonly receivedAmount: number;
  /** The allocated amount of each reference row. */
  readonly allocated: readonly number[];
  readonly deductions: readonly CalcDeduction[];
  readonly taxes: readonly CalcTax[];
  /** Rounds to the precision of the company currency by the rounding method of Accounts Settings. */
  readonly round: (value: number) => number;
}

export interface CalcedTax {
  readonly taxAmount: number;
  readonly baseTaxAmount: number;
  readonly total: number;
  readonly baseTotal: number;
  readonly netAmount: number;
  readonly baseNetAmount: number;
  readonly rowId: number | null;
}

export interface PaymentCalcOutput {
  readonly receivedAmount: number;
  readonly basePaidAmount: number;
  readonly baseReceivedAmount: number;
  readonly totalAllocatedAmount: number;
  readonly baseTotalAllocatedAmount: number;
  readonly unallocatedAmount: number;
  /** What the paid and the received amounts differ by on an internal transfer: the amount of the exchange row (0: no row). */
  readonly exchangeGainLoss: number;
  readonly differenceAmount: number;
  readonly taxes: readonly CalcedTax[];
  readonly totalTaxesAndCharges: number;
  readonly baseTotalTaxesAndCharges: number;
  readonly paidAmountAfterTax: number;
  readonly basePaidAmountAfterTax: number;
  readonly receivedAmountAfterTax: number;
  readonly baseReceivedAmountAfterTax: number;
  /** The amount the taxes included in the paid amount add (signed), which the party and difference formulas take out. */
  readonly includedTaxes: number;
}

const sign = (tax: CalcTax): number => (tax.addDeductTax === 'deduct' ? -1 : 1);

/** `calculate_taxes`, `determine_exclusive_rate`, `get_current_tax_amount` (payment_entry.py:1690 to 1825). */
function calculateTaxes(
  input: PaymentCalcInput,
  paid: number,
): {
  readonly rows: readonly CalcedTax[];
  readonly afterTax: number;
  readonly total: number;
} {
  const { taxes, round } = input;
  taxes.forEach((tax, index) => {
    const row = index + 1;
    if (tax.chargeType === 'actual' && tax.includedInPaidAmount)
      throw new PaymentCalcError('TAX_INCLUDED_ACTUAL', row);
    if (
      tax.chargeType === 'onPreviousRowAmount' ||
      tax.chargeType === 'onPreviousRowTotal'
    ) {
      if (row === 1)
        throw new PaymentCalcError('TAX_ROW_REFERENCE_FIRST_ROW', row);
      if (tax.rowId !== null && tax.rowId >= row)
        throw new PaymentCalcError('TAX_ROW_REFERENCE_FORWARD', row);
    }
  });
  let afterTax = paid;
  if (taxes.some((tax) => tax.includedInPaidAmount)) {
    // `determine_exclusive_rate`: the paid amount is the net plus the included taxes.
    const fractions: { own: number; grand: number }[] = [];
    let cumulated = 0;
    taxes.forEach((tax, index) => {
      let own = 0;
      if (tax.includedInPaidAmount) {
        const rate = tax.rate / 100;
        const previous = tax.rowId === null ? index - 1 : tax.rowId - 1;
        if (tax.chargeType === 'onPaidAmount') own = rate;
        else if (tax.chargeType === 'onPreviousRowAmount')
          own = rate * (fractions[previous]?.own ?? 0);
        else if (tax.chargeType === 'onPreviousRowTotal')
          own = rate * (fractions[previous]?.grand ?? 0);
      }
      own *= sign(tax);
      fractions.push({
        own,
        grand: index === 0 ? 1 + own : fractions[index - 1].grand + own,
      });
      cumulated += own;
    });
    afterTax = paid / (1 + cumulated);
  }
  const rows: CalcedTax[] = [];
  let running = afterTax;
  let total = 0;
  const actualLeft = new Map<number, number>();
  taxes.forEach((tax, index) => {
    if (tax.chargeType === 'actual') actualLeft.set(index, round(tax.taxAmount));
  });
  taxes.forEach((tax, index) => {
    const row = index + 1;
    const previousRow = tax.rowId === null ? row - 1 : tax.rowId;
    let amount: number;
    if (tax.chargeType === 'actual') amount = round(tax.taxAmount);
    else if (tax.chargeType === 'onPaidAmount')
      amount = (tax.rate / 100) * afterTax;
    else if (tax.chargeType === 'onPreviousRowAmount')
      amount = (tax.rate / 100) * (rows[previousRow - 1]?.taxAmount ?? 0);
    else amount = (tax.rate / 100) * (rows[previousRow - 1]?.total ?? 0);
    amount = round(amount);
    const signed = amount * sign(tax);
    running = round(running + signed);
    total += signed;
    rows.push({
      taxAmount: amount,
      baseTaxAmount: amount,
      total: running,
      baseTotal: running,
      netAmount: round(amount - 0),
      baseNetAmount: round(amount - 0),
      rowId: tax.rowId,
    });
  });
  return {
    rows,
    afterTax: rows.length ? rows[rows.length - 1].baseTotal : afterTax,
    total: round(total),
  };
}

export function calculatePayment(input: PaymentCalcInput): PaymentCalcOutput {
  const { kind, round } = input;
  const transfer = kind === 'internalTransfer';
  const paid = round(input.paidAmount);
  const received = transfer ? round(input.receivedAmount) : paid;
  const taxed = calculateTaxes(input, paid);
  const basePaid = paid;
  const baseReceived = received;
  // `get_included_taxes`: the taxes inside the paid amount, Add counted up and Deduct down.
  const includedTaxes = round(
    input.taxes.reduce(
      (sum, tax, index) =>
        tax.includedInPaidAmount
          ? sum + taxed.rows[index].baseTaxAmount * sign(tax)
          : sum,
      0,
    ),
  );
  const allocatedSum = input.allocated.reduce((sum, value) => sum + value, 0);
  const totalAllocated = transfer ? 0 : round(Math.abs(allocatedSum));
  const baseTotalAllocated = totalAllocated;
  // `get_base_unallocated_amount`: what is left for the party once the references and the deductions are taken.
  const ordinary = input.deductions.reduce(
    (sum, row) => (row.isExchangeGainLoss ? sum : sum + row.amount),
    0,
  );
  let baseUnallocated = 0;
  if (input.hasParty && !transfer) {
    baseUnallocated =
      (kind === 'receive'
        ? basePaid + ordinary - baseTotalAllocated
        : baseReceived - ordinary - baseTotalAllocated) - includedTaxes;
  }
  const unallocated = transfer ? 0 : round(Math.max(0, baseUnallocated));
  // `set_exchange_gain_loss`: only an internal transfer can pay out more than it receives.
  const exchangeGainLoss = transfer
    ? round(basePaid - baseReceived - ordinary)
    : round(basePaid - baseReceived);
  // `get_unallocated_amount_rounding`.
  let rounding = round(baseUnallocated - unallocated);
  if (
    rounding < 0 &&
    totalAllocated > round(baseTotalAllocated + baseUnallocated)
  )
    rounding = 0;
  rounding = round(rounding * (kind === 'pay' ? -1 : 1));
  // `set_difference_amount`.
  const baseParty = baseTotalAllocated + unallocated;
  let difference: number;
  if (kind === 'receive') difference = baseParty - baseReceived + includedTaxes;
  else if (kind === 'pay') difference = basePaid - baseParty - includedTaxes;
  else difference = basePaid - baseReceived - includedTaxes;
  const deducted = input.deductions.reduce((sum, row) => sum + row.amount, 0);
  // The exchange row of an internal transfer is part of the deductions the form sums; the one the server adds is in `deductions`
  // already when this is called a second time, and is added by the caller before the first call's difference is read.
  difference = round(difference - deducted + rounding);
  const applicable = input.taxes.reduce(
    (sum, tax, index) =>
      tax.includedInPaidAmount
        ? sum
        : sum + taxed.rows[index].taxAmount * sign(tax),
    0,
  );
  return {
    receivedAmount: received,
    basePaidAmount: basePaid,
    baseReceivedAmount: baseReceived,
    totalAllocatedAmount: totalAllocated,
    baseTotalAllocatedAmount: baseTotalAllocated,
    unallocatedAmount: unallocated,
    exchangeGainLoss,
    differenceAmount: difference,
    taxes: taxed.rows,
    totalTaxesAndCharges: taxed.total,
    baseTotalTaxesAndCharges: taxed.total,
    paidAmountAfterTax: round(paid + applicable),
    basePaidAmountAfterTax: round(paid + applicable),
    receivedAmountAfterTax: round(received + applicable),
    baseReceivedAmountAfterTax: round(received + applicable),
    includedTaxes,
  };
}
