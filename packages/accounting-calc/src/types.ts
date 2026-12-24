import type { RoundingMethod } from './rounding.ts';

/** `charge_type` of a tax row. Same keys as the accounting catalogs (`CHARGE_TYPES`). */
export type ChargeType =
  | 'actual'
  | 'onNetTotal'
  | 'onPreviousRowAmount'
  | 'onPreviousRowTotal'
  | 'onItemQuantity';

export type MarginType = 'percentage' | 'amount';
export type ApplyDiscountOn = 'grandTotal' | 'netTotal';
export type InvoiceKind = 'sales' | 'purchase';
export type TaxCategory = 'valuationAndTotal' | 'valuation' | 'total';

/** ERPNext's `NOT_APPLICABLE_TAX` ("N/A") in an item's tax map: this tax does not apply to the item. */
export const NOT_APPLICABLE_TAX = 'N/A';
/** Account → rate (or `N/A`) for one item. ERPNext's `item_tax_rate`. */
export type ItemTaxMap = Record<string, number | typeof NOT_APPLICABLE_TAX>;

/** One row of an Item Tax Template, already limited to the company's own accounts. */
export interface ItemTaxTemplateRow {
  /** The tax account (`tax_type`), the same key as `accountHead` of the invoice's tax rows. */
  readonly taxType: string;
  readonly taxRate?: number | null;
  readonly notApplicable?: boolean;
}

/** Precision of the two kinds of number ERPNext rounds: money (Currency fields) and everything else (Float, Percent). */
export interface Precision {
  /** System Settings → Currency Precision, else the number format's. VND is 0. */
  readonly currency: number;
  /** System Settings → Float Precision (quantities, rates, percents). ERPNext's default is 3. */
  readonly float: number;
  /**
   * The decimals of the company currency, which the `base_*` columns round to (`options: Company:company:default_currency`). Absent
   * means the same as `currency`: an invoice in the company's own currency.
   */
  readonly base?: number;
}

export interface CalcOptions {
  readonly precision?: Precision;
  /** Frappe's System Settings → Rounding Method. Default `bankers`, the reference site's setting. */
  readonly roundingMethod?: RoundingMethod;
  /** Currency `smallest_currency_fraction_value`; 0 or absent for VND. Used only by `rounded_total`. */
  readonly smallestCurrencyFraction?: number;
  /** Accounts Settings → `round_row_wise_tax` (default off). */
  readonly roundRowWiseTax?: boolean;
  /** Global Defaults → `disable_rounded_total`, used when the invoice does not say. */
  readonly disableRoundedTotalDefault?: boolean;
  /** Purchase invoices: bill the rejected quantity too (`bills_rejected_quantity`). */
  readonly billsRejectedQuantity?: boolean;
  /**
   * Raise the errors ERPNext raises only when saving: an additional discount above the total (`tt:1020`) and advances
   * above what is owed (`tt:1180`). Off for a live preview while the user types.
   */
  readonly validate?: boolean;
}

export interface InvoiceItemInput {
  /** Any id of the row; echoed in the item wise tax details. Defaults to the row number. */
  readonly key?: string;
  readonly qty: number;
  readonly rejectedQty?: number;
  /** Stock UOM per row UOM. Default 1. */
  readonly conversionFactor?: number;
  readonly priceListRate?: number;
  readonly marginType?: MarginType | null;
  readonly marginRateOrAmount?: number;
  readonly discountPercentage?: number;
  readonly discountAmount?: number;
  readonly rate?: number;
  /** Item Tax Template picked for the row; its rows come from `InvoiceInput.itemTaxTemplates`. */
  readonly itemTaxTemplate?: string | null;
}

export interface InvoiceTaxInput {
  readonly chargeType: ChargeType;
  /** 1-based number of the tax row this row refers to (`row_id`). */
  readonly rowId?: number | null;
  /** The tax account. It is the key of the item tax maps. */
  readonly accountHead: string;
  readonly description?: string;
  readonly includedInPrintRate?: boolean;
  /** Tax rate in percent; the amount per unit for `onItemQuantity`. Ignored for `actual`. */
  readonly rate?: number | null;
  /** The fixed amount of an `actual` row. */
  readonly taxAmount?: number;
  /**
   * An `actual` row that is the amount written on the supplier's paper for a tax of `rate`: the rate is kept (the reports
   * group by it) and the amount is split over the items by what each owes at its own rate, not by net amount alone.
   */
  readonly keepsRate?: boolean;
  /** Purchase only. Default `total`. */
  readonly category?: TaxCategory;
  /** Purchase only. Default `add`. */
  readonly addDeductTax?: 'add' | 'deduct';
  /** Rows added by an Item Tax Template carry their rate in the item's map only. */
  readonly setByItemTaxTemplate?: boolean;
}

export interface InvoiceAdvanceInput {
  readonly allocatedAmount: number;
}

