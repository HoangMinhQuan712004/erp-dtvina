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
import { flag, outputVatAccount, text } from '../accounting/records.js';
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

/**
 * The rows of an item tax template as a document of this side reads them. The templates of a Vietnamese chart name both VAT
 * accounts; a document takes the one of its side only (the output VAT on a sale, the deductible VAT on a purchase), else
 * a line's 8 % would be charged twice. With Kế toán off nobody chooses an account and a template sits on the company's
 * deductible VAT account (`itemTaxTemplateRules`); on a sale that row stands for the output VAT.
 */
export async function itemTaxRowsOf(
  tx: DatabaseConnection,
  id: string,
  kind: 'purchase' | 'sales',
): Promise<ItemTaxTemplateRow[]> {
  const rows = [...((await readItemTaxTemplate(tx, id))?.rows ?? [])];
  const input = (await readCompany(tx)).importVatDeductibleAccount;
  const output = await outputVatAccount(tx);
  if (!input || !output) return rows;
  const [own, other] = kind === 'sales' ? [output, input] : [input, output];
  if (rows.some((row) => row.taxType === own))
    return rows.filter((row) => row.taxType !== other);
  if (kind === 'purchase') return rows;
  return rows.map((row) =>
    row.taxType === input ? { ...row, taxType: output } : row,
  );
}

/**
 * The tax rows of a document whose lines name their own item tax templates. As ERPNext does with "Add taxes from item tax
 * template" (accounts/services/taxes.py `append_taxes_from_item_tax_template`): an account a line's template names and the
 * document has no row for gets a row "on net total" at 0 %, so that line's own rate applies and the other lines pay
 * nothing. The rows added before are dropped first: they follow the lines as they are now.
 */
export async function withItemTaxRows(
  tx: DatabaseConnection,
  items: readonly Row[],
  sent: readonly Row[],
  template: () => Promise<Row[]>,
  kind: 'purchase' | 'sales' = 'purchase',
): Promise<Row[]> {
  const kept = sent.filter((row) => !flag(row.setByItemTaxTemplate));
  const taxes = kept.length
    ? kept.map((row) => ({ ...row }))
    : await template();
  if (!(await readSettings(tx)).addTaxesFromItemTaxTemplate) return taxes;
  // A purchase row without an account is on the deductible VAT account (`computeMoney`).
  const fallback =
    kind === 'purchase'
      ? (await readCompany(tx)).importVatDeductibleAccount
      : null;
  const accounts = new Set(
    taxes.map((row) => text(row.accountHead) ?? fallback),
  );
  const ids = new Set(items.map((row) => text(row.itemTaxTemplate)));
  for (const id of ids) {
    if (!id) continue;
    for (const row of await itemTaxRowsOf(tx, id, kind)) {
      const account = text(row.taxType);
      if (!account || row.notApplicable || accounts.has(account)) continue;
      accounts.add(account);
      taxes.push({
        // Only a purchase row says what it counts towards and which way.
        ...(kind === 'purchase'
          ? {
              category: 'total',
              addDeductTax: 'add',
              // "Được khấu trừ" is the person's choice; the row is made again, the choice stays (#285).
              vatDeductible: !sent.some(
                (old) =>
                  flag(old.setByItemTaxTemplate) &&
                  // With Kế toán off a stored row comes back without its account.
                  (text(old.accountHead) ?? account) === account &&
                  old.vatDeductible !== undefined &&
                  !flag(old.vatDeductible),
              ),
            }
          : {}),
        chargeType: 'onNetTotal',
        accountHead: account,
        description: 'Thuế GTGT',
        rate: 0,
        setByItemTaxTemplate: true,
      });
    }
  }
  return taxes;
}

export interface MoneyResult {
  readonly calc: InvoiceCalculation;
  /** The header's money columns, as both purchase documents store them. */
  readonly header: Row;
}

/** The money of a purchase document: the arithmetic of the purchase invoice (`@erp2/accounting-calc`). */
/** A discount typed as money lies between nothing and what it comes off (a return writes both negative). */
function checkDiscount(
  input: {
    readonly applyDiscountOn?: unknown;
    readonly additionalDiscountPercentage?: unknown;
    readonly discountAmount?: unknown;
  },
  calc: InvoiceCalculation,
): void {
  const typed = numberOf(input.discountAmount);
  if (!typed || numberOf(input.additionalDiscountPercentage)) return;
  const before =
    (text(input.applyDiscountOn) === 'netTotal'
      ? calc.netTotal
      : calc.grandTotal) + calc.discountAmount;
  if (
    typed * (before < 0 ? -1 : 1) < 0 ||
    Math.abs(typed) > Math.abs(before) + 1e-6
  )
    throw new DocumentError(
      'INVALID_VALUE',
      'discountAmount: outside nothing and the total before it',
      'discountAmount',
    );
}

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
    templates[id] = await itemTaxRowsOf(tx, id, input.kind ?? 'purchase');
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
  checkDiscount(input, calc);
  const taken = input.items.findIndex(
    (row) => numberOf(row.discountAmount) < 0,
  );
  if (taken >= 0)
    throw new DocumentError(
      'INVALID_VALUE',
      'discountAmount: outside nothing and the total before it',
      `lines.items.${taken}.discountAmount`,
    );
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
