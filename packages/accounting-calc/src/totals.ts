/**
 * Money and tax of an invoice, ported from ERPNext `controllers/taxes_and_totals.py` (`calculate_taxes_and_totals`).
 * The client's `public/js/controllers/taxes_and_totals.js` follows the same order; this one function serves both the
 * browser (live totals while typing) and the server (the figures that are saved), so they cannot drift apart.
 *
 * Order, as `_calculate` runs it (`tt:87-99`), then the discount and the advances:
 *  1. conversion rate, 2. item values (price list rate, margin, line discount, rate, amount, base columns),
 *  3. each item's tax map from its Item Tax Template, 4. reset the tax rows, 5. tax included in the price (net amount
 *  worked back from the gross), 6. net total, 7. taxes per item and per row (five charge types, item wise detail),
 *  8. rounding left by inclusive taxes, 9. grand total, rounded total, 10. additional discount (spread over the items,
 *  then everything from step 3 again), 11. advances and outstanding.
 *
 * Not ported, because erp2 has none of it: pricing rules, mapped discounts from other documents, shipping rules, POS
 * payments and change, loyalty points, net weight, regional round-off accounts, `dont_recompute_tax`, the template
 * validity check (`validate_item_tax_template`, the caller loads templates that are valid), consolidated invoices.
 * Each skipped place is named below where it would sit.
 */
import {
  type RoundingMethod,
  roundBasedOnSmallestCurrencyFraction,
  rounded,
  toNumber,
} from './rounding.ts';
import { rateDecimals } from './number-format.ts';
import {
  AccountingCalcError,
  type ApplyDiscountOn,
  type CalcOptions,
  type CalculatedItem,
  type CalculatedTax,
  type ChargeType,
  type InvoiceCalculation,
  type InvoiceInput,
  type InvoiceItemInput,
  type InvoiceTaxInput,
  type ItemTaxMap,
  type ItemWiseTaxDetail,
  type MarginType,
  NOT_APPLICABLE_TAX,
  type Precision,
  type TaxCategory,
} from './types.ts';

export const VND_PRECISION: Precision = { currency: 0, float: 3 };

interface Item {
  key: string;
  qty: number;
  rejectedQty: number;
  conversionFactor: number;
  stockQty: number;
  priceListRate: number;
  marginType: MarginType | null;
  marginRateOrAmount: number;
  rateWithMargin: number;
  discountPercentage: number;
  discountAmount: number;
  rate: number;
  amount: number;
  netRate: number;
  netAmount: number;
  distributedDiscountAmount: number;
  itemTaxAmount: number;
  basePriceListRate: number;
  baseRateWithMargin: number;
  baseRate: number;
  baseAmount: number;
  baseNetRate: number;
  baseNetAmount: number;
  itemTaxTemplate: string | null;
  itemTaxRate: ItemTaxMap;
  unroundedNetAmount: number | null;
  givenNoCharge: boolean;
}

interface Tax {
  idx: number;
  chargeType: ChargeType;
  rowId: number | null;
  accountHead: string;
  description: string;
  includedInPrintRate: boolean;
  rate: number | null;
  category: TaxCategory | null;
  addDeductTax: 'add' | 'deduct' | null;
  setByItemTaxTemplate: boolean;
  keepsRate: boolean;
  taxAmount: number;
  baseTaxAmount: number;
  taxAmountAfterDiscountAmount: number;
  baseTaxAmountAfterDiscountAmount: number;
  total: number;
  baseTotal: number;
  netAmount: number;
  baseNetAmount: number;
  // Working values of one pass.
  taxAmountForCurrentItem: number;
  grandTotalForCurrentItem: number;
  taxFractionForCurrentItem: number;
  grandTotalFractionForCurrentItem: number;
  inclusiveAmountPerQty: number;
  grandTotalAmountPerQty: number;
  runningTxnTaxTotal: number;
  runningBaseTaxTotal: number;
  runningTxnTaxableTotal: number;
  runningBaseTaxableTotal: number;
}

interface DetailRow {
  item: Item;
  itemIndex: number;
  tax: Tax;
  rate: number;
  amount: number;
  taxableAmount: number;
}

interface Doc {
  currency: string;
  conversionRate: number;
  totalQty: number;
  total: number;
  baseTotal: number;
  netTotal: number;
  baseNetTotal: number;
  totalTaxesAndCharges: number;
  baseTotalTaxesAndCharges: number;
  taxesAndChargesAdded: number;
  baseTaxesAndChargesAdded: number;
  taxesAndChargesDeducted: number;
  baseTaxesAndChargesDeducted: number;
  applyDiscountOn: ApplyDiscountOn;
  additionalDiscountPercentage: number;
  discountAmount: number;
  baseDiscountAmount: number;
  grandTotal: number;
  baseGrandTotal: number;
  roundingAdjustment: number;
  baseRoundingAdjustment: number;
  roundedTotal: number;
  baseRoundedTotal: number;
  totalAdvance: number;
  outstandingAmount: number;
  writeOffAmount: number;
  baseWriteOffAmount: number;
  paidAmount: number;
}

const isNotApplicable = (rate: unknown): boolean => rate === NOT_APPLICABLE_TAX;

/** `get_item_tax_map`: every tax row's own rate by account, then the template's rows win. */
export function getItemTaxMap(
  taxes: readonly Pick<
    InvoiceTaxInput,
    'accountHead' | 'rate' | 'setByItemTaxTemplate'
  >[],
  template: readonly {
    taxType: string;
    taxRate?: number | null;
    notApplicable?: boolean;
  }[] = [],
): ItemTaxMap {
  const map: ItemTaxMap = {};
  for (const tax of taxes) {
    if (tax.setByItemTaxTemplate) continue;
    map[tax.accountHead] = toNumber(tax.rate);
  }
  for (const row of template) {
    map[row.taxType] = row.notApplicable
      ? NOT_APPLICABLE_TAX
      : toNumber(row.taxRate);
  }
  return map;
}

class Calculator {
  private readonly precision: Precision;
  private readonly method: RoundingMethod;
  private readonly doc: Doc;
  private readonly items: Item[];
  private readonly taxes: Tax[];
  private readonly input: InvoiceInput;
  private readonly options: CalcOptions;
  private details: DetailRow[] = [];
  private discountAmountApplied = false;
  private grandTotalDiff = 0;
  private grandTotalForDistributingDiscount: number | undefined;
  private actualTaxDistribution = new Map<
    number,
    { netTotal: number; weightTotal: number; lastIdx: number }
  >();

