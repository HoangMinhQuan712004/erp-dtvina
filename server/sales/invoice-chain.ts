import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../accounting/company-today.js';
import { bypassesOrderCheck } from '../accounting/credit-limit.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import { COUNTED_STATUSES } from '../process/declaration.js';
import { lockEntries } from '../process/progress.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { refuseInvoice, type SalesInvoiceWarning } from './invoice-errors.js';
import { invoiceRowsOf, stockQtyOf } from './invoice-progress.js';
import { checkSalesReturn, fillSalesReturn } from './return-invoice.js';
import { checkTaxAndLocation } from './tax-location.js';
import { lineField, readItems, type Row, type SalesDeps } from './shared.js';

/**
 * The chain from the order and the delivery note to the sales invoice (docs/design/ban-hang-fields/dot-3-hoa-don.md 1, 2, 4.3, 5, 6):
 * what a saved invoice takes from the order and the notes its lines name, and the rules an approval must pass. The functions read and
 * write plain rows, so the same code runs for a save, an approval and a test. Every rule was read from the ERPNext source
 * (`accounts/doctype/sales_invoice/sales_invoice.py`) and from the law, and says where:
 *
 * - `so_dn_required` (:965-987): an order, and for stock items a delivery note unless the invoice takes the goods out itself;
 * - `validate_delivery_note` (:1033-1044): an invoice that takes the goods out names no delivery note;
 * - `validate_closed_delivery_notes` (:904-916), `validate_delivery_note_rows_billed_by_invoice` (:918-938), `check_prev_docstatus`;
 * - `check_credit_limit` (:718-737): only an invoice with a line that has neither an order nor a note, or a customer whose limit is
 *   checked at the invoice;
 * - NĐ254/2026 Điều 8 khoản 2 điểm a (nd254-2026.txt:160-161): "Hóa đơn bán hàng là hóa đơn dành cho ... khai, tính thuế giá trị gia tăng
 *   theo phương pháp trực tiếp", so an invoice that does not split tax has no VAT line;
 * - NĐ254/2026 Điều 9 khoản 1 (nd254-2026.txt:182): "Thời điểm lập hóa đơn đối với bán hàng hóa ... là thời điểm chuyển giao quyền sở hữu
 *   ... không phân biệt đã thu được tiền hay chưa thu được tiền", and khoản 3 (:185): "Trường hợp giao hàng nhiều lần ... thì mỗi lần giao
 *   hàng hoặc bàn giao đều phải lập hóa đơn": an invoice made after the day the goods left is a warning, never a refusal (the law's fine
 *   is not in the sources: storage/legal-sources/ holds no text of it).
 */

/** The states an order is confirmed in when an invoice may name it. */
const ORDER_OPEN = ['approved', 'active', 'completed'];
const COUNTED = [...COUNTED_STATUSES];

/** What the server fills on the rows and the head, whatever the client sent. */
export const SERVER_HEAD = [
  'costOfGoods',
  'salesOrder',
  'deliveryNote',
] as const;
export const SERVER_ROW = ['incomingRate', 'deliveredQty'] as const;

const byId = async (
  tx: DatabaseConnection,
  table: string,
  ids: readonly string[],
): Promise<Map<string, Row>> => {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Map();
  const rows = await tx.query
    .selectFrom(table)
    .selectAll()
    .where('id', 'in', unique)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), row]));
};

/** The rows of the invoice that the chain concerns: not the ones of a return of goods or an opening balance. */
const isChained = (header: Row): boolean =>
  !flag(header.isReturn) && !flag(header.isOpening);

/** Whether the item of a row is kept in stock (a service line is no stock row). */
const stockedOf = (
  items: ReadonlyMap<string, { readonly isStockItem: boolean }>,
  row: Row,
): boolean =>
  Boolean(items.get(text(row.itemCode) ?? '')?.isStockItem) &&
  !flag(row.isFixedAsset);

/**
 * Before the invoice is checked and saved: takes the order, the note, the customer, the currency and the rate from the lines' sources,
 * and puts the goods of a stock invoice into its warehouse. Changes `header` and the rows in place and answers the head values it set.
 */
