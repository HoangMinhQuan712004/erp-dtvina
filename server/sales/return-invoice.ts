import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { lineField, readItems, type Row } from './shared.js';
import { refuseInvoice } from './invoice-errors.js';

/**
 * The sales invoice that takes goods back or lowers a price (docs/design/ban-hang-fields/dot-4-tra-hang.md 1, 2.2, 5.2). It is the
 * invoice of Kế toán with `isReturn` and `returnAgainst` (the rules that hold the quantity and the price to the invoice it returns, the
 * money and the entries are those of `accounting/invoice-rules.ts` and `invoice-build.ts`); this file adds what Bán hàng knows:
 *
 * - `returnKind`: `goods` (the rows come back, and with `updateStock` the warehouse takes them back at the cost they left at) or
 *   `discount` (a reduction of price: no goods, the row is held to what it is worth).
 * - the links to the order and the delivery note of the row it returns, so that what the order and the note count as billed goes down
 *   (`updateOrderInvoiced`, status_updater.py);
 * - the electronic invoice it adjusts (`einvoiceKind = adjustment`, TT91/2026 Điều 10 khoản 1);
 * - "Đã trả" on the rows and the share returned of the invoice (`writeReturnedOfInvoices`).
 */

const EPSILON = 1e-6;

export const RETURN_KINDS = ['goods', 'discount'] as const;
export type ReturnKind = (typeof RETURN_KINDS)[number];

/** The kind a return is: anything but `discount` brings goods back. */
export const returnKindOf = (
  header: Readonly<Record<string, unknown>>,
): ReturnKind =>
  text(header.returnKind) === 'discount' ? 'discount' : 'goods';

/**
 * Before the invoice is checked: names, on each row, the row of the invoice it returns; copies the order and the delivery note that row
 * names (goods only); and fills the kind, the electronic invoice it adjusts and what taking the goods back asks. Changes `header` and
 * the rows in place and answers the head values it set. An invoice that cannot be found is left to the rules of Kế toán, which refuse it.
 */
export async function fillSalesReturn(
  tx: DatabaseConnection,
  header: Row,
  rows: Row[],
): Promise<Row> {
  const set: Row = {};
  const put = (name: string, value: unknown) => {
    header[name] = value;
    set[name] = value;
  };
  const againstId = text(header.returnAgainst);
  const original = againstId
    ? await tx.query
        .selectFrom('salesInvoices')
        .selectAll()
        .where('id', '=', againstId)
        .executeTakeFirst<Row>()
    : undefined;
  const kind = returnKindOf(header);
  put('returnKind', kind);
  if (!original) return set;
  const originalRows = await tx.query
    .selectFrom('salesInvoiceItems')
    .selectAll()
    .where('documentId', '=', String(original.id))
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  // A reduction of price brings nothing back and never takes the stock.
  if (kind === 'discount') put('updateStock', false);
  const taking = flag(header.updateStock);
  if (taking && !flag(original.updateStock))
    refuseInvoice(
      'SALES_RETURN_STOCK_OFF',
      'The invoice did not take the goods out of the warehouse: return them with a delivery note of return.',
      'updateStock',
    );
  const items = await readItems(
    tx,
    rows.map((row) => text(row.itemCode) ?? ''),
  );
  for (const row of rows) {
    const source = text(row.salesInvoiceItem);
    const match = originalRows.find((one) =>
      source
        ? String(one.id) === source
        : text(one.itemCode) === text(row.itemCode),
    );
    if (!match) continue;
    row.salesInvoiceItem = String(match.id);
    // A line taxed at its own rate gives that rate back, not the document's (ERPNext copies every field of the row).
    row.itemTaxTemplate =
      text(row.itemTaxTemplate) ?? text(match.itemTaxTemplate);
    if (kind === 'discount') {
      // Only the price changes: what the order and the note count as delivered and billed stays.
      row.salesOrder = null;
      row.soDetail = null;
      row.deliveryNote = null;
      row.dnDetail = null;
      continue;
    }
    // The goods that come back are the ones the row sold: the same order line and note line, so both count them back.
    row.soDetail = text(match.soDetail);
    row.salesOrder = text(match.salesOrder);
    row.dnDetail = text(match.dnDetail);
    row.deliveryNote = text(match.deliveryNote);
    if (taking && items.get(text(row.itemCode) ?? '')?.isStockItem) {
      row.warehouse = text(row.warehouse) ?? text(match.warehouse);
      row.batchNo = text(row.batchNo) ?? text(match.batchNo);
    }
  }
  if (!text(header.einvoiceKind)) put('einvoiceKind', 'adjustment');
  // The electronic invoice that is adjusted: the one the invoice it returns carries (TT91/2026 Điều 10 khoản 1 điểm b).
  if (!text(header.einvoiceRefNumber) && text(original.einvoiceNumber))
    put('einvoiceRefNumber', text(original.einvoiceNumber));
  if (!text(header.einvoiceRefSeries) && text(original.einvoiceSeries))
    put('einvoiceRefSeries', text(original.einvoiceSeries));
  if (!dateText(header.einvoiceRefDate)) {
    const issued = original.einvoiceIssuedAt
      ? dateText(original.einvoiceIssuedAt)
      : null;
    if (issued) put('einvoiceRefDate', issued);
  }
  if (
    header.updateOrderInvoiced === undefined ||
    header.updateOrderInvoiced === null
  )
    put('updateOrderInvoiced', true);
  return set;
}