  constructor(input: InvoiceInput, options: CalcOptions) {
    this.input = input;
    this.options = options;
    this.precision = options.precision ?? VND_PRECISION;
    this.method = options.roundingMethod ?? 'bankers';
    this.items = input.items.map((item, index) => this.startItem(item, index));
    this.taxes = (input.taxes ?? []).map((tax, index) =>
      this.startTax(tax, index),
    );
    const companyCurrency = input.companyCurrency ?? 'VND';
    this.doc = {
      currency: input.currency || companyCurrency,
      conversionRate: toNumber(input.conversionRate),
      totalQty: 0,
      total: 0,
      baseTotal: 0,
      netTotal: 0,
      baseNetTotal: 0,
      totalTaxesAndCharges: 0,
      baseTotalTaxesAndCharges: 0,
      taxesAndChargesAdded: 0,
      baseTaxesAndChargesAdded: 0,
      taxesAndChargesDeducted: 0,
      baseTaxesAndChargesDeducted: 0,
      applyDiscountOn: input.applyDiscountOn ?? 'grandTotal',
      additionalDiscountPercentage: toNumber(
        input.additionalDiscountPercentage,
      ),
      discountAmount: toNumber(input.discountAmount),
      baseDiscountAmount: 0,
      grandTotal: 0,
      baseGrandTotal: 0,
      roundingAdjustment: 0,
      baseRoundingAdjustment: 0,
      roundedTotal: 0,
      baseRoundedTotal: 0,
      totalAdvance: 0,
      outstandingAmount: 0,
      writeOffAmount: toNumber(input.writeOffAmount),
      baseWriteOffAmount: 0,
      // A sales invoice outside POS has no payment rows, so `calculate_paid_amount` (`tt:1269`) makes it 0.
      paidAmount: input.kind === 'sales' ? 0 : toNumber(input.paidAmount),
    };
  }

  // Rounding to a field's precision, `flt(value, precision)`.
  private c(value: number): number {
    return rounded(value, this.precision.currency, this.method);
  }
  /** Rounding to the precision of a `base_*` column: the company's currency, not the invoice's. */
  private cb(value: number): number {
    return rounded(value, this.precision.base ?? this.precision.currency, this.method);
  }
  /** A unit price: `rateDecimals`, never fewer than two, so it is not the rounding of an amount. */
  private p(value: number): number {
    return rounded(value, rateDecimals(this.precision.currency), this.method);
  }
  private f(value: number): number {
    return rounded(value, this.precision.float, this.method);
  }
  private r(value: number, precision: number): number {
    return rounded(value, precision, this.method);
  }

  private startItem(input: InvoiceItemInput, index: number): Item {
    return {
      key: input.key ?? String(index + 1),
      qty: toNumber(input.qty),
      rejectedQty: toNumber(input.rejectedQty),
      conversionFactor: toNumber(input.conversionFactor) || 1,
      stockQty: 0,
      priceListRate: toNumber(input.priceListRate),
      marginType: input.marginType ?? null,
      marginRateOrAmount: toNumber(input.marginRateOrAmount),
      rateWithMargin: 0,
      discountPercentage: toNumber(input.discountPercentage),
      discountAmount: toNumber(input.discountAmount),
      rate: toNumber(input.rate),
      // A price of 0 somebody gave is a price (#315); only a line that gives none takes the calculated one.
      givenNoCharge:
        input.rate !== undefined &&
        input.rate !== null &&
        toNumber(input.rate) === 0,
      amount: 0,
      netRate: 0,
      netAmount: 0,
      distributedDiscountAmount: 0,
      itemTaxAmount: 0,
      basePriceListRate: 0,
      baseRateWithMargin: 0,
      baseRate: 0,
      baseAmount: 0,
      baseNetRate: 0,
      baseNetAmount: 0,
      itemTaxTemplate: input.itemTaxTemplate ?? null,
      itemTaxRate: {},
      unroundedNetAmount: null,
    };
  }

  private startTax(input: InvoiceTaxInput, index: number): Tax {
    return {
      idx: index + 1,
      chargeType: input.chargeType,
      rowId: input.rowId ?? null,
      accountHead: input.accountHead,
      description: input.description ?? '',
      includedInPrintRate: Boolean(input.includedInPrintRate),
      rate: input.rate === undefined ? null : input.rate,
      category:
        this.input.kind === 'purchase' ? (input.category ?? 'total') : null,
      addDeductTax:
        this.input.kind === 'purchase' ? (input.addDeductTax ?? 'add') : null,
      setByItemTaxTemplate: Boolean(input.setByItemTaxTemplate),
      keepsRate: Boolean(input.keepsRate),
      taxAmount: toNumber(input.taxAmount),
      baseTaxAmount: 0,
      taxAmountAfterDiscountAmount: 0,
      baseTaxAmountAfterDiscountAmount: 0,
      total: 0,
      baseTotal: 0,
      netAmount: 0,
      baseNetAmount: 0,
      taxAmountForCurrentItem: 0,
      grandTotalForCurrentItem: 0,
      taxFractionForCurrentItem: 0,
      grandTotalFractionForCurrentItem: 0,
      inclusiveAmountPerQty: 0,
      grandTotalAmountPerQty: 0,
      runningTxnTaxTotal: 0,
      runningBaseTaxTotal: 0,
      runningTxnTaxableTotal: 0,
      runningBaseTaxableTotal: 0,
    };
  }

  /** `calculate` (`tt:48`). */
  run(): InvoiceCalculation {
    if (this.items.length > 0) {
      this.calculateDiscountedTotals();
      this.calculateTotalAdvance();
    }
    return this.result();
  }

  /** `calculate_discounted_totals` (`tt:72`). */
  private calculateDiscountedTotals(): void {
    this.discountAmountApplied = false;
    this.calculateAll();

    this.setDiscountAmount();
    this.applyDiscountAmount();

    // Cash or non trade discount on the grand total: taken off the total after the fact (`tt:79-85`).
    if (
      this.doc.applyDiscountOn === 'grandTotal' &&
      this.input.isCashOrNonTradeDiscount
    ) {
      this.doc.grandTotal -= this.doc.discountAmount;
      this.doc.baseGrandTotal -= this.doc.baseDiscountAmount;
      this.doc.roundingAdjustment = this.doc.baseRoundingAdjustment = 0;
      this.setRoundedTotal();
    }
  }

  /** `_calculate` (`tt:87`). Skipped: validate_item_tax_template, apply_mapped_additional_discount, net weight. */
  private calculateAll(): void {
    this.validateConversionRate();
    this.calculateItemValues();
    this.updateItemTaxMap();
    this.initializeTaxes();
    this.determineExclusiveRate();
    this.calculateNetTotal();
    this.calculateTaxes();
    this.adjustGrandTotalForInclusiveTax();
    this.calculateTotals();
  }

  /** `validate_conversion_rate` (`tt:195`) and `validate_conversion_rate` of the accounts controller. */
  private validateConversionRate(): void {
    const companyCurrency = this.input.companyCurrency ?? 'VND';
    if (!this.input.currency || this.input.currency === companyCurrency) {
      this.doc.currency = companyCurrency;
      this.doc.conversionRate = 1;
    } else if (!(toNumber(this.input.conversionRate) > 0)) {
      throw new AccountingCalcError(
        'CONVERSION_RATE_REQUIRED',
        `Exchange rate ${this.input.currency} to ${companyCurrency} is required.`,
      );
    } else {
      this.doc.conversionRate = toNumber(this.input.conversionRate);
    }
  }

