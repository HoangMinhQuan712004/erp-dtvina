import { amountOf } from './calc.js';
import type { Rule } from '../../catalogs/conditions.js';

/**
 * What the invoice's line tables need to know about a cell without drawing it: the unit a number is counted in, and whether a
 * read-only cell that "shows when it differs" has anything to say. Pure, so the tests can hold them
 * (`tests/client/accounting-invoice-places.test.ts`).
 */

export type LineTable = 'items' | 'taxes' | 'paymentSchedule' | 'advances';
export type CellUnit = 'money' | 'percent' | 'count' | 'number';

const ITEM_MONEY = new Set([
  'rate',
  'discountAmount',
  'priceListRate',
  'rateWithMargin',
  'netRate',
  'netAmount',
  'amount',
  'distributedDiscountAmount',
  'stockUomRate',
  'assetGrossValue',
  'assetValueAfterDepreciation',
  'customsValue',
  'importDutyAmount',
  'exciseAmount',
  'environmentTaxAmount',
  'importVatAmount',
]);

/** The unit a line cell is typed or read in; `undefined` for text, links and choices. */
export function cellUnit(
  table: LineTable,
  name: string,
  values: Readonly<Record<string, string>>,
): CellUnit | undefined {
  if (table === 'items') {
    if (ITEM_MONEY.has(name)) return 'money';
    if (
      [
        'discountPercentage',
        'importDutyRate',
        'exciseRate',
        'importVatRate',
      ].includes(name)
    )
      return 'percent';
    if (name === 'marginRateOrAmount')
      return values.marginType === 'percentage' ? 'percent' : 'money';
    if (name === 'qty' || name === 'conversionFactor' || name === 'stockQty')
      return 'number';
    return undefined;
  }
  if (table === 'taxes') {
    if (name === 'rate') return 'percent';
    if (
      name === 'taxAmount' ||
      name === 'total' ||
      name === 'netAmount' ||
      name === 'taxAmountAfterDiscountAmount'
    )
      return 'money';
    if (name === 'rowId') return 'count';
    return undefined;
  }
  if (table === 'paymentSchedule') {
    if (name === 'invoicePortion') return 'percent';
    if (name === 'discount')
      return values.discountType === 'amount' ? 'money' : 'percent';
    if (
      [
        'paymentAmount',
        'paidAmount',
        'outstanding',
        'discountedAmount',
      ].includes(name)
    )
      return 'money';
    if (['creditDays', 'creditMonths', 'discountValidity'].includes(name))
      return 'count';
    return undefined;
  }
  if (name === 'advanceAmount' || name === 'allocatedAmount') return 'money';
  return undefined;
}

const same = (a: string | undefined, b: string | undefined): boolean =>
  amountOf(a) === amountOf(b);

/**
 * Whether an item row's "chỉ đọc, hiện khi khác" cell is drawn: its value is there and differs from the cell it derives from
 * ("Đơn giá thuần" from "Đơn giá", the stock unit from the unit sold…). Reading a row, a value that equals its source adds
 * nothing and is left out (docs/design/accounting-ui.md, "mỗi thông tin một lần").
 */
export function itemDiffShown(
  name: string,
  values: Readonly<Record<string, string>>,
): boolean {
  const value = values[name] ?? '';
  if (!value.trim()) return false;
  switch (name) {
    case 'netRate':
      return !same(value, values.rate);
    case 'netAmount':
      return !same(value, values.amount);
    case 'priceListRate':
      return !same(value, values.rate) && amountOf(value) !== 0;
    case 'rateWithMargin':
      return amountOf(value) !== 0 && !same(value, values.priceListRate);
    case 'stockUom':
      return value !== (values.uom ?? '');
    case 'stockQty':
      return (
        amountOf(values.conversionFactor) !== 1 || value !== (values.qty ?? '')
      );
    case 'stockUomRate':
      return amountOf(value) !== 0 && !same(value, values.rate);
    case 'distributedDiscountAmount':
    case 'assetGrossValue':
    case 'assetValueAfterDepreciation':
      return amountOf(value) !== 0;
    default:
      return true;
  }
}

/** The "chỉ đọc, hiện khi khác" cells of a tax or schedule row: shown when they hold something. */
export function plainDiffShown(
  name: string,
  values: Readonly<Record<string, string>>,
): boolean {
  const value = values[name] ?? '';
  if (!value.trim() || value === 'false') return false;
  if (name === 'total' || name === 'taxAmountAfterDiscountAmount')
    return amountOf(value) !== 0 && !same(value, values.taxAmount);
  if (name === 'discountedAmount') return amountOf(value) !== 0;
  return true;
}

/** A `Rule` holds against a row and the invoice it belongs to. */
export type RowRule = Rule | undefined;
