import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { importCostOfRow } from '../accounting/import-purchase.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import type { PostingService } from '../accounting/posting.js';
import type { PostingLine } from '../accounting/posting-types.js';
import { dateText, flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import { parseList, type TaxShare } from './invoice-goods.js';
import { writeInvoiceReceived } from './invoiced.js';
import { lineField, refuse, type Row } from './shared.js';
import {
  arrivedSoFar,
  bookedTax,
  consumeTransit,
  createTransit,
  giveBackTransit,
  lastMonthEnd,
  monthEndOf,
  nextPart,
  nextTaxes,
  takeBackTransit,
  type ArrivalRecord,
} from './transit.js';

/**
 * Goods that arrive after their invoice: the receipt is made from the invoice's rows, at the invoice's price and rate
 * (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 4.3). The debt is in the payment ledger already, so the receipt
 * writes the general ledger alone: Nợ goods, Nợ 133 / Có 331, or Có 151 for what a month end had entered on its way.
 */

const APPROVED = ['approved', 'active', 'completed'];
const EPSILON = 1e-6;

const fromInvoice = (rows: readonly Row[]): Row[] =>
  rows.filter((row) => text(row.purchaseInvoiceItem));

async function invoiceOf(
  tx: DatabaseConnection,
  rows: readonly Row[],
): Promise<{ lines: Map<string, Row>; invoices: Map<string, Row> }> {
  const ids = [
    ...new Set(rows.flatMap((row) => text(row.purchaseInvoiceItem) ?? [])),
  ];
  const lines = ids.length
    ? await tx.query
        .selectFrom('purchaseInvoiceItems')
        .selectAll()
        .where('id', 'in', ids)
        .execute<Row>()
    : [];
  const invoices = lines.length
    ? await tx.query
        .selectFrom('purchaseInvoices')
        .selectAll()
        .where('id', 'in', [
          ...new Set(lines.map((row) => String(row.documentId))),
        ])
        .execute<Row>()
    : [];
  return {
    lines: new Map(lines.map((row) => [String(row.id), row])),
    invoices: new Map(invoices.map((row) => [String(row.id), row])),
  };
}

const inInvoiceUnit = (row: Row, line: Row, qty: number): number =>
  roundTo(
    (qty * (numberOf(row.conversionFactor) || 1)) /
      (numberOf(line.conversionFactor) || 1),
    9,
  );

/**
 * While the receipt is saved: the rows that name an invoice row take its supplier, price, currency and rate, which the
 * person cannot change. Answers the header values it set.
 */
export async function fillArrival(
  tx: DatabaseConnection,
  header: Row,
  rows: Row[],
): Promise<Row> {
  const set: Row = {};
  const named = fromInvoice(rows);
  // What the approval writes never comes from the client.
  for (const row of rows) {
    row.transitAmount = null;
    row.taxShares = null;
    if (!text(row.purchaseInvoiceItem)) row.purchaseInvoice = null;
  }
  if (!named.length) return set;
  const { lines, invoices } = await invoiceOf(tx, named);
  for (const [index, row] of rows.entries()) {
    const id = text(row.purchaseInvoiceItem);
    if (!id) continue;
    const line = lines.get(id);
    const invoice = line && invoices.get(String(line.documentId));
    if (
      !line ||
      !invoice ||
      !APPROVED.includes(String(invoice.status)) ||
      !(numberOf(line.awaitingQty) > 0) ||
      String(line.itemCode) !== String(row.itemCode)
    )
      refuse(
        'PURCHASING_PR_NOT_AWAITED',
        'No invoice waits for these goods.',
        lineField(index, 'itemCode'),
      );
    const supplier = String(invoice.supplier);
    if (text(header.supplier) && String(header.supplier) !== supplier)
      refuse(
        'PURCHASING_PR_SUPPLIER_MISMATCH',
        'The invoice is of another supplier.',
        'supplier',
        { number: text(invoice.number) ?? '' },
      );
    header.supplier = supplier;
    set.supplier = supplier;
    for (const name of ['currency', 'conversionRate'] as const) {
      header[name] = invoice[name];
      set[name] = invoice[name];
    }
    row.purchaseInvoice = String(invoice.id);
    row.purchaseOrder = text(line.purchaseOrder);
    row.purchaseOrderItem = text(line.purchaseOrderItem);
    row.uom ??= text(line.uom);
    if (!(numberOf(row.conversionFactor) > 0))
      row.conversionFactor = numberOf(line.conversionFactor) || 1;
    row.rate = roundTo(
      (numberOf(line.netRate) * (numberOf(row.conversionFactor) || 1)) /
        (numberOf(line.conversionFactor) || 1),
      9,
    );
  }
  return set;
}

/**
 * At the approval, before the stock rows: values each row from its invoice row, takes it off what waits, and settles
 * what of it was already on 151. Changes `values` (company currency, by row) in place.
 */
export async function settleArrival(
  tx: DatabaseConnection,
  posting: PostingService,
  rows: readonly Row[],
  values: number[],
  receiptDate: string,
): Promise<void> {
  const named = fromInvoice(rows);
  if (!named.length) return;
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  const ids = [
    ...new Set(named.flatMap((row) => text(row.purchaseInvoice) ?? [])),
  ];
  await lockEntries(
    tx,
    ids.map((id) => docKey('purchaseInvoice', id)),
  );
  const { lines, invoices } = await invoiceOf(tx, named);
  for (const invoice of invoices.values()) {
    // On the way at the end of last month, and received before the daily job entered it.
    if (receiptDate > lastMonthEnd())
      await createTransit(
        tx,
        posting,
        String(invoice.id),
        lastMonthEnd(),
        null,
      );
    await takeBackTransit(tx, posting, invoice, receiptDate, null);
  }
  for (const [index, row] of rows.entries()) {
    const id = text(row.purchaseInvoiceItem);
    if (!id) continue;
    const line = lines.get(id);
    const invoice = line && invoices.get(String(line.documentId));
    if (!line || !invoice || !APPROVED.includes(String(invoice.status)))
      refuse(
        'PURCHASING_PR_NOT_AWAITED',
        'No invoice waits for these goods.',
        lineField(index, 'itemCode'),
      );
    const current = await tx.query
      .selectFrom('purchaseInvoiceItems')
      .select(['awaitingQty'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    const waiting = numberOf(current?.awaitingQty);
    const qty = inInvoiceUnit(row, line, numberOf(row.qty));
    if (qty > waiting + EPSILON)
      refuse(
        'PURCHASING_PR_OVER_AWAITED',
        `${text(row.itemName) ?? ''}: the invoice waits for ${waiting}.`,
        lineField(index, 'qty'),
        { item: text(row.itemName) ?? '', remaining: waiting },
      );
    const missing = numberOf(line.missingQty);
    const imported = flag(invoice.isImport)
      ? roundTo(
          (importCostOfRow(line) * missing) / (numberOf(line.qty) || 1),
          places,
        )
      : 0;
    // Read again for each row: two rows of one receipt may take from the same invoice row.
    const before = (await arrivedSoFar(tx, [id], null)).get(id);
    const booked = await bookedTax(tx, String(invoice.id), id, before);
    const done = missing - waiting;
    const part = (total: number, taken: number) =>
      nextPart(total, missing, done, qty, taken, places);
    const transit = await consumeTransit(tx, String(invoice.id), id, qty);
    const uncovered = roundTo(Math.max(qty - transit.qty, 0), 9);
    // What was on 151 leaves it whole; only the rest is valued here.
    const goods = roundTo(
      transit.amount +
        (uncovered > 0
          ? part(
              numberOf(line.waitingAmount),
              (before?.goods ?? 0) + transit.amount,
            )
          : 0),
      places,
    );
    // Import taxes waited on 151 from the approval of the invoice.
    const importPart = part(imported, before?.imported ?? 0);
    const value = roundTo(goods + importPart, places);
    values[index] = value;
    const kept: ArrivalRecord = {
      taxes:
        uncovered > 0
          ? nextTaxes(
              parseList<TaxShare>(line.taxShares),
              booked.taxes,
              missing,
              booked.qty,
              uncovered,
              places,
            )
          : [],
      used: transit.used,
      qty,
      uncovered,
      goods,
      imported: importPart,
    };
    await tx.query
      .updateTable('purchaseReceiptItems')
      .set({
        transitAmount: roundTo(transit.amount + importPart, places),
        baseNetAmount: value,
        valuationRate: roundTo(
          value /
            (numberOf(row.qty) * (numberOf(row.conversionFactor) || 1) || 1),
          9,
        ),
        taxShares: JSON.stringify(kept),
        invoicedQty: numberOf(row.qty),
      })
      .where('id', '=', String(row.id))
      .execute();
    await tx.query
      .updateTable('purchaseInvoiceItems')
      .set({ awaitingQty: roundTo(waiting - qty, 9) })
      .where('id', '=', id)
      .execute();
  }
}

/** How the value of a row from an invoice splits: what was on 151, and the payable. */
export async function arrivalParts(
  tx: DatabaseConnection,
  row: Row,
  amount: number,
  payable: string,
  transit: string | null,
): Promise<{ account: string; amount: number; costCenter: string | null }[]> {
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  const onWay = transit ? Math.min(numberOf(row.transitAmount), amount) : 0;
  const owed = roundTo(amount - onWay, places);
  return [
    ...(onWay && transit
      ? [{ account: transit, amount: onWay, costCenter: null }]
      : []),
    ...(owed ? [{ account: payable, amount: owed, costCenter: null }] : []),
  ];
}

/**
 * The tax of the goods that arrive, by invoice: Nợ tax / Có payable, for what no month end had entered. `earlier` picks
 * the invoices dated after the receipt, whose tax is dated as they are (and posted apart).
 */
export async function arrivalTaxLines(
  tx: DatabaseConnection,
  rows: readonly Row[],
  payable: string,
  receiptDate: string,
  earlier: boolean,
): Promise<{ lines: PostingLine[]; date: string }[]> {
  const named = fromInvoice(rows);
  if (!named.length) return [];
  const { invoices } = await invoiceOf(tx, named);
  const out: { lines: PostingLine[]; date: string }[] = [];
  for (const invoice of invoices.values()) {
    const date = dateText(invoice.postingDate) ?? '';
    if (date > receiptDate !== earlier) continue;
    const lines: PostingLine[] = [];
    for (const row of named) {
      if (String(row.purchaseInvoice) !== String(invoice.id)) continue;
      const kept = JSON.parse(
        text(row.taxShares) ?? '{"taxes":[]}',
      ) as ArrivalRecord;
      for (const tax of kept.taxes)
        lines.push(
          {
            account: tax.account,
            debit: tax.amount,
            costCenter: tax.costCenter ?? text(invoice.costCenter),
            voucherDetailNo: String(row.id),
          },
          {
            account: payable,
            credit: tax.amount,
            costCenter: text(invoice.costCenter),
            voucherDetailNo: String(row.id),
            partyType: 'supplier',
            party: String(invoice.supplier),
            againstVoucherType: 'purchaseInvoice',
            againstVoucher: String(invoice.id),
            only: 'gl',
          },
        );
    }
    if (lines.length) out.push({ lines, date });
  }
  return out;
}

/**
 * After a receipt from invoices was approved or cancelled: on cancel the rows wait again; the invoices' "Đã về" is read
 * again, and a month already over shows what still waits.
 */
export async function afterArrival(
  tx: DatabaseConnection,
  posting: PostingService,
  receipt: Row,
  rows: readonly Row[],
  cancelling: boolean,
): Promise<void> {
  const named = fromInvoice(rows);
  if (!named.length) return;
  if (cancelling)
    for (const row of named) {
      const kept = JSON.parse(
        text(row.taxShares) ?? 'null',
      ) as ArrivalRecord | null;
      if (!kept) continue;
      await giveBackTransit(tx, kept.used);
      const line = await tx.query
        .selectFrom('purchaseInvoiceItems')
        .select(['awaitingQty'])
        .where('id', '=', String(row.purchaseInvoiceItem))
        .executeTakeFirst<Row>();
      await tx.query
        .updateTable('purchaseInvoiceItems')
        .set({
          awaitingQty: roundTo(numberOf(line?.awaitingQty) + kept.qty, 9),
        })
        .where('id', '=', String(row.purchaseInvoiceItem))
        .execute();
      await tx.query
        .updateTable('purchaseReceiptItems')
        .set({ invoicedQty: 0 })
        .where('id', '=', String(row.id))
        .execute();
    }
  const periodEnd = monthEndOf(dateText(receipt.postingDate) ?? '');
  const invoices = [
    ...new Set(named.map((row) => String(row.purchaseInvoice))),
  ];
  for (const id of invoices) {
    await writeInvoiceReceived(tx, id);
    if (periodEnd <= lastMonthEnd())
      await createTransit(tx, posting, id, periodEnd, null);
  }
  await tx.query
    .updateTable('purchaseReceipts')
    .set({
      progressInvoiced: !cancelling && named.length === rows.length ? 100 : 0,
    })
    .where('id', '=', String(receipt.id))
    .execute();
}