  private billedQty(item: Item): number {
    if (!item.rejectedQty || !this.options.billsRejectedQuantity)
      return item.qty;
    return item.qty + item.rejectedQty;
  }

  private setBase(
    value: number,
    precision: number = this.precision.currency,
  ): number {
    return this.r(
      this.r(value, precision) * this.doc.conversionRate,
      this.precision.base ?? precision,
    );
  }

  /** `setBase` for a unit price column. */
  private setBaseRate(value: number): number {
    return this.r(
      this.p(value) * this.doc.conversionRate,
      rateDecimals(this.precision.base ?? this.precision.currency),
    );
  }

  /** `calculate_item_rate` (`tt:211`) without pricing rules. */
  private calculateItemRate(item: Item): void {
    if (!item.priceListRate) {
      item.marginType = null;
      item.marginRateOrAmount = 0;
      item.discountPercentage = 0;
      item.discountAmount = 0;
      item.rateWithMargin = 0;
      return;
    }

    item.rateWithMargin = this.rateWithMargin(item);
    if (item.discountPercentage > 0) {
      item.discountAmount = this.p(
        (item.rateWithMargin * item.discountPercentage) / 100.0,
      );
    }

    const calculatedRate = this.p(item.rateWithMargin - item.discountAmount);

    // No rate given: the calculated rate. A given 0 stays.
    if (!item.rate && !item.givenNoCharge) {
      item.rate = calculatedRate;
      return;
    }
    // Discount and margin are correct.
    if (item.rate === calculatedRate) return;

    // A typed 0 is a price nobody set, not a discount of everything (goods given away say 100%): it is kept as it
    // stands, so the paper is held back like any other with no price (#315).
    if (item.givenNoCharge) {
      item.rateWithMargin = item.priceListRate;
      item.discountAmount = 0;
      item.discountPercentage = 0;
      item.marginType = null;
      item.marginRateOrAmount = 0;
      return;
    }

    // The typed rate wins; reset the margin or the discount so they agree with it.
    if (item.rate > item.priceListRate) {
      item.marginType = 'amount';
      item.marginRateOrAmount = this.f(item.rate - item.priceListRate);
      item.rateWithMargin = item.rate;
      item.discountPercentage = 0;
      item.discountAmount = 0;
      return;
    }
    item.rateWithMargin = item.priceListRate;
    item.discountAmount = this.p(item.rateWithMargin - item.rate);
    item.discountPercentage = 0;
    item.marginType = null;
    item.marginRateOrAmount = 0;
  }

  /** `get_rate_with_margin` (`tt:1381`). */
  private rateWithMargin(item: Item): number {
    if (!item.marginType) return item.priceListRate;
    if (item.marginType === 'percentage') {
      return this.p(item.priceListRate * (1 + item.marginRateOrAmount / 100.0));
    }
    return this.p(item.priceListRate + item.marginRateOrAmount);
  }

  /** `calculate_item_values` (`tt:260`). */
  private calculateItemValues(): void {
    if (this.discountAmountApplied) return;
    for (const item of this.items) {
      // round_floats_in(item, except conversion_factor)
      item.qty = this.f(item.qty);
      item.rejectedQty = this.f(item.rejectedQty);
      item.priceListRate = this.p(item.priceListRate);
      item.marginRateOrAmount = this.f(item.marginRateOrAmount);
      item.discountPercentage = this.f(item.discountPercentage);
      item.discountAmount = this.p(item.discountAmount);
      item.rate = this.p(item.rate);

      this.calculateItemRate(item);

      item.netRate = item.rate;
      if (!item.qty && this.input.isReturn) {
        item.amount = this.c(-1 * item.rate);
      } else if (!item.qty && this.input.isDebitNote) {
        item.amount = this.c(item.rate);
      } else {
        item.amount = this.c(item.rate * this.billedQty(item));
      }
      item.netAmount = item.amount;
      // Not part of ERPNext's calculation but of the controller's `set_qty_as_per_stock_uom`, which does not round.
      item.stockQty = item.qty * item.conversionFactor;

      item.basePriceListRate = this.setBaseRate(item.priceListRate);
      item.baseRateWithMargin = this.setBaseRate(item.rateWithMargin);
      item.baseRate = this.setBaseRate(item.rate);
      item.baseNetRate = this.setBaseRate(item.netRate);
      item.baseAmount = this.setBase(item.amount);
      item.baseNetAmount = this.setBase(item.netAmount);
      item.itemTaxAmount = 0;
    }
  }

  /** `update_item_tax_map` (`tt:187`). */
  private updateItemTaxMap(): void {
    for (const item of this.items) {
      const template = item.itemTaxTemplate
        ? (this.input.itemTaxTemplates?.[item.itemTaxTemplate] ?? [])
        : [];
      item.itemTaxRate = getItemTaxMap(this.taxes, template);
    }
  }

  /** `initialize_taxes` (`tt:346`) with `validate_taxes_and_charges` and `validate_inclusive_tax` (svc/taxes.py). */
  private initializeTaxes(): void {
    this.details = [];
    for (const tax of this.taxes) {
      tax.runningTxnTaxTotal = 0;
      tax.runningBaseTaxTotal = 0;
      tax.runningTxnTaxableTotal = 0;
      tax.runningBaseTaxableTotal = 0;
    }
    for (const tax of this.taxes) {
      if (!this.discountAmountApplied) {
        this.validateTaxRow(tax);
        this.validateInclusiveTax(tax);
      }
      tax.netAmount = 0;
      tax.total = 0;
      tax.taxAmountAfterDiscountAmount = 0;
      tax.taxAmountForCurrentItem = 0;
      tax.grandTotalForCurrentItem = 0;
      tax.taxFractionForCurrentItem = 0;
      tax.grandTotalFractionForCurrentItem = 0;
      if (
        tax.chargeType !== 'actual' &&
        !(
          this.discountAmountApplied &&
          this.doc.applyDiscountOn === 'grandTotal'
        )
      ) {
        tax.taxAmount = 0;
      }
      // round_floats_in(tax): an `actual` row's rate, emptied by the validation above, becomes 0.
      tax.rate = this.f(toNumber(tax.rate));
      tax.taxAmount = this.c(tax.taxAmount);
    }
  }

  /** svc/taxes.py `validate_taxes_and_charges` (line 286). */
  private validateTaxRow(tax: Tax): void {
    const { chargeType, rowId, idx } = tax;
    if ((chargeType === 'actual' || chargeType === 'onNetTotal') && rowId) {
      throw new AccountingCalcError(
        'TAX_ROW_REFERENCE_NOT_ALLOWED',
        `Row ${idx}: a row can refer to another only for "previous row amount" or "previous row total".`,
        idx,
      );
    }
    if (
      chargeType === 'onPreviousRowAmount' ||
      chargeType === 'onPreviousRowTotal'
    ) {
      if (idx === 1) {
        throw new AccountingCalcError(
          'TAX_ROW_REFERENCE_FIRST_ROW',
          'The first tax row cannot be calculated on a previous row.',
          idx,
        );
      }
      if (!rowId) {
        throw new AccountingCalcError(
          'TAX_ROW_REFERENCE_MISSING',
          `Row ${idx}: specify the row it refers to.`,
          idx,
        );
      }
      if (rowId >= idx) {
        throw new AccountingCalcError(
          'TAX_ROW_REFERENCE_FORWARD',
          `Row ${idx}: cannot refer to row ${rowId} or later.`,
          idx,
        );
      }
    }
    if (chargeType === 'actual' && !tax.keepsRate) tax.rate = null;
  }

