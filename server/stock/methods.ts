import type { AccountingFramework } from '../accounting/framework.js';
import { stockError } from './errors.js';

/**
 * The valuation methods and the gate that says which an item may take (docs/design/kho-fields/k1-phuong-phap.md 1.2 and 4.10).
 * The names are the strings stored in `items.valuationMethod`, `companies.valuationMethod`, `stockSettings.valuationMethod` and
 * `stockLedgerEntries.valuationMethod`. There is no LIFO: neither circular lists it (k1-loi.md D4).
 */
export const VALUATION_METHODS = [
  'Specific Identification',
  'Moving Average',
  'Weighted Average (Period)',
  'FIFO',
  'Retail',
  'Standard Cost',
  'Book Rate',
] as const;
export type ValuationMethod = (typeof VALUATION_METHODS)[number];

/** What the application computes (K1a, K1b). `Specific Identification` is a valid name for a regime and refused as "not supported yet" (K1c). */
export const SUPPORTED_METHODS: readonly ValuationMethod[] = [
  'Specific Identification',
  'Moving Average',
  'Weighted Average (Period)',
  'FIFO',
  'Retail',
  'Standard Cost',
  'Book Rate',
];

/** The methods that leave an issue at a price the close of the period replaces (`period.ts`). */
export const PERIOD_METHODS: readonly ValuationMethod[] = [
  'Weighted Average (Period)',
  'Standard Cost',
  'Book Rate',
];

export const isValuationMethod = (value: unknown): value is ValuationMethod =>
  (VALUATION_METHODS as readonly unknown[]).includes(value);

/** How the company keeps its stock: every movement at once, or counted at the end of the period (TT133 Điều 22 khoản 12). */
export type InventoryMethod = 'perpetual' | 'periodic';
export const INVENTORY_METHODS: readonly InventoryMethod[] = ['perpetual', 'periodic'];

/** The kind of stock an item is, from the number of its stock account: 152, 153, 155, 156 (anything else is `other`). */
export type StockKind = 'material' | 'tools' | 'finished' | 'goods' | 'other';

export function stockKindOf(accountNumber: string | null | undefined): StockKind {
  const prefix = (accountNumber ?? '').trim().slice(0, 3);
  if (prefix === '152') return 'material';
  if (prefix === '153') return 'tools';
  if (prefix === '155') return 'finished';
  if (prefix === '156') return 'goods';
  return 'other';
}

/**
 * The methods the circular of the regime lets an item of this kind take, in the order of the table of 1.2:
 * - TT99: every method on every item (Book Rate on 152 and 155 only, where the circular names it);
 * - TT133: only on 152, 153, 155 and 156; Retail only on 156; Standard Cost never; Book Rate on 152 and 155.
 * A company that counts at the end of the period (`periodic`) loses Moving Average, Standard Cost and Book Rate (4.10).
 */
export function allowedMethods(
  framework: AccountingFramework,
  kind: StockKind,
  inventoryMethod: InventoryMethod = 'perpetual',
): readonly ValuationMethod[] {
  const named = kind !== 'other';
  const list: ValuationMethod[] = [];
  if (framework === 'tt99' || named) {
    list.push('Specific Identification');
    if (inventoryMethod === 'perpetual') list.push('Moving Average');
    list.push('Weighted Average (Period)', 'FIFO');
  }
  if (framework === 'tt99' || kind === 'goods') list.push('Retail');
  if (framework === 'tt99' && inventoryMethod === 'perpetual')
    list.push('Standard Cost');
  if (
    inventoryMethod === 'perpetual' &&
    (kind === 'material' || kind === 'finished')
  )
    list.push('Book Rate');
  return VALUATION_METHODS.filter((method) => list.includes(method));
}

/**
 * The refusal of a method: not one of the names, not allowed by the circular for this kind of stock, or allowed but not computed
 * yet. The first answers INVALID_ARGUMENT, the last FAILED_PRECONDITION (the name is right; the application cannot do it yet).
 */
export function assertMethodAllowed(
  method: string,
  context: {
    readonly framework: AccountingFramework;
    readonly kind: StockKind;
    readonly inventoryMethod: InventoryMethod;
    readonly field?: string;
  },
): asserts method is ValuationMethod {
  const field = context.field ?? 'valuationMethod';
  if (!isValuationMethod(method))
    throw stockError(
      'ACCOUNTING_STOCK_METHOD_INVALID',
      `${method} is not a valuation method.`,
      field,
      { method },
    );
  const allowed = allowedMethods(
    context.framework,
    context.kind,
    context.inventoryMethod,
  );
  if (!allowed.includes(method))
    throw stockError(
      'ACCOUNTING_STOCK_METHOD_INVALID',
      `${method} is not a method the circular allows for this kind of stock.`,
      field,
      { method, framework: context.framework, kind: context.kind },
    );
  if (!SUPPORTED_METHODS.includes(method))
    throw stockError(
      'ACCOUNTING_STOCK_METHOD_UNSUPPORTED',
      `${method} is not supported yet.`,
      field,
      { method },
    );
}