export async function fillSalesChain(
  tx: DatabaseConnection,
  deps: SalesDeps,
  header: Row,
  rows: Row[],
): Promise<Row> {
  const set: Row = {};
  const put = (name: string, value: unknown) => {
    header[name] = value;
    set[name] = value;
  };
  const closed = await deps.closed(tx);
  for (const row of rows) for (const name of SERVER_ROW) delete row[name];
  // A return names the row it returns first: the order and the note of that row go onto its row (dot 4, return-invoice.ts).
  if (flag(header.isReturn))
    for (const [name, value] of Object.entries(
      await fillSalesReturn(tx, header, rows),
    ))
      set[name] = value;

  const noteLines = await byId(
    tx,
    'deliveryNoteItems',
    rows.flatMap((row) => text(row.dnDetail) ?? []),
  );
  const notes = await byId(
    tx,
    'deliveryNotes',
    [...noteLines.values()].map((line) => String(line.documentId)),
  );
  for (const [index, row] of rows.entries()) {
    const id = text(row.dnDetail);
    if (!id) {
      row.deliveryNote = null;
      continue;
    }
    const line = noteLines.get(id);
    const note = line && notes.get(String(line.documentId));
    if (!line || !note)
      refuseInvoice(
        'SALES_INVOICE_LINE_MISMATCH',
        'The delivery note line of this row does not exist.',
        lineField(index, 'dnDetail'),
      );
    if (String(line.itemCode) !== String(row.itemCode))
      refuseInvoice(
        'SALES_INVOICE_LINE_MISMATCH',
        'The delivery note line is of another item.',
        lineField(index, 'itemCode'),
      );
    row.deliveryNote = String(note.id);
    // The note's line knows the order's: the invoice carries both, so the order counts it once (dot-3 2).
    row.soDetail = text(line.soDetail);
    row.salesOrder = text(line.againstSalesOrder);
  }
  const orderLines = await byId(
    tx,
    'salesOrderItems',
    rows.flatMap((row) => text(row.soDetail) ?? []),
  );
  for (const [index, row] of rows.entries()) {
    const id = text(row.soDetail);
    if (!id) {
      row.salesOrder = text(row.salesOrder) ?? null;
      continue;
    }
    const line = orderLines.get(id);
    if (!line)
      refuseInvoice(
        'SALES_INVOICE_LINE_MISMATCH',
        'The order line of this row does not exist.',
        lineField(index, 'soDetail'),
      );
    if (String(line.itemCode) !== String(row.itemCode))
      refuseInvoice(
        'SALES_INVOICE_LINE_MISMATCH',
        'The order line is of another item.',
        lineField(index, 'itemCode'),
      );
    row.salesOrder = String(line.documentId);
  }
  const orders = await byId(
    tx,
    'salesOrders',
    rows.flatMap((row) => text(row.salesOrder) ?? []),
  );

  // The customer, the currency and the rate are the sources': one invoice, one customer.
  const sources = [...notes.values(), ...orders.values()];
  const first = sources[0];
  if (first) {
    if (!text(header.customer)) put('customer', String(first.customer));
    if (!text(header.currency) && text(first.currency))
      put('currency', String(first.currency));
    if (
      !numberOf(header.conversionRate) &&
      numberOf(first.conversionRate) > 0 &&
      text(header.currency) === text(first.currency)
    )
      put('conversionRate', numberOf(first.conversionRate));
    for (const one of sources) {
      if (String(one.customer) !== String(header.customer))
        refuseInvoice(
          'SALES_ORDER_MISMATCH',
          'The order or the delivery note is of another customer.',
          'customer',
          { number: text(one.number) ?? '' },
        );
      if (
        text(one.currency) &&
        text(header.currency) &&
        String(one.currency) !== String(header.currency)
      )
        refuseInvoice(
          'SALES_ORDER_MISMATCH',
          'The currency must be the one of the order or the delivery note.',
          'currency',
          { number: text(one.number) ?? '' },
        );
    }
  }
  const orderIds = [
    ...new Set(rows.flatMap((row) => text(row.salesOrder) ?? [])),
  ];
  const noteIds = [
    ...new Set(rows.flatMap((row) => text(row.deliveryNote) ?? [])),
  ];
  put('salesOrder', orderIds.length === 1 ? orderIds[0] : null);
  put('deliveryNote', noteIds.length === 1 ? noteIds[0] : null);

  // Goods leave with the invoice only when the person says so (dot-3 4.3: unlike a purchase, an invoice is no receipt by default), and
  // with the warehouse switched off nothing leaves.
  if (header.updateStock === undefined || header.updateStock === null)
    put('updateStock', false);
  if (flag(header.updateStock) && closed.has('stock'))
    put('updateStock', false);
  // A return takes the goods back into the warehouse when it says so (the rows then carry a negative delivered quantity).
  const stocking = flag(header.updateStock);
  const items = await readItems(
    tx,
    rows.map((row) => text(row.itemCode) ?? ''),
  );
  for (const row of rows) {
    const qty = numberOf(row.qty);
    if (stocking && stockedOf(items, row)) {
      row.warehouse =
        text(row.warehouse) ??
        text(header.setWarehouse) ??
        items.get(String(row.itemCode))?.defaultWarehouse ??
        null;
      row.deliveredQty = qty;
    } else if (text(row.dnDetail)) {
      // status_updater: a note's line is delivered by the note; the invoice says how much of it that is (never more than it bills).
      const line = noteLines.get(String(row.dnDetail));
      row.deliveredQty = line ? Math.min(qty, numberOf(line.qty)) : null;
    } else row.deliveredQty = null;
  }
  return set;
}