  /** svc/taxes.py `validate_inclusive_tax` (line 345). */
  private validateInclusiveTax(tax: Tax): void {
    if (!tax.includedInPrintRate) return;
    const fail = (code: string, message: string) => {
      throw new AccountingCalcError(code, message, tax.idx);
    };
    if (tax.chargeType === 'actual') {
      fail(
        'INCLUSIVE_TAX_ACTUAL',
        `Row ${tax.idx}: an "actual" charge cannot be included in the item rate.`,
      );
    } else if (
      tax.chargeType === 'onPreviousRowAmount' &&
      !this.taxes[(tax.rowId ?? 0) - 1]?.includedInPrintRate
    ) {
      fail(
        'INCLUSIVE_TAX_PREVIOUS_ROW',
        `Row ${tax.idx}: row ${tax.rowId} must be included in the item rate too.`,
      );
    } else if (
      tax.chargeType === 'onPreviousRowTotal' &&
      !this.taxes
        .slice(0, tax.rowId ?? 0)
        .every((previous) => previous.includedInPrintRate)
    ) {
      fail(
        'INCLUSIVE_TAX_PREVIOUS_ROW',
        `Row ${tax.idx}: rows 1 to ${tax.rowId} must be included in the item rate too.`,
      );
    } else if (tax.category === 'valuation') {
      fail(
        'INCLUSIVE_TAX_VALUATION',
        `Row ${tax.idx}: a valuation charge cannot be included in the item rate.`,
      );
    }
  }

  /** `_get_tax_rate` (`tt:504`). */
  private taxRate(
    tax: Tax,
    map: ItemTaxMap,
  ): number | typeof NOT_APPLICABLE_TAX {
    if (tax.accountHead in map) {
      const rate = map[tax.accountHead];
      if (isNotApplicable(rate)) return NOT_APPLICABLE_TAX;
      return this.f(toNumber(rate));
    }
    return toNumber(tax.rate);
  }