/**
 * The rules of Bán hàng for a return invoice, on every save and every approval: a reduction of price is held to what the row it lowers is
 * still worth (the sum of what earlier returns and reductions took, and this one, is no more than the row's net amount).
 */
export async function checkSalesReturn(
  tx: DatabaseConnection,
  input: {
    readonly header: Row;
    readonly rows: readonly Row[];
    readonly id: string | null;
  },
): Promise<void> {
  const { header, rows, id } = input;
  if (returnKindOf(header) !== 'discount') return;
  const againstId = text(header.returnAgainst);
  if (!againstId) return;
  const originalRows = await tx.query
    .selectFrom('salesInvoiceItems')
    .selectAll()
    .where('documentId', '=', againstId)
    .execute<Row>();
  const worth = new Map(originalRows.map((row) => [String(row.id), row]));
  const taken = await takenOfInvoice(tx, againstId, id);
  for (const [index, row] of rows.entries()) {
    const key = text(row.salesInvoiceItem);
    const line = key ? worth.get(key) : undefined;
    if (!key || !line) continue;
    const value = -numberOf(row.netAmount);
    if (!(value > 0))
      refuseInvoice(
        'SALES_QTY',
        `Row ${index + 1}: the reduction must be above zero.`,
        lineField(index, 'rate'),
        { item: text(row.itemName) ?? '' },
      );
    const total = (taken.get(key) ?? 0) + value;
    taken.set(key, total);
    const left = roundTo(numberOf(line.netAmount) - (total - value), 6);
    if (total > numberOf(line.netAmount) + EPSILON)
      refuseInvoice(
        'SALES_RETURN_DISCOUNT_EXCEEDS',
        `${text(row.itemName) ?? ''}: the reduction is more than the ${Math.max(left, 0)} the row is still worth.`,
        lineField(index, 'rate'),
        { item: text(row.itemName) ?? '', remaining: Math.max(left, 0) },
      );
  }
}

/** What approved returns and reductions took of each row's net amount, by the row's id (`checkSalesReturn`'s rule). */
export async function takenOfInvoice(
  tx: DatabaseConnection,
  againstId: string,
  except: string | null = null,
): Promise<Map<string, number>> {
  const taken = new Map<string, number>();
  for (const row of await returnRowsOf(tx, againstId, except)) {
    const key = text(row.salesInvoiceItem);
    if (key) taken.set(key, (taken.get(key) ?? 0) - numberOf(row.netAmount));
  }
  return taken;
}

/** The rows of approved returns of an invoice (goods and reductions), not those of the invoice `except`. */
async function returnRowsOf(
  tx: DatabaseConnection,
  againstId: string,
  except: string | null,
  include: string | null = null,
): Promise<Row[]> {
  const heads = await tx.query
    .selectFrom('salesInvoices')
    .select(['id', 'status', 'returnKind'])
    .where('returnAgainst', '=', againstId)
    .where('isReturn', '=', true)
    .execute<Row>();
  const ids = heads
    .filter(
      (head) =>
        String(head.id) !== except &&
        (String(head.status) === 'approved' || String(head.id) === include),
    )
    .map((head) => String(head.id));
  if (!ids.length) return [];
  const kinds = new Map(
    heads.map((head) => [String(head.id), returnKindOf(head)]),
  );
  const rows = await tx.query
    .selectFrom('salesInvoiceItems')
    .select([
      'documentId',
      'salesInvoiceItem',
      'qty',
      'netAmount',
      'baseNetAmount',
    ])
    .where('documentId', 'in', ids)
    .execute<Row>();
  return rows.map((row) => ({
    ...row,
    returnKind: kinds.get(String(row.documentId)),
  }));
}

/**
 * "Đã trả" on the rows of the invoice returned (`returnedQty`, in the unit of the row, goods only) and how much of its money came back
 * (`progressReturned`, goods and reductions). Read again from the approved returns, so approving and cancelling are the same work.
 * `include` is a return being approved right now (its status may not be written yet), `exclude` one being cancelled.
 */
export async function writeReturnedOfInvoices(
  tx: DatabaseConnection,
  invoiceId: string,
  options: {
    readonly include?: string | null;
    readonly exclude?: string | null;
  } = {},
): Promise<void> {
  const lines = await tx.query
    .selectFrom('salesInvoiceItems')
    .select(['id', 'qty', 'baseNetAmount', 'returnedQty'])
    .where('documentId', '=', invoiceId)
    .execute<Row>();
  const back = await returnRowsOf(
    tx,
    invoiceId,
    options.exclude ?? null,
    options.include ?? null,
  );
  let amount = 0;
  let given = 0;
  for (const line of lines) {
    const mine = back.filter(
      (row) => String(row.salesInvoiceItem) === String(line.id),
    );
    const goods = roundTo(
      mine
        .filter((row) => row.returnKind === 'goods')
        .reduce((sum, row) => sum - numberOf(row.qty), 0),
      9,
    );
    if (Math.abs(goods - numberOf(line.returnedQty)) >= 1e-9)
      await tx.query
        .updateTable('salesInvoiceItems')
        .set({ returnedQty: goods })
        .where('id', '=', String(line.id))
        .execute();
    const value = numberOf(line.baseNetAmount);
    amount += value;
    given += Math.min(
      mine.reduce((sum, row) => sum - numberOf(row.baseNetAmount), 0),
      value,
    );
  }
  await tx.query
    .updateTable('salesInvoices')
    .set({
      progressReturned: amount > 0 ? roundTo((given / amount) * 100, 2) : 0,
    })
    .where('id', '=', invoiceId)
    .execute();
}