/** Whether a tax row is a VAT line: its account is of the 3331 family, or it has no account yet (books off fill it with 33311). */
async function vatRowsOf(
  tx: DatabaseConnection,
  taxes: readonly Row[],
): Promise<number[]> {
  const accounts = await byId(
    tx,
    'accounts',
    taxes.flatMap((row) => text(row.accountHead) ?? []),
  );
  return taxes.flatMap((row, index) => {
    const account = accounts.get(text(row.accountHead) ?? '');
    const number = text(account?.accountNumber);
    const isVat = number ? number.startsWith('3331') : true;
    return isVat ? [index] : [];
  });
}

export interface ChainInput {
  readonly header: Row;
  readonly rows: readonly Row[];
  readonly taxes?: readonly Row[];
  /** The id of the invoice being saved or approved (its own rows are not "already billed"). */
  readonly id: string | null;
  /** Holds the role that may bill at another price than the order's (Thiết lập bán hàng, `overrideRateRole`). */
  readonly overrideRate: boolean;
}

/** The rules every save and every approval passes; answers the warnings and throws on a refusal. */
export async function checkSalesChain(
  tx: DatabaseConnection,
  deps: SalesDeps,
  input: ChainInput,
): Promise<SalesInvoiceWarning[]> {
  const { header, rows } = input;
  const warnings: SalesInvoiceWarning[] = [];

  // NĐ254/2026 Điều 8 khoản 2: an invoice that does not split tax has no VAT line, a return among them.
  if (text(header.taxMode) === 'plain' && input.taxes?.length) {
    const vat = await vatRowsOf(tx, input.taxes);
    if (vat.length)
      refuseInvoice(
        'SALES_TAX_NOT_ALLOWED',
        'This invoice does not show VAT: remove the VAT line.',
        `lines.taxes.${vat[0]}.accountHead`,
      );
  }
  // Bán hàng dot 6: the location is open on the invoice day; a plain invoice has a tax industry group on every line.
  await checkTaxAndLocation(tx, header, rows, await deps.closed(tx));
  if (flag(header.isReturn)) {
    await checkSalesReturn(tx, { header, rows, id: input.id });
    return warnings;
  }
  if (!isChained(header)) return warnings;

  const closed = await deps.closed(tx);
  const settings = await readSettingsGroup(tx, 'selling');
  const items = await readItems(
    tx,
    rows.map((row) => text(row.itemCode) ?? ''),
  );
  const noteLines = await byId(
    tx,
    'deliveryNoteItems',
    rows.flatMap((row) => text(row.dnDetail) ?? []),
  );
  const orderLines = await byId(
    tx,
    'salesOrderItems',
    rows.flatMap((row) => text(row.soDetail) ?? []),
  );
  const orders = await byId(
    tx,
    'salesOrders',
    rows.flatMap((row) => text(row.salesOrder) ?? []),
  );
  const notes = await byId(
    tx,
    'deliveryNotes',
    rows.flatMap((row) => text(row.deliveryNote) ?? []),
  );
  const stocking = flag(header.updateStock) && !closed.has('stock');
  // so_dn_required (:975-977): a customer with the box on is let off the order or the note the settings ask for.
  const customer = text(header.customer)
    ? await tx.query
        .selectFrom('customers')
        .select(['soRequired', 'dnRequired'])
        .where('id', '=', text(header.customer) ?? '')
        .executeTakeFirst<Row>()
    : undefined;
  const orderRequired =
    settings.soRequired === true && !flag(customer?.soRequired);
  const noteRequired =
    settings.dnRequired === true && !flag(customer?.dnRequired);

  // validate_delivery_note: an invoice that takes the goods out cannot also name the note that did.
  if (stocking) {
    const named = rows.flatMap((row) => text(row.deliveryNote) ?? []);
    if (named.length) {
      const list = [
        ...new Set(named.map((id) => text(notes.get(id)?.number) ?? id)),
      ].join(', ');
      refuseInvoice(
        'SALES_UPDATE_STOCK_WITH_DN',
        `The stock cannot be taken out again for the delivery notes ${list}.`,
        'updateStock',
        { list },
      );
    }
  }

  for (const [index, row] of rows.entries()) {
    const item = items.get(text(row.itemCode) ?? '');
    const name = text(row.itemName) ?? item?.name ?? '';
    if (stocking && stockedOf(items, row) && !text(row.warehouse))
      refuseInvoice(
        'SALES_WAREHOUSE_REQUIRED',
        `Choose the warehouse that delivers ${name}.`,
        lineField(index, 'warehouse'),
        { item: name },
      );
    // so_dn_required.
    if (orderRequired && item && !text(row.salesOrder))
      refuseInvoice(
        'SALES_ORDER_REQUIRED',
        `A sales order is required for ${name}.`,
        lineField(index, 'itemCode'),
        { item: name },
      );
    if (
      noteRequired &&
      !closed.has('stock') &&
      !stocking &&
      item?.isStockItem &&
      !text(row.deliveryNote)
    ) {
      // A row of an order that never reaches a note (it skips the note) needs none (`get_rows_without_delivery_note`).
      const order = orders.get(text(row.salesOrder) ?? '');
      if (!(order && flag(order.skipDeliveryNote)))
        refuseInvoice(
          'SALES_DELIVERY_REQUIRED',
          `A delivery note is required for ${name}.`,
          lineField(index, 'itemCode'),
          { item: name },
        );
    }
  }

  // The orders the rows name are confirmed. One on hold or closed still has its delivered goods billed (a row from a
  // delivery note); a row straight from the order, or one this invoice delivers itself, is refused (#290).
  for (const order of orders.values()) {
    const number = text(order.number) ?? '';
    const status = String(order.status);
    if (status === 'paused' || status === 'closed') {
      const undelivered = rows.findIndex(
        (row) =>
          text(row.salesOrder) === String(order.id) &&
          (stocking || !text(row.deliveryNote)),
      );
      if (undelivered >= 0)
        refuseInvoice(
          status === 'paused'
            ? 'SALES_ORDER_PAUSED_UNDELIVERED'
            : 'SALES_ORDER_CLOSED_UNDELIVERED',
          `Order ${number} is ${status}: goods not delivered are not billed.`,
          lineField(undelivered, 'itemCode'),
          { number },
        );
      continue;
    }
    if (!ORDER_OPEN.includes(status))
      refuseInvoice(
        'SALES_ORDER_NOT_APPROVED',
        `Order ${number} is not confirmed or was cancelled.`,
        undefined,
        { number },
      );
  }
  // The notes: delivered and not closed, and not already billed by the invoice they were made from.
  for (const note of notes.values()) {
    const number = text(note.number) ?? '';
    const status = String(note.status);
    if (status === 'closed')
      refuseInvoice(
        'SALES_DELIVERY_CLOSED',
        `Delivery note ${number} is closed and cannot be invoiced.`,
        undefined,
        { number },
      );
    if (!COUNTED.includes(status))
      refuseInvoice(
        'SALES_DELIVERY_NOT_APPROVED',
        `Delivery note ${number} is not confirmed or was cancelled.`,
        undefined,
        { number },
      );
  }
  for (const [index, row] of rows.entries()) {
    const line = noteLines.get(text(row.dnDetail) ?? '');
    const against = text(line?.againstSalesInvoice);
    if (line && against && against !== input.id)
      refuseInvoice(
        'SALES_DELIVERY_BILLED',
        `Row ${index + 1}: the delivery note was made from an invoice that already bills it.`,
        lineField(index, 'dnDetail'),
        { number: text(notes.get(String(line.documentId))?.number) ?? '' },
      );
  }

  await assertNotOverInvoiced(tx, input, {
    allowance: numberOf(settings.overBillingAllowance),
    noteLines,
    orderLines,
  });
  assertSameRate(
    rows,
    orderLines,
    settings,
    input.overrideRate,
    header,
    warnings,
  );

  // Goods the invoice neither delivers nor has a note for stay in the warehouse: said, never refused (dot-3 4.3).
  if (!closed.has('stock') && !stocking)
    for (const [index, row] of rows.entries())
      if (stockedOf(items, row) && !text(row.deliveryNote))
        warnings.push({
          code: 'SALES_STOCK_NOT_MOVED',
          row: index,
          metadata: {
            item:
              text(row.itemName) ?? items.get(String(row.itemCode))?.name ?? '',
          },
        });
  // NĐ254/2026 Điều 9: an invoice later than the day the goods left.
  const day = dateText(header.postingDate) ?? companyToday();
  for (const note of notes.values()) {
    const left = dateText(note.postingDate);
    if (left && day > left)
      warnings.push({
        code: 'SALES_LATE_INVOICE',
        metadata: {
          number: text(note.number) ?? '',
          days: Math.round(
            (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${left}T00:00:00Z`)) /
              86_400_000,
          ),
        },
      });
  }
  return warnings;
}

/**
 * The same rule again in the approval's transaction: two drafts saved while nothing was billed yet would else both be confirmed.
 * The orders and the notes are locked before the approved invoices are read, so of two confirmations at once the second waits.
 */
export async function assertSalesInvoiceQuantities(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const header = await tx.query
    .selectFrom('salesInvoices')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header || !isChained(header)) return;
  const rows = await tx.query
    .selectFrom('salesInvoiceItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  const sources = [
    ...rows.flatMap((row) => {
      const order = text(row.salesOrder);
      return order ? [docKey('salesOrder', order)] : [];
    }),
    ...rows.flatMap((row) => {
      const note = text(row.deliveryNote);
      return note ? [docKey('deliveryNote', note)] : [];
    }),
  ];
  if (!sources.length) return;
  await lockEntries(tx, [...new Set(sources)]);
  const settings = await readSettingsGroup(tx, 'selling');
  await assertNotOverInvoiced(
    tx,
    { header, rows, id, overrideRate: false },
    {
      allowance: numberOf(settings.overBillingAllowance),
      noteLines: await byId(
        tx,
        'deliveryNoteItems',
        rows.flatMap((row) => text(row.dnDetail) ?? []),
      ),
      orderLines: await byId(
        tx,
        'salesOrderItems',
        rows.flatMap((row) => text(row.soDetail) ?? []),
      ),
    },
  );
}

/**
 * The invoice does not bill more than the order or the note still has to bill (status_updater.py `validate_qty`): a note's line allows no
 * more (`no_allowance`), an order's line allows `overBillingAllowance` percent. What counts as billed is read again from the approved
 * invoices, never from the column kept on the line.
 */
async function assertNotOverInvoiced(
  tx: DatabaseConnection,
  input: ChainInput,
  context: {
    readonly allowance: number;
    readonly noteLines: ReadonlyMap<string, Row>;
    readonly orderLines: ReadonlyMap<string, Row>;
  },
): Promise<void> {
  const { rows, id } = input;
  const noteIds = rows.flatMap((row) => text(row.dnDetail) ?? []);
  const orderIds = rows.flatMap((row) => text(row.salesOrder) ?? []);
  const billedNote = await invoiceRowsOf(tx, 'dnDetail', noteIds, id);
  const billedOrder = await invoiceRowsOf(tx, 'salesOrder', orderIds, id, true);
  const here = new Map<string, number>();
  const take = (key: string, qty: number): number => {
    const before = here.get(key) ?? 0;
    here.set(key, before + qty);
    return before;
  };
  const fail = (index: number, row: Row, remaining: number): never => {
    const item = text(row.itemName) ?? '';
    return refuseInvoice(
      'SALES_OVER_INVOICED',
      `${item}: the invoice passes what is left to bill (${remaining}).`,
      lineField(index, 'qty'),
      { item, remaining },
    );
  };
  for (const [index, row] of rows.entries()) {
    const qty = stockQtyOf(row);
    const factor = numberOf(row.conversionFactor) || 1;
    const noteLine = context.noteLines.get(text(row.dnDetail) ?? '');
    if (noteLine) {
      const key = `dn:${String(noteLine.id)}`;
      const own = numberOf(noteLine.conversionFactor) || 1;
      const billed =
        billedNote
          .filter((one) => String(one.dnDetail) === String(noteLine.id))
          .reduce((sum, one) => sum + stockQtyOf(one), 0) + take(key, qty);
      const left =
        Math.max(numberOf(noteLine.qty) - numberOf(noteLine.returnedQty), 0) *
        own;
      if (billed + qty > left + 1e-6)
        fail(index, row, roundTo(Math.max(left - billed, 0) / factor, 6));
    }
    const orderLine = context.orderLines.get(text(row.soDetail) ?? '');
    if (orderLine) {
      const key = `so:${String(orderLine.id)}`;
      const own = numberOf(orderLine.conversionFactor) || 1;
      const billed =
        billedOrder
          .filter((one) => String(one.soDetail) === String(orderLine.id))
          .reduce((sum, one) => sum + stockQtyOf(one), 0) + take(key, qty);
      const asked = numberOf(orderLine.qty);
      // sales_order.py `get_qty_net_of_returns`:1242-1251.
      const net = Math.min(
        asked,
        Math.max(
          asked - numberOf(orderLine.returnedQty),
          numberOf(orderLine.deliveredQty),
        ),
      );
      const limit = net * own * (1 + context.allowance / 100);
      if (billed + qty > limit + 1e-6)
        fail(index, row, roundTo(Math.max(limit - billed, 0) / factor, 6));
    }
  }
}

/** Selling Settings `maintainSameRate`: the price on the invoice is the order's, unless the person holds the role for it (sales_order.py:453). */
function assertSameRate(
  rows: readonly Row[],
  orderLines: ReadonlyMap<string, Row>,
  settings: Row,
  overrideRate: boolean,
  header: Row,
  warnings: SalesInvoiceWarning[],
): void {
  if (settings.maintainSameRate !== true || overrideRate) return;
  const half = 10 ** -precisionOf(text(header.currency) ?? 'VND') / 2;
  for (const [index, row] of rows.entries()) {
    const line = orderLines.get(text(row.soDetail) ?? '');
    if (!line || !(numberOf(line.rate) > 0)) continue;
    // The order's price in the unit of this row.
    const rate = roundTo(
      (numberOf(line.rate) * (numberOf(row.conversionFactor) || 1)) /
        (numberOf(line.conversionFactor) || 1),
      9,
    );
    if (row.rate === null || row.rate === undefined) continue;
    if (Math.abs(numberOf(row.rate) - rate) <= half) continue;
    const item = text(row.itemName) ?? text(line.itemName) ?? '';
    if (settings.maintainSameRateAction === 'warn')
      warnings.push({
        code: 'SALES_RATE_CHANGED',
        row: index,
        metadata: { item },
      });
    else
      refuseInvoice(
        'SALES_RATE_CHANGED',
        `${item}: the rate differs from the order's.`,
        lineField(index, 'rate'),
        { item },
      );
  }
}

/**
 * Whether the credit limit is checked when this invoice is approved (sales_invoice.py `check_credit_limit`:718-737): when the customer's
 * limit is checked at the invoice and not at the order, or when a row has neither an order nor a note. An invoice billed in full from
 * orders and notes is already inside what the customer owes.
 */
export async function creditLimitApplies(
  tx: DatabaseConnection,
  customerId: string,
  rows: readonly Row[],
): Promise<boolean> {
  if (await bypassesOrderCheck(tx, customerId)) return true;
  return rows.some((row) => !text(row.salesOrder) && !text(row.deliveryNote));
}