  private mapKey(map: ItemTaxMap): string {
    return JSON.stringify(
      Object.entries(map).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
  }

  /** `get_current_tax_fraction` (`tt:469`): the tax of an item is `slope * net + intercept`. */
  private currentTaxFraction(
    tax: Tax,
    map: ItemTaxMap,
  ): [slope: number, intercept: number] {
    let slope = 0;
    let intercept = 0;
    if (tax.includedInPrintRate) {
      const rate = this.taxRate(tax, map);
      if (rate === NOT_APPLICABLE_TAX) return [slope, intercept];
      switch (tax.chargeType) {
        case 'onNetTotal':
          slope = rate / 100.0;
          break;
        case 'onPreviousRowAmount': {
          const row = this.taxes[(tax.rowId ?? 0) - 1];
          slope = (rate / 100.0) * row.taxFractionForCurrentItem;
          intercept = (rate / 100.0) * row.inclusiveAmountPerQty;
          break;
        }
        case 'onPreviousRowTotal': {
          const row = this.taxes[(tax.rowId ?? 0) - 1];
          slope = (rate / 100.0) * row.grandTotalFractionForCurrentItem;
          intercept = (rate / 100.0) * row.grandTotalAmountPerQty;
          break;
        }
        case 'onItemQuantity':
          intercept = rate;
          break;
        default:
          // `actual` cannot be inclusive (refused above); the custom charge types of ERPNext do not exist here.
          break;
      }
    }
    if (tax.addDeductTax === 'deduct') {
      slope *= -1.0;
      intercept *= -1.0;
    }
    return [slope, intercept];
  }

  /** `determine_exclusive_rate` (`tt:395`): net amount of an item whose price includes tax. */
  private determineExclusiveRate(): void {
    if (!this.taxes.some((tax) => tax.includedInPrintRate)) return;

    const netTotals = new Map<string, { unrounded: number; rounded: number }>();
    for (const item of this.items) {
      if (!this.discountAmountApplied) item.unroundedNetAmount = null;
      let totalTaxSlope = 0;
      let totalTaxIntercept = 0;
      this.taxes.forEach((tax, i) => {
        const [slope, interceptPerQty] = this.currentTaxFraction(
          tax,
          item.itemTaxRate,
        );
        tax.taxFractionForCurrentItem = slope;
        tax.inclusiveAmountPerQty = interceptPerQty;
        if (i === 0) {
          tax.grandTotalFractionForCurrentItem = 1 + slope;
          tax.grandTotalAmountPerQty = interceptPerQty;
        } else {
          const previous = this.taxes[i - 1];
          tax.grandTotalFractionForCurrentItem =
            previous.grandTotalFractionForCurrentItem + slope;
          tax.grandTotalAmountPerQty =
            previous.grandTotalAmountPerQty + interceptPerQty;
        }
        totalTaxSlope += slope;
        totalTaxIntercept += interceptPerQty * item.qty;
      });

      if (
        !this.discountAmountApplied &&
        item.qty &&
        (totalTaxSlope || totalTaxIntercept)
      ) {
        const amount = item.amount - totalTaxIntercept;
        item.unroundedNetAmount = amount / (1 + totalTaxSlope);
        item.netAmount = this.c(item.unroundedNetAmount);
        if (!this.options.roundRowWiseTax) {
          // Carry rounding between items with the same taxes, without mixing tax groups.
          const key = this.mapKey(item.itemTaxRate);
          let netTotal = netTotals.get(key);
          if (!netTotal) {
            netTotal = { unrounded: 0, rounded: 0 };
            netTotals.set(key, netTotal);
          }
          netTotal.unrounded += item.unroundedNetAmount;
          item.netAmount = this.c(
            this.c(netTotal.unrounded) - netTotal.rounded,
          );
          netTotal.rounded += item.netAmount;
        }
        item.netRate = this.p(item.netAmount / this.billedQty(item));
        item.discountPercentage = this.f(item.discountPercentage);
        item.baseNetRate = this.setBaseRate(item.netRate);
        item.baseNetAmount = this.setBase(item.netAmount);
      }
    }
  }

  /** `calculate_net_total` (`tt:513`). */
  private calculateNetTotal(): void {
    this.doc.totalQty = 0;
    this.doc.total = this.doc.baseTotal = 0;
    this.doc.netTotal = this.doc.baseNetTotal = 0;
    for (const item of this.items) {
      this.doc.total += item.amount;
      this.doc.totalQty += item.qty;
      this.doc.baseTotal += item.baseAmount;
      this.doc.netTotal += item.netAmount;
      this.doc.baseNetTotal += item.baseNetAmount;
    }
    this.doc.total = this.c(this.doc.total);
    this.doc.baseTotal = this.cb(this.doc.baseTotal);
    this.doc.netTotal = this.c(this.doc.netTotal);
    this.doc.baseNetTotal = this.cb(this.doc.baseNetTotal);
  }

  /** `set_actual_tax_distribution` (`tt:621`). */
  private setActualTaxDistribution(): void {
    this.actualTaxDistribution = new Map();
    for (const tax of this.taxes) {
      if (tax.chargeType !== 'actual') continue;
      let netTotal = 0;
      let weightTotal = 0;
      let lastIdx: number | null = null;
      this.items.forEach((item, n) => {
        const rate = this.taxRate(tax, item.itemTaxRate);
        if (rate !== NOT_APPLICABLE_TAX) {
          netTotal += item.netAmount;
          weightTotal += item.netAmount * rate;
          lastIdx = n;
        }
      });
      // No applicable item: the remainder stays on the last item.
      if (lastIdx === null) lastIdx = this.items.length - 1;
      this.actualTaxDistribution.set(tax.idx, {
        netTotal,
        // Zero (every item at 0%) leaves the split by net amount.
        weightTotal: tax.keepsRate ? weightTotal : 0,
        lastIdx,
      });
    }
  }

  /** `get_tax_amount_if_for_valuation_or_deduction` (`tt:709`). */
  private taxAmountForValuationOrDeduction(amount: number, tax: Tax): number {
    let result = amount;
    if (tax.category) {
      if (tax.category === 'valuation') result = 0;
      if (this.input.kind === 'purchase' && tax.addDeductTax === 'deduct') {
        result *= -1.0;
      }
    }
    return result;
  }

  private setCumulativeTotal(rowIdx: number, tax: Tax): void {
    const amount = this.taxAmountForValuationOrDeduction(
      tax.taxAmountAfterDiscountAmount,
      tax,
    );
    tax.total =
      rowIdx === 0
        ? this.c(this.doc.netTotal + amount)
        : this.c(this.taxes[rowIdx - 1].total + amount);
  }

  /** `get_current_tax_and_net_amount` (`tt:733`). */
  private currentTaxAndNetAmount(
    item: Item,
    itemIndex: number,
    tax: Tax,
  ): [netAmount: number, taxAmount: number] {
    const rate = this.taxRate(tax, item.itemTaxRate);
    let currentTaxAmount = 0;
    let currentNetAmount = 0;
    if (rate === NOT_APPLICABLE_TAX)
      return [currentNetAmount, currentTaxAmount];

    switch (tax.chargeType) {
      case 'actual': {
        currentNetAmount = item.netAmount;
        // The fixed amount is split in proportion to the net amounts it applies to.
        const actual = this.c(tax.taxAmount);
        const distribution = this.actualTaxDistribution.get(tax.idx)!;
        if (distribution.weightTotal) {
          currentTaxAmount =
            (item.netAmount * rate * actual) / distribution.weightTotal;
        } else if (distribution.netTotal) {
          currentTaxAmount = (item.netAmount * actual) / distribution.netTotal;
        } else if (itemIndex === distribution.lastIdx) {
          currentTaxAmount = actual;
        }
        break;
      }
      case 'onNetTotal':
        if (tax.accountHead in item.itemTaxRate)
          currentNetAmount = item.netAmount;
        // Unrounded net for inclusive taxes, to avoid rounding twice.
        if (tax.includedInPrintRate && item.unroundedNetAmount !== null) {
          currentTaxAmount = (rate / 100.0) * item.unroundedNetAmount;
        } else {
          currentTaxAmount = (rate / 100.0) * item.netAmount;
        }
        break;
      case 'onPreviousRowAmount':
        currentNetAmount =
          this.taxes[(tax.rowId ?? 0) - 1].taxAmountForCurrentItem;
        currentTaxAmount = (rate / 100.0) * currentNetAmount;
        break;
      case 'onPreviousRowTotal':
        currentNetAmount =
          this.taxes[(tax.rowId ?? 0) - 1].grandTotalForCurrentItem;
        currentTaxAmount = (rate / 100.0) * currentNetAmount;
        break;
      case 'onItemQuantity':
        // Not summed into the net amount: it is a currency field.
        currentTaxAmount = rate * item.qty;
        break;
      default:
        break;
    }

    this.setItemWiseTax(
      item,
      itemIndex,
      tax,
      rate,
      currentTaxAmount,
      currentNetAmount,
    );
    return [currentNetAmount, currentTaxAmount];
  }

  /** `set_item_wise_tax` (`tt:792`): error diffusion, so the details add up to the row's base amount. */
  private setItemWiseTax(
    item: Item,
    itemIndex: number,
    tax: Tax,
    rate: number,
    currentTaxAmount: number,
    currentNetAmount: number,
  ): void {
    const multiplier = tax.addDeductTax === 'deduct' ? -1 : 1;
    const cr = this.doc.conversionRate;
    tax.runningTxnTaxTotal += currentTaxAmount * multiplier;
    const newBaseTaxTotal = this.cb(this.c(tax.runningTxnTaxTotal) * cr);
    const amount = this.cb(newBaseTaxTotal - tax.runningBaseTaxTotal);
    tax.runningBaseTaxTotal = newBaseTaxTotal;

    let taxableAmount = 0;
    if (tax.chargeType !== 'onItemQuantity') {
      tax.runningTxnTaxableTotal += currentNetAmount * multiplier;
      const newBaseTaxableTotal = this.cb(
        this.c(tax.runningTxnTaxableTotal) * cr,
      );
      taxableAmount = this.cb(newBaseTaxableTotal - tax.runningBaseTaxableTotal);
      tax.runningBaseTaxableTotal = newBaseTaxableTotal;
    }
    this.details.push({ item, itemIndex, tax, rate, amount, taxableAmount });
  }

  /** `calculate_taxes` (`tt:538`). */
  private calculateTaxes(): void {
    this.grandTotalDiff = 0;
    if (this.taxes.length === 0) return;

    const actualTaxLeft = new Map<number, number>();
    for (const tax of this.taxes) {
      if (tax.chargeType === 'actual')
        actualTaxLeft.set(tax.idx, this.c(tax.taxAmount));
    }
    this.setActualTaxDistribution();

    this.items.forEach((item, n) => {
      this.taxes.forEach((tax, i) => {
        let [currentNetAmount, currentTaxAmount] = this.currentTaxAndNetAmount(
          item,
          n,
          tax,
        );
        if (this.options.roundRowWiseTax) {
          currentTaxAmount = this.c(currentTaxAmount);
          currentNetAmount = this.c(currentNetAmount);
        }

        // The rounding left of a fixed amount goes to the last item.
        if (tax.chargeType === 'actual') {
          actualTaxLeft.set(
            tax.idx,
            actualTaxLeft.get(tax.idx)! - currentTaxAmount,
          );
          if (n === this.actualTaxDistribution.get(tax.idx)!.lastIdx) {
            currentTaxAmount += actualTaxLeft.get(tax.idx)!;
          }
        }

        if (
          tax.chargeType !== 'actual' &&
          !(
            this.discountAmountApplied &&
            this.doc.applyDiscountOn === 'grandTotal'
          )
        ) {
          tax.taxAmount += currentTaxAmount;
          tax.netAmount += currentNetAmount;
        }

        // Used by "on previous row amount".
        tax.taxAmountForCurrentItem = currentTaxAmount;
        tax.taxAmountAfterDiscountAmount += currentTaxAmount;

        currentTaxAmount = this.taxAmountForValuationOrDeduction(
          currentTaxAmount,
          tax,
        );

        // Contribution of the item, the taxes before and this one: used by "on previous row total".
        tax.grandTotalForCurrentItem =
          i === 0
            ? item.netAmount + currentTaxAmount
            : this.taxes[i - 1].grandTotalForCurrentItem + currentTaxAmount;
      });
    });

    const applied = this.discountAmountApplied;
    if (
      this.doc.applyDiscountOn === 'grandTotal' &&
      (applied ||
        this.doc.discountAmount ||
        this.doc.additionalDiscountPercentage)
    ) {
      this.taxes.forEach((tax, i) => {
        if (applied) {
          tax.taxAmountAfterDiscountAmount = this.c(
            tax.taxAmountAfterDiscountAmount,
          );
        }
        this.setCumulativeTotal(i, tax);
      });
      const lastTotal = this.taxes[this.taxes.length - 1].total;
      if (!applied) {
        this.grandTotalForDistributingDiscount = lastTotal;
      } else {
        this.grandTotalDiff = this.c(
          (this.grandTotalForDistributingDiscount ?? 0) -
            this.doc.discountAmount -
            lastTotal,
        );
      }
    }

    this.taxes.forEach((tax, i) => {
      tax.taxAmount = this.c(tax.taxAmount);
      tax.netAmount = this.c(tax.netAmount);
      tax.taxAmountAfterDiscountAmount = this.c(
        tax.taxAmountAfterDiscountAmount,
      );
      tax.baseTaxAmount = this.setBase(tax.taxAmount);
      tax.baseTaxAmountAfterDiscountAmount = this.setBase(
        tax.taxAmountAfterDiscountAmount,
      );
      tax.baseNetAmount = this.setBase(tax.netAmount);
      this.setCumulativeTotal(i, tax);
      tax.baseTotal = this.setBase(tax.total);
    });

    this.adjustRoundingInItemWiseTaxDetails();
  }

  /** `adjust_rounding_in_item_wise_tax_details` (`tt:633`): the difference goes to the last detail row of each tax. */
  private adjustRoundingInItemWiseTaxDetails(): void {
    if (this.details.length === 0) return;
    const invalid: string[] = [];
    const total = new Map<Tax, number>();
    const last = new Map<Tax, number>();
    this.details.forEach((detail, index) => {
      if (detail.tax.chargeType === 'actual' && detail.rate === 0) return;
      total.set(
        detail.tax,
        (total.get(detail.tax) ?? 0) + (detail.amount || 0),
      );
      last.set(detail.tax, index);
    });
    for (const tax of this.taxes) {
      const lastIdx = last.get(tax);
      if (lastIdx === undefined) continue;
      const multiplier = tax.addDeductTax === 'deduct' ? -1 : 1;
      const expected = tax.baseTaxAmountAfterDiscountAmount * multiplier;
      const diff = rounded(expected - (total.get(tax) ?? 0), 5, this.method);
      // Zero-precision currencies (VND, JPY) may be off by one.
      if (Math.abs(diff) <= (this.precision.currency === 0 ? 1 : 0.5)) {
        const row = this.details[lastIdx];
        row.amount = rounded(row.amount + diff, 5, this.method);
      } else {
        invalid.push(`Row ${tax.idx} (difference ${diff})`);
      }
    }
    if (invalid.length > 0 && this.options.validate) {
      throw new AccountingCalcError(
        'ITEM_WISE_TAX_MISMATCH',
        `Item wise tax details do not match the taxes at: ${invalid.join(', ')}`,
      );
    }
  }

  /** `adjust_grand_total_for_inclusive_tax` (`tt:876`). */
  private adjustGrandTotalForInclusiveTax(): void {
    if (
      this.taxes.length === 0 ||
      !this.taxes.some((tax) => tax.includedInPrintRate)
    ) {
      return;
    }
    const lastTax = this.taxes[this.taxes.length - 1];
    let nonInclusive = 0;
    for (const tax of this.taxes) {
      if (!tax.includedInPrintRate) {
        nonInclusive += this.taxAmountForValuationOrDeduction(
          tax.taxAmountAfterDiscountAmount,
          tax,
        );
      }
    }
    let diff = this.doc.total + nonInclusive - this.c(lastTax.total);
    // `total` is always before the discount, the last row's total after it.
    if (this.discountAmountApplied && this.doc.discountAmount) {
      diff -= this.doc.discountAmount;
    }
    diff = this.c(diff);
    this.grandTotalDiff =
      diff && Math.abs(diff) <= 5.0 / 10 ** this.precision.currency ? diff : 0;
    if (
      this.grandTotalForDistributingDiscount !== undefined &&
      !this.discountAmountApplied
    ) {
      this.grandTotalForDistributingDiscount += this.grandTotalDiff;
    }
  }

  /** `calculate_totals` (`tt:908`). */
  private calculateTotals(): void {
    const doc = this.doc;
    const grandTotalDiff = this.grandTotalDiff;
    doc.grandTotal =
      this.taxes.length > 0
        ? this.taxes[this.taxes.length - 1].total + grandTotalDiff
        : doc.netTotal;
    doc.totalTaxesAndCharges =
      this.taxes.length > 0
        ? this.c(doc.grandTotal - doc.netTotal - grandTotalDiff)
        : 0;
    doc.baseTotalTaxesAndCharges = this.setBase(doc.totalTaxesAndCharges);

    if (this.input.kind === 'sales') {
      doc.baseGrandTotal = doc.totalTaxesAndCharges
        ? this.cb(doc.grandTotal * doc.conversionRate)
        : doc.baseNetTotal;
    } else {
      doc.taxesAndChargesAdded = doc.taxesAndChargesDeducted = 0;
      for (const tax of this.taxes) {
        if (tax.category === 'valuationAndTotal' || tax.category === 'total') {
          if (tax.addDeductTax === 'add')
            doc.taxesAndChargesAdded += tax.taxAmountAfterDiscountAmount;
          else doc.taxesAndChargesDeducted += tax.taxAmountAfterDiscountAmount;
        }
      }
      doc.taxesAndChargesAdded = this.c(doc.taxesAndChargesAdded);
      doc.taxesAndChargesDeducted = this.c(doc.taxesAndChargesDeducted);
      // Purchase invoices do not round this product (`flt(a * b)`), unlike sales.
      doc.baseGrandTotal =
        doc.taxesAndChargesAdded || doc.taxesAndChargesDeducted
          ? doc.grandTotal * doc.conversionRate
          : doc.baseNetTotal;
      doc.baseTaxesAndChargesAdded = this.setBase(doc.taxesAndChargesAdded);
      doc.baseTaxesAndChargesDeducted = this.setBase(
        doc.taxesAndChargesDeducted,
      );
    }
    doc.grandTotal = this.c(doc.grandTotal);
    doc.baseGrandTotal = this.cb(doc.baseGrandTotal);
    this.setRoundedTotal();
  }

  /** `set_rounded_total` (`tt:968`). */
  private setRoundedTotal(): void {
    const doc = this.doc;
    const disabled =
      this.input.disableRoundedTotal ??
      this.options.disableRoundedTotalDefault ??
      false;
    if (disabled) {
      doc.roundedTotal = 0;
      doc.roundingAdjustment = 0;
    } else {
      doc.roundedTotal = roundBasedOnSmallestCurrencyFraction(
        doc.grandTotal,
        this.options.smallestCurrencyFraction ?? 0,
        this.precision.currency,
        this.method,
      );
      doc.roundingAdjustment = this.c(doc.roundedTotal - doc.grandTotal);
    }
    doc.baseRoundingAdjustment = this.setBase(doc.roundingAdjustment);
    doc.baseRoundedTotal = this.setBase(doc.roundedTotal);
  }

  /** `set_discount_amount` (`tt:989`). */
  private setDiscountAmount(): void {
    const doc = this.doc;
    if (doc.additionalDiscountPercentage) {
      const base =
        doc.applyDiscountOn === 'netTotal' ? doc.netTotal : doc.grandTotal;
      doc.discountAmount = this.c(
        (base * doc.additionalDiscountPercentage) / 100,
      );
    }
    let discountAmount = doc.discountAmount || 0;
    const grandTotal = doc.grandTotal;
    if (this.input.isReturn && this.input.returnAgainst) {
      discountAmount += Math.abs(
        toNumber(this.input.previousReturnDiscountAmount),
      );
    }
    if (
      this.options.validate &&
      ((grandTotal >= 0 && discountAmount > grandTotal) ||
        (grandTotal < 0 && discountAmount < grandTotal) ||
        // A discount never adds to what is owed: its sign is the total's (a return writes both negative).
        (doc.discountAmount ?? 0) * (grandTotal < 0 ? -1 : 1) < 0)
    ) {
      throw new AccountingCalcError(
        'DISCOUNT_EXCEEDS_TOTAL',
        `The additional discount (${discountAmount}) cannot exceed the total before it (${grandTotal}).`,
      );
    }
  }

  /** `apply_discount_amount` (`tt:1034`): spread the discount over the items, then run everything again. */
  private applyDiscountAmount(): void {
    const doc = this.doc;
    if (!doc.discountAmount) {
      doc.baseDiscountAmount = 0;
      return;
    }
    doc.baseDiscountAmount = this.cb(doc.discountAmount * doc.conversionRate);

    if (
      doc.applyDiscountOn === 'grandTotal' &&
      this.input.isCashOrNonTradeDiscount
    ) {
      this.discountAmountApplied = true;
      return;
    }

    const totalForDiscountAmount = this.totalForDiscountAmount();
    const useUnroundedNet =
      doc.applyDiscountOn === 'grandTotal' &&
      !this.options.roundRowWiseTax &&
      this.taxes.some((tax) => tax.includedInPrintRate);
    if (!totalForDiscountAmount) return;

    const netTotals = new Map<string, { unrounded: number; rounded: number }>();
    for (const item of this.items) {
      const key = useUnroundedNet ? this.mapKey(item.itemTaxRate) : '';
      let netTotal = netTotals.get(key);
      if (!netTotal) {
        netTotal = { unrounded: 0, rounded: 0 };
        netTotals.set(key, netTotal);
      }
      const netAmount =
        useUnroundedNet && item.unroundedNetAmount !== null
          ? item.unroundedNetAmount
          : item.netAmount;
      const adjustedNetAmount =
        netAmount - (doc.discountAmount * netAmount) / totalForDiscountAmount;
      item.unroundedNetAmount = useUnroundedNet ? adjustedNetAmount : null;
      netTotal.unrounded += adjustedNetAmount;
      const distributedAmount = item.netAmount - this.c(adjustedNetAmount);
      item.netAmount = this.c(adjustedNetAmount);
      item.distributedDiscountAmount = this.c(distributedAmount);
      netTotal.rounded += item.netAmount;

      // Whatever the rounding left is added to this item and taken from its share of the discount.
      const roundingDifference = this.c(netTotal.unrounded - netTotal.rounded);
      if (roundingDifference) {
        item.netAmount = this.c(item.netAmount + roundingDifference);
        item.distributedDiscountAmount = this.c(
          distributedAmount - roundingDifference,
        );
        netTotal.rounded += roundingDifference;
      }

      const billedQty = this.billedQty(item);
      item.netRate = billedQty ? this.p(item.netAmount / billedQty) : 0;
      item.baseNetRate = this.setBaseRate(item.netRate);
      item.baseNetAmount = this.setBase(item.netAmount);
    }
    this.discountAmountApplied = true;
    this.calculateAll();
  }

  /** `get_total_for_discount_amount` (`tt:1099`). */
  private totalForDiscountAmount(): number {
    const doc = this.doc;
    if (doc.applyDiscountOn === 'netTotal' || this.taxes.length === 0)
      return doc.netTotal;

    let totalActualTax = 0;
    const byRow = new Map<
      number,
      { taxAmount: number; cumulativeTaxAmount: number }
    >();
    const update = (tax: Tax, taxAmount: number) => {
      let amount = taxAmount;
      if (tax.addDeductTax === 'deduct') amount *= -1;
      if (tax.category !== 'valuation') totalActualTax += amount;
      byRow.set(tax.idx, {
        taxAmount: amount,
        cumulativeTaxAmount: totalActualTax,
      });
    };
    for (const tax of this.taxes) {
      if (tax.chargeType === 'actual' || tax.chargeType === 'onItemQuantity') {
        update(tax, tax.taxAmount);
        continue;
      }
      if (!tax.rowId) continue;
      const base = byRow.get(tax.rowId);
      if (!base) continue;
      const baseTaxAmount =
        tax.chargeType === 'onPreviousRowAmount'
          ? base.taxAmount
          : base.cumulativeTaxAmount;
      update(tax, (baseTaxAmount * toNumber(tax.rate)) / 100);
    }
    return (
      (this.grandTotalForDistributingDiscount ?? doc.grandTotal) -
      totalActualTax
    );
  }

  /** `calculate_total_advance` (`tt:1153`), `calculate_outstanding_amount` (`tt:1202`) without POS. */
  private calculateTotalAdvance(): void {
    const doc = this.doc;
    let allocated = 0;
    for (const advance of this.input.advances ?? []) {
      allocated += this.c(toNumber(advance.allocatedAmount));
    }
    doc.totalAdvance = this.c(allocated);

    const grandTotal = doc.roundedTotal || doc.grandTotal;
    const partyCurrency = this.input.partyAccountCurrency ?? doc.currency;
    const sameCurrency = partyCurrency === doc.currency;
    const invoiceTotal = sameCurrency
      ? this.c(grandTotal - doc.writeOffAmount)
      : this.cb(grandTotal * doc.conversionRate) -
        this.setBase(doc.writeOffAmount);
    if (
      this.options.validate &&
      invoiceTotal > 0 &&
      doc.totalAdvance > invoiceTotal
    ) {
      throw new AccountingCalcError(
        'ADVANCE_EXCEEDS_TOTAL',
        `The advance (${doc.totalAdvance}) cannot be greater than ${invoiceTotal}.`,
      );
    }
    this.calculateOutstandingAmount();
  }

  private calculateOutstandingAmount(): void {
    const doc = this.doc;
    // A return that does not keep its own outstanding reduces the invoice it returns (`tt:1209`).
    if (
      this.input.isReturn &&
      this.input.returnAgainst &&
      !(this.input.updateOutstandingForSelf ?? true)
    ) {
      doc.outstandingAmount = 0;
      return;
    }
    doc.writeOffAmount = this.c(doc.writeOffAmount);
    doc.baseWriteOffAmount = this.setBase(doc.writeOffAmount);
    doc.totalAdvance = this.c(doc.totalAdvance);

    const grandTotal = doc.roundedTotal || doc.grandTotal;
    const baseGrandTotal = doc.baseRoundedTotal || doc.baseGrandTotal;
    const partyCurrency = this.input.partyAccountCurrency ?? doc.currency;
    const totalAmountToPay =
      partyCurrency === doc.currency
        ? this.c(grandTotal - doc.totalAdvance - doc.writeOffAmount)
        : this.c(
            this.c(baseGrandTotal) - doc.totalAdvance - doc.baseWriteOffAmount,
          );
    doc.paidAmount = this.c(doc.paidAmount);
    const paid =
      partyCurrency === doc.currency
        ? doc.paidAmount
        : this.setBase(doc.paidAmount);
    doc.outstandingAmount = this.c(totalAmountToPay - paid);
  }

  private result(): InvoiceCalculation {
    const doc = this.doc;
    const items: CalculatedItem[] = this.items.map((item) => ({
      key: item.key,
      qty: item.qty,
      stockQty: item.stockQty,
      conversionFactor: item.conversionFactor,
      priceListRate: item.priceListRate,
      marginType: item.marginType,
      marginRateOrAmount: item.marginRateOrAmount,
      rateWithMargin: item.rateWithMargin,
      discountPercentage: item.discountPercentage,
      discountAmount: item.discountAmount,
      rate: item.rate,
      amount: item.amount,
      netRate: item.netRate,
      netAmount: item.netAmount,
      distributedDiscountAmount: item.distributedDiscountAmount,
      itemTaxAmount: item.itemTaxAmount,
      basePriceListRate: item.basePriceListRate,
      baseRateWithMargin: item.baseRateWithMargin,
      baseRate: item.baseRate,
      baseAmount: item.baseAmount,
      baseNetRate: item.baseNetRate,
      baseNetAmount: item.baseNetAmount,
      itemTaxTemplate: item.itemTaxTemplate,
      itemTaxRate: { ...item.itemTaxRate },
    }));
    const taxes: CalculatedTax[] = this.taxes.map((tax) => ({
      chargeType: tax.chargeType,
      rowId: tax.rowId,
      accountHead: tax.accountHead,
      description: tax.description,
      includedInPrintRate: tax.includedInPrintRate,
      rate: tax.rate,
      category: tax.category,
      addDeductTax: tax.addDeductTax,
      taxAmount: tax.taxAmount,
      baseTaxAmount: tax.baseTaxAmount,
      taxAmountAfterDiscountAmount: tax.taxAmountAfterDiscountAmount,
      baseTaxAmountAfterDiscountAmount: tax.baseTaxAmountAfterDiscountAmount,
      total: tax.total,
      baseTotal: tax.baseTotal,
      netAmount: tax.netAmount,
      baseNetAmount: tax.baseNetAmount,
    }));
    const itemWiseTaxDetails: ItemWiseTaxDetail[] = this.details.map(
      (detail) => ({
        itemRow: detail.itemIndex + 1,
        taxRow: detail.tax.idx,
        itemKey: detail.item.key,
        rate: detail.rate,
        amount: detail.amount,
        taxableAmount: detail.taxableAmount,
      }),
    );
    return {
      currency: doc.currency,
      conversionRate: doc.conversionRate,
      totalQty: doc.totalQty,
      total: doc.total,
      baseTotal: doc.baseTotal,
      netTotal: doc.netTotal,
      baseNetTotal: doc.baseNetTotal,
      totalTaxesAndCharges: doc.totalTaxesAndCharges,
      baseTotalTaxesAndCharges: doc.baseTotalTaxesAndCharges,
      taxesAndChargesAdded: doc.taxesAndChargesAdded,
      baseTaxesAndChargesAdded: doc.baseTaxesAndChargesAdded,
      taxesAndChargesDeducted: doc.taxesAndChargesDeducted,
      baseTaxesAndChargesDeducted: doc.baseTaxesAndChargesDeducted,
      applyDiscountOn: doc.applyDiscountOn,
      additionalDiscountPercentage: doc.additionalDiscountPercentage,
      discountAmount: doc.discountAmount,
      baseDiscountAmount: doc.baseDiscountAmount,
      grandTotal: doc.grandTotal,
      baseGrandTotal: doc.baseGrandTotal,
      roundingAdjustment: doc.roundingAdjustment,
      baseRoundingAdjustment: doc.baseRoundingAdjustment,
      roundedTotal: doc.roundedTotal,
      baseRoundedTotal: doc.baseRoundedTotal,
      totalAdvance: doc.totalAdvance,
      outstandingAmount: doc.outstandingAmount,
      items,
      taxes,
      itemWiseTaxDetails,
    };
  }
}

/**
 * Money, taxes and totals of one invoice. Pure: the input is not changed, nothing is read from anywhere. Throws
 * `AccountingCalcError` for a tax row that refers to a wrong row, an inclusive tax that cannot be inclusive, a missing
 * exchange rate and, with `options.validate`, an additional discount or advance that is too large.
 */
export function calculateInvoice(
  input: InvoiceInput,
  options: CalcOptions = {},
): InvoiceCalculation {
  // A discount typed as money on a line is never negative: a price above the list is a margin, not a discount.
  if (options.validate)
    for (const [index, item] of input.items.entries())
      if (toNumber(item.discountAmount) < 0)
        throw new AccountingCalcError(
          'DISCOUNT_EXCEEDS_TOTAL',
          `The discount of row ${index + 1} is negative.`,
          index + 1,
        );
  return new Calculator(input, options).run();
}
