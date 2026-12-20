import type { DatabaseConnection } from '@nocobase/db';
import {
  AccountingCalcError,
  calculateInvoice,
  type InvoiceCalculation,
  type InvoiceTaxInput,
  type ItemTaxTemplateRow,
} from '@erp2/accounting-calc';

import { readCompany } from '../accounting/company.js';
import {
  readItemTaxTemplate,
  readTaxTemplate,
} from '../accounting/invoice-store.js';
import { moneyInWords } from '../accounting/money-words.js';
import { numberOf, precisionOf } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import { readSettings } from '../accounting/settings.js';
import { DocumentError } from '../documents/values.js';

type Row = Record<string, unknown>;

const optional = (value: unknown): number | undefined =>
  value === null || value === undefined || value === ''
    ? undefined
    : numberOf(value);

/** The tax rows of a purchase taxes template, as a document's own tax lines. */
export async function templateTaxes(
  tx: DatabaseConnection,
  template: string | null,
  /** Bán hàng reads the sales taxes template with the same arithmetic (docs/design/ban-hang-fields/dot-1). */
  kind: 'purchase' | 'sales' = 'purchase',
): Promise<Row[]> {
  if (!template) return [];
  const found = await readTaxTemplate(
    tx,
    { kind } as Parameters<typeof readTaxTemplate>[1],
    template,
  );
  if (!found || !found.active)
    throw new DocumentError(
      'INVALID_VALUE',
      'The taxes template is not in use.',
      'taxesAndCharges',
    );
  const columns = [
    'category',
    'addDeductTax',
    'chargeType',
    'rowId',
    'includedInPrintRate',
    'accountHead',
    'costCenter',
    'description',
    'rate',
    'taxAmount',
    'vatDeductible',
  ];
  return found.rows.map((row) =>
    Object.fromEntries(
      columns
        .filter((name) => row[name] !== undefined && row[name] !== null)
        .map((name) => [name, row[name]]),
    ),
  );
}

export interface MoneyResult {
  readonly calc: InvoiceCalculation;
  /** The header's money columns, as both purchase documents store them. */
  readonly header: Row;
}

/** The money of a purchase document: the arithmetic of the purchase invoice (`@erp2/accounting-calc`). */
export async function computeMoney(
  tx: DatabaseConnection,
  input: {
    /** `sales` for the quotation and the sales order; the default is the purchase side. */
    readonly kind?: 'purchase' | 'sales';
    readonly currency: string;
    readonly conversionRate: number;
    readonly items: readonly Row[];
    readonly taxes: readonly Row[];
    readonly applyDiscountOn?: unknown;
    readonly additionalDiscountPercentage?: unknown;
    readonly discountAmount?: unknown;
  },
): Promise<MoneyResult> {
  const company = await readCompany(tx);
  const settings = await readSettings(tx);
  const templates: Record<string, readonly ItemTaxTemplateRow[]> = {};
  for (const row of input.items) {
    const id = text(row.itemTaxTemplate);
    if (!id || templates[id]) continue;
    const found = await readItemTaxTemplate(tx, id);
    if (found) templates[id] = found.rows;
  }
  let calc: InvoiceCalculation;
  try {
    calc = calculateInvoice(
      {
        kind: input.kind ?? 'purchase',
        items: input.items.map((row, index) => ({
          key: String(index + 1),
          qty: numberOf(row.qty),
          conversionFactor: numberOf(row.conversionFactor) || 1,
          priceListRate: optional(row.priceListRate),
          discountPercentage: optional(row.discountPercentage),
          discountAmount: optional(row.discountAmount),
          rate: optional(row.rate),
          itemTaxTemplate: text(row.itemTaxTemplate),
        })),
        taxes: input.taxes.map((row): InvoiceTaxInput => ({
          chargeType: (text(row.chargeType) ??
            'onNetTotal') as InvoiceTaxInput['chargeType'],
          rowId:
            row.rowId === null || row.rowId === undefined
              ? null
              : Number(row.rowId),
          accountHead:
            text(row.accountHead) ??
            (input.kind === 'sales'
              ? ''
              : (company.importVatDeductibleAccount ?? '')),
          description: text(row.description) ?? undefined,
          includedInPrintRate: row.includedInPrintRate === true,
          rate: optional(row.rate),
          taxAmount: optional(row.taxAmount),
          category: (text(row.category) ??
            'total') as InvoiceTaxInput['category'],
          addDeductTax: (text(row.addDeductTax) ?? 'add') as 'add' | 'deduct',
        })),
        itemTaxTemplates: templates,
        currency: input.currency,
        companyCurrency: company.defaultCurrency,
        conversionRate: input.conversionRate,
        applyDiscountOn:
          (text(input.applyDiscountOn) as 'grandTotal' | 'netTotal' | null) ??
          'grandTotal',
        additionalDiscountPercentage: numberOf(
          input.additionalDiscountPercentage,
        ),
        discountAmount: numberOf(input.discountAmount),
      },
      {
        precision: {
          currency: precisionOf(input.currency),
          base: precisionOf(company.defaultCurrency),
          float: 3,
        },
        roundingMethod: settings.roundingMethod,
        roundRowWiseTax: settings.roundRowWiseTax,
      },
    );
  } catch (error) {
    if (error instanceof AccountingCalcError)
      throw new DocumentError(
        'INVALID_VALUE',
        error.message,
        error.row === null ? undefined : `lines.items.${error.row - 1}.rate`,
      );
    throw error;
  }
  const printed = calc.roundedTotal || calc.grandTotal;
  const basePrinted = calc.baseRoundedTotal || calc.baseGrandTotal;
  return {
    calc,
    header: {
      totalQty: calc.totalQty,
      total: calc.total,
      baseTotal: calc.baseTotal,
      netTotal: calc.netTotal,
      baseNetTotal: calc.baseNetTotal,
      totalTaxesAndCharges: calc.totalTaxesAndCharges,
      baseTotalTaxesAndCharges: calc.baseTotalTaxesAndCharges,
      grandTotal: calc.grandTotal,
      baseGrandTotal: calc.baseGrandTotal,
      roundingAdjustment: calc.roundingAdjustment,
      baseRoundingAdjustment: calc.baseRoundingAdjustment,
      roundedTotal: calc.roundedTotal,
      baseRoundedTotal: calc.baseRoundedTotal,
      discountAmount: calc.discountAmount,
      baseDiscountAmount: calc.baseDiscountAmount,
      inWords: moneyInWords(Math.abs(printed), input.currency),
      baseInWords: moneyInWords(Math.abs(basePrinted), company.defaultCurrency),
    },
  };
}

/** A line's money columns from the calculation, by the position of the line. */
export function lineMoney(calc: InvoiceCalculation, index: number): Row {
  const item = calc.items[index];
  return {
    priceListRate: item.priceListRate,
    discountPercentage: item.discountPercentage,
    discountAmount: item.discountAmount,
    rate: item.rate,
    amount: item.amount,
    netRate: item.netRate,
    netAmount: item.netAmount,
    baseRate: item.baseRate,
    baseAmount: item.baseAmount,
    baseNetRate: item.baseNetRate,
    baseNetAmount: item.baseNetAmount,
  };
}