export interface InvoiceInput {
  readonly kind: InvoiceKind;
  readonly items: readonly InvoiceItemInput[];
  readonly taxes?: readonly InvoiceTaxInput[];
  /** Item Tax Templates by id (rows already limited to the company's accounts). */
  readonly itemTaxTemplates?: Readonly<
    Record<string, readonly ItemTaxTemplateRow[]>
  >;
  /** Invoice currency; empty or the company currency means the rate is 1. */
  readonly currency?: string | null;
  readonly companyCurrency?: string;
  readonly conversionRate?: number;
  readonly isReturn?: boolean;
  readonly isDebitNote?: boolean;
  readonly returnAgainst?: string | null;
  readonly updateOutstandingForSelf?: boolean;
  readonly applyDiscountOn?: ApplyDiscountOn;
  readonly additionalDiscountPercentage?: number;
  readonly discountAmount?: number;
  /** Total of `discountAmount` over the submitted returns of `returnAgainst` (`tt:1006`); the caller loads it. */
  readonly previousReturnDiscountAmount?: number;
  readonly isCashOrNonTradeDiscount?: boolean;
  readonly disableRoundedTotal?: boolean;
  readonly advances?: readonly InvoiceAdvanceInput[];
  readonly writeOffAmount?: number;
  readonly paidAmount?: number;
  /** Currency of the receivable/payable account; default the invoice currency. */
  readonly partyAccountCurrency?: string;
}

export interface CalculatedItem {
  readonly key: string;
  readonly qty: number;
  readonly stockQty: number;
  readonly conversionFactor: number;
  readonly priceListRate: number;
  readonly marginType: MarginType | null;
  readonly marginRateOrAmount: number;
  readonly rateWithMargin: number;
  readonly discountPercentage: number;
  readonly discountAmount: number;
  readonly rate: number;
  readonly amount: number;
  readonly netRate: number;
  readonly netAmount: number;
  readonly distributedDiscountAmount: number;
  readonly itemTaxAmount: number;
  readonly basePriceListRate: number;
  readonly baseRateWithMargin: number;
  readonly baseRate: number;
  readonly baseAmount: number;
  readonly baseNetRate: number;
  readonly baseNetAmount: number;
  readonly itemTaxTemplate: string | null;
  /** Account → rate (or `N/A`) used for this row. */
  readonly itemTaxRate: ItemTaxMap;
}

export interface CalculatedTax {
  readonly chargeType: ChargeType;
  readonly rowId: number | null;
  readonly accountHead: string;
  readonly description: string;
  readonly includedInPrintRate: boolean;
  readonly rate: number | null;
  readonly category: TaxCategory | null;
  readonly addDeductTax: 'add' | 'deduct' | null;
  readonly taxAmount: number;
  readonly baseTaxAmount: number;
  readonly taxAmountAfterDiscountAmount: number;
  readonly baseTaxAmountAfterDiscountAmount: number;
  /** Running total up to and including this row. */
  readonly total: number;
  readonly baseTotal: number;
  /** The taxable amount of the row. */
  readonly netAmount: number;
  readonly baseNetAmount: number;
}

/** `item_wise_tax_detail`: how much of one tax row falls on one item row, in company currency. */
export interface ItemWiseTaxDetail {
  /** 1-based row numbers. */
  readonly itemRow: number;
  readonly taxRow: number;
  readonly itemKey: string;
  readonly rate: number;
  readonly amount: number;
  readonly taxableAmount: number;
}

export interface InvoiceTotals {
  readonly currency: string;
  readonly conversionRate: number;
  readonly totalQty: number;
  readonly total: number;
  readonly baseTotal: number;
  readonly netTotal: number;
  readonly baseNetTotal: number;
  readonly totalTaxesAndCharges: number;
  readonly baseTotalTaxesAndCharges: number;
  /** Purchase only. */
  readonly taxesAndChargesAdded: number;
  readonly baseTaxesAndChargesAdded: number;
  readonly taxesAndChargesDeducted: number;
  readonly baseTaxesAndChargesDeducted: number;
  readonly applyDiscountOn: ApplyDiscountOn;
  readonly additionalDiscountPercentage: number;
  readonly discountAmount: number;
  readonly baseDiscountAmount: number;
  readonly grandTotal: number;
  readonly baseGrandTotal: number;
  readonly roundingAdjustment: number;
  readonly baseRoundingAdjustment: number;
  readonly roundedTotal: number;
  readonly baseRoundedTotal: number;
  readonly totalAdvance: number;
  readonly outstandingAmount: number;
}

export interface InvoiceCalculation extends InvoiceTotals {
  readonly items: readonly CalculatedItem[];
  readonly taxes: readonly CalculatedTax[];
  readonly itemWiseTaxDetails: readonly ItemWiseTaxDetail[];
}

/** Why a calculation or schedule was refused. The text is for developers; the app shows its own message per `code`. */
export class AccountingCalcError extends Error {
  readonly code: string;
  readonly row: number | null;
  constructor(code: string, message: string, row: number | null = null) {
    super(message);
    this.name = 'AccountingCalcError';
    this.code = code;
    this.row = row;
  }
}
