import type { DatabaseConnection } from '@nocobase/db';

import { advanceRateBookingOf } from './advance-rate.js';
import { AccountingError } from './errors.js';
import { importCostOfRow } from './import-purchase.js';
import { INVOICE_SPECS } from './invoice-types.js';
import { numberOf, roundTo } from './posting-math.js';
import { text } from './records.js';

type Row = Record<string, unknown>;

const fail = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
): never => {
  throw new AccountingError(reason, message, field);
};

/**
 * The row of a purchase invoice a card is tied to and the purchase amount that row gives it: `set_purchase_doc_row_item`,
 * `get_linked_item` and `get_purchase_row_amount` (asset.py:297-350), then the check of `validate_asset_qty_with_purchase_doc` (:560): the
 * cards of the item already linked to the invoice (not cancelled, not this one) plus this one may not hold more units than the invoice
 * bought. `purchase_invoice_item` is a hidden field of ERPNext, filled here and never typed. A card from a split is not checked
 * (`flags.is_split_asset`). erp2 has no valuation rate, so the row's net rate stands where ERPNext tries `valuation_rate` second.
 */
export async function linkCardToPurchaseRow(input: {
  readonly tx: DatabaseConnection;
  readonly invoiceId: string;
  readonly itemId: string;
  readonly cardId: string | null;
  readonly isNew: boolean;
  readonly quantity: number;
  readonly netAmount: number;
  readonly precision: number;
  readonly chosenRow: string | null;
  readonly isSplit: boolean;
}): Promise<{ row: string | null; purchaseAmount: number }> {
  const { tx, invoiceId, itemId, cardId, quantity, netAmount, precision, chosenRow, isSplit } = input;
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .select([
      'id',
      'qty',
      'baseNetRate',
      'importDutyAmount',
      'exciseAmount',
      'environmentTaxAmount',
      'importVatAmount',
      'importVatDeductible',
    ])
    .where('documentId', '=', invoiceId)
    .where('itemCode', '=', itemId)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  const advanced = await advanceRateBookingOf(
    tx,
    INVOICE_SPECS.find((spec) => spec.kind === 'purchase')!,
    invoiceId,
  );
  /**
   * The cost of one unit of a row: its net rate, plus its share of the import taxes that are part of the cost and of what money
   * paid in advance at another rate moved (`advance-rate.ts`).
   */
  const unitCost = (row: Row): number =>
    numberOf(row.baseNetRate) +
    (numberOf(row.qty)
      ? (importCostOfRow(row) + (advanced?.shares.get(String(row.id)) ?? 0)) /
        numberOf(row.qty)
      : 0);
  const linked = await tx.query
    .selectFrom('assets')
    .select(['id', 'assetQuantity', 'purchaseInvoiceItem'])
    .where('purchaseInvoice', '=', invoiceId)
    .where('itemCode', '=', itemId)
    .where('status', '!=', 'cancelled')
    .execute<Row>();
  const others = linked.filter((card) => String(card.id) !== cardId);
  const bought = rows.reduce((sum, row) => sum + numberOf(row.qty), 0);
  const existing = others.reduce((sum, card) => sum + numberOf(card.assetQuantity), 0);
  if (!isSplit && existing + quantity > bought)
    fail(
      'ACCOUNTING_ASSET_PURCHASE_DOCUMENT_QTY',
      `Cannot create asset. You're trying to create ${quantity} asset(s) from Purchase Invoice ${invoiceId}. However, only ${bought} item(s) were purchased and ${existing} asset(s) already exist against it.`,
      'assetQuantity',
    );
  const same = (a: number, b: number): boolean => roundTo(a, precision) === roundTo(b, precision);
  const pick = (): Row | undefined => {
    if (chosenRow && (!input.isNew || isSplit)) {
      const kept = rows.find((row) => String(row.id) === chosenRow);
      if (kept) return kept;
    }
    const taken = (rowId: string): number =>
      others
        .filter((card) => text(card.purchaseInvoiceItem) === rowId)
        .reduce((sum, card) => sum + numberOf(card.assetQuantity), 0);
    const room = rows.filter(
      (row) => numberOf(row.qty) - taken(String(row.id)) >= quantity,
    );
    const named = room.find((row) => String(row.id) === chosenRow);
    if (named) return named;
    const priced = room.find((row) =>
      same(unitCost(row) * quantity, netAmount),
    );
    if (priced) return priced;
    return room.length === 1 ? room[0] : undefined;
  };
  const found = pick();
  if (!found) return { row: null, purchaseAmount: netAmount };
  const byRate = unitCost(found) * quantity;
  return {
    row: String(found.id),
    purchaseAmount: same(byRate, netAmount) ? netAmount : roundTo(byRate, precision),
  };
}
