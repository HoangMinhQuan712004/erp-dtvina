import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from '../accounting/company.js';
import { withTransaction } from '../accounting/fx-lines.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import type { PostingService } from '../accounting/posting.js';
import type { PostingLine } from '../accounting/posting-types.js';
import { dateText, flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import type { StockLedgerService } from '../stock/ledger.js';
import { spreadValueChange, type SpreadLine } from '../stock/spread.js';
import {
  cashCandidates,
  planCash,
  type CashLoss,
  type InvoiceCash,
} from './cash-rule.js';
import { accountByNumber } from './invoice-goods.js';
import type { Row } from './shared.js';

/**
 * Writes what `cash-rule.ts` works out: one row of `purchaseCashLosses` for each payment of each invoice, and for the VAT
 * lost an entry in the ledger of the invoice (Có 133; Nợ stock still here, 632 for what left, the expense account of a
 * service), with rows of value in the stock ledger under `purchaseCashLoss`. A row that no longer matches is taken back and
 * written again, so approving, cancelling and reconciling in any order end at the same books.
 */

export const LOSS_VOUCHER = 'purchaseCashLoss';

export interface CashDeps {
  readonly posting: () => PostingService;
  readonly stock: () => StockLedgerService;
}

const detailOf = (id: string): string => `cl:${id}`;

/** How much of each invoice row arrived by a later receipt: a change asks for the entry again. */
async function arrivals(
  tx: DatabaseConnection,
  invoiceId: string,
): Promise<Row[]> {
  return tx.query
    .selectFrom('purchaseReceiptItems')
    .innerJoin(
      'purchaseReceipts',
      'purchaseReceipts.id',
      'purchaseReceiptItems.documentId',
    )
    .select([
      'purchaseReceiptItems.id as id',
      'purchaseReceiptItems.documentId as receipt',
      'purchaseReceiptItems.purchaseInvoiceItem as invoiceItem',
      'purchaseReceiptItems.qty as qty',
    ])
    .where('purchaseReceiptItems.purchaseInvoice', '=', invoiceId)
    .where('purchaseReceipts.status', 'in', ['approved', 'active', 'completed'])
    .orderBy('purchaseReceiptItems.id')
    .execute<Row>();
}

const shapeOf = (arrived: readonly Row[]): string =>
  arrived.map((row) => `${String(row.id)}:${numberOf(row.qty)}`).join(',');

/** Where the lost VAT of one payment goes. */
async function enter(
  tx: DatabaseConnection,
  deps: CashDeps,
  found: InvoiceCash,
  loss: CashLoss,
  arrived: readonly Row[],
  id: string,
  actorId: string | null,
): Promise<void> {
  const invoice = found.invoice;
  const invoiceId = String(invoice.id);
  const company = await readCompany(tx);
  const places = precisionOf(company.defaultCurrency);
  const vatRows = [...found.vatByRow.entries()].filter(([, value]) => value);
  const vat = vatRows.reduce((sum, [, value]) => sum + value, 0);
  if (!loss.lostVat || !vat) return;
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', invoiceId)
    .execute<Row>();
  const items = await tx.query
    .selectFrom('items')
    .select(['id', 'isStockItem'])
    .where(
      'id',
      'in',
      rows.map((row) => text(row.itemCode) ?? ''),
    )
    .execute<Row>();
  const stocked = new Set(
    items.filter((item) => flag(item.isStockItem)).map((one) => String(one.id)),
  );
  const debits: {
    account: string;
    costCenter: string | null;
    amount: number;
  }[] = [];
  const spread: (SpreadLine & { costCenter: string | null })[] = [];
  const transit = await accountByNumber(tx, '151');
  // The share of each row, the largest taking the rounding.
  const shares = vatRows.map(([rowId, value]) => ({
    rowId,
    value: roundTo((loss.lostVat * value) / vat, places),
  }));
  const largest = shares.reduce((a, b) => (b.value > a.value ? b : a));
  largest.value = roundTo(
    largest.value +
      loss.lostVat -
      shares.reduce((sum, one) => sum + one.value, 0),
    places,
  );
  for (const share of shares) {
    const row = rows.find((one) => String(one.id) === share.rowId);
    if (!row || !share.value) continue;
    const centre = text(row.costCenter) ?? text(invoice.costCenter);
    const account =
      text(row.expenseAccount) ?? company.defaultExpenseAccount ?? '';
    if (!stocked.has(String(row.itemCode))) {
      debits.push({ account, costCenter: centre, amount: share.value });
      continue;
    }
    const line = (
      voucherType: string,
      voucherId: string,
      detailNo: string,
      amount: number,
    ) =>
      spread.push({
        receipt: { voucherType, voucherId, detailNo },
        amount,
        detailNo: share.rowId,
        costCenter: centre,
      });
    if (text(row.purchaseReceipt) && text(row.purchaseReceiptItem))
      line(
        'purchaseReceipt',
        String(row.purchaseReceipt),
        String(row.purchaseReceiptItem),
        share.value,
      );
    else if (flag(invoice.updateStock) && text(row.warehouse))
      line('purchaseInvoice', invoiceId, share.rowId, share.value);
    else {
      // Billed before it arrived: what has come since takes its part, the rest is still on its way.
      const later = arrived.filter((one) => one.invoiceItem === share.rowId);
      const billed = numberOf(row.qty);
      let left = share.value;
      for (const one of later) {
        const part = Math.min(
          left,
          roundTo((share.value * numberOf(one.qty)) / billed, places),
        );
        if (!part) continue;
        line('purchaseReceipt', String(one.receipt), String(one.id), part);
        left = roundTo(left - part, places);
      }
      if (left)
        debits.push({
          account: transit ?? account,
          costCenter: centre,
          amount: left,
        });
    }
  }
  if (spread.length) {
    const result = await spreadValueChange(tx, deps.stock(), {
      voucher: {
        voucherType: LOSS_VOUCHER,
        voucherId: id,
        voucherNumber: text(invoice.number),
      },
      postingDate: loss.date,
      actorId,
      lines: spread,
    });
    result.lines.forEach((made, at) => {
      for (const part of made.adjustments)
        debits.push({
          account: part.account,
          costCenter: spread[at].costCenter,
          amount: part.amount,
        });
      for (const part of made.issued) debits.push({ ...part });
    });
  }
  // The credit of each tax account in its own proportion.
  const held = found.vatAccounts.reduce((sum, one) => sum + one.amount, 0);
  const credits = found.vatAccounts.map((one) => ({
    ...one,
    amount: roundTo((loss.lostVat * one.amount) / held, places),
  }));
  credits[0].amount = roundTo(
    credits[0].amount +
      loss.lostVat -
      credits.reduce((sum, one) => sum + one.amount, 0),
    places,
  );
  const currency = company.defaultCurrency;
  const remarks = text(invoice.billNo) ?? text(invoice.number);
  const lines: PostingLine[] = [
    ...credits.map((one) => ({
      account: one.account,
      credit: one.amount,
      creditInTransactionCurrency: one.amount,
      costCenter: one.costCenter ?? company.costCenter,
      voucherDetailNo: detailOf(id),
      remarks,
    })),
    ...debits.map((one) => ({
      account: one.account,
      debit: one.amount,
      debitInTransactionCurrency: one.amount,
      costCenter: one.costCenter ?? company.costCenter,
      voucherDetailNo: detailOf(id),
      remarks,
    })),
  ].filter((line) => ('debit' in line ? line.debit : line.credit));
  await deps.posting().postDeferredEntries(tx, {
    type: 'purchaseInvoice',
    id: invoiceId,
    bookingDate: loss.date,
    lines: lines.map((line) => withTransaction(line, currency, 1, places)),
    actorId,
  });
}

/** Takes one written row back: the entry reversed line by line, the rows of value cancelled. */
async function takeBack(
  tx: DatabaseConnection,
  deps: CashDeps,
  row: Row,
  actorId: string | null,
): Promise<void> {
  const id = String(row.id);
  await deps.stock().cancel(tx, {
    voucherType: LOSS_VOUCHER,
    voucherId: id,
    actorId,
  });
  const knex = await tx.client<Knex>();
  const entries = (await knex('gl_entries')
    .where({
      voucher_type: 'purchaseInvoice',
      voucher_no: String(row.purchaseInvoice),
      voucher_detail_no: detailOf(id),
      is_cancelled: false,
    })
    .orderBy('sort')) as Row[];
  const company = await readCompany(tx);
  const places = precisionOf(company.defaultCurrency);
  // A cancelled invoice has had its whole ledger reversed; this posts nothing for it.
  if (entries.length)
    await deps.posting().postDeferredEntries(tx, {
      type: 'purchaseInvoice',
      id: String(row.purchaseInvoice),
      bookingDate: dateText(row.postingDate) ?? '',
      lines: entries.map((entry) => {
        const debit = numberOf(entry.debit);
        const amount = debit || numberOf(entry.credit);
        return withTransaction(
          {
            account: String(entry.account),
            ...(debit
              ? { credit: amount, creditInTransactionCurrency: amount }
              : { debit: amount, debitInTransactionCurrency: amount }),
            costCenter: text(entry.cost_center),
            voucherDetailNo: `${detailOf(id)}:x`,
            remarks: text(entry.remarks),
          },
          company.defaultCurrency,
          1,
          places,
        );
      }),
      actorId,
    });
  await tx.query
    .updateTable('purchaseCashLosses')
    .set({ status: 'cancelled' })
    .where('id', '=', id)
    .execute();
}

const liveRows = (
  tx: DatabaseConnection,
  column: 'supplier' | 'purchaseInvoice',
  value: string,
): Promise<Row[]> =>
  tx.query
    .selectFrom('purchaseCashLosses')
    .selectAll()
    .where(column, '=', value)
    .where('status', '=', 'posted')
    .orderBy('createdAt')
    .execute<Row>();

/** Brings the written rows of one supplier to what its cash payments take today. Safe to run twice. */
export async function syncCashLosses(
  tx: DatabaseConnection,
  deps: CashDeps,
  supplier: string,
  actorId: string | null,
): Promise<void> {
  const ids = await cashCandidates(tx, supplier);
  if (!ids.length) return;
  // Every process takes the same invoices in the same order, then reads again.
  await lockEntries(
    tx,
    ids.map((id) => docKey('purchaseInvoice', id)),
  );
  const found = await planCash(tx, supplier, ids);
  const written = await liveRows(tx, 'supplier', supplier);
  const wanted = new Map<
    string,
    { loss: CashLoss; found: InvoiceCash; arrived: Row[]; shape: string }
  >();
  for (const one of found) {
    const arrived = one.losses.length
      ? await arrivals(tx, String(one.invoice.id))
      : [];
    const shape = shapeOf(arrived);
    for (const loss of one.losses)
      wanted.set(`${loss.invoiceId}|${loss.paymentId}`, {
        loss,
        found: one,
        arrived,
        shape,
      });
  }
  const kept = new Set<string>();
  for (const row of written) {
    const key = `${String(row.purchaseInvoice)}|${text(row.paymentEntry) ?? ''}`;
    const want = wanted.get(key);
    if (
      want &&
      !kept.has(key) &&
      numberOf(row.paidAmount) === want.loss.amount &&
      numberOf(row.lostVat) === want.loss.lostVat &&
      dateText(row.postingDate) === want.loss.date &&
      (text(row.shape) ?? '') === want.shape
    )
      kept.add(key);
    else await takeBack(tx, deps, row, actorId);
  }
  for (const [key, want] of wanted) {
    if (kept.has(key)) continue;
    const id = randomUUID();
    await tx.query
      .insertInto('purchaseCashLosses')
      .values({
        id,
        supplier,
        purchaseInvoice: want.loss.invoiceId,
        paymentEntry: want.loss.paymentId || null,
        postingDate: want.loss.date,
        paidAmount: want.loss.amount,
        lostVat: want.loss.lostVat,
        shape: want.shape,
        status: 'posted',
        createdById: actorId,
        createdAt: new Date(),
      })
      .execute();
    await enter(tx, deps, want.found, want.loss, want.arrived, id, actorId);
  }
}

/** Before the stock of an invoice or of a receipt is taken back, the rows of value standing on it go first. */
export async function dropInvoiceLosses(
  tx: DatabaseConnection,
  deps: CashDeps,
  invoiceId: string,
  actorId: string | null,
): Promise<void> {
  for (const row of await liveRows(tx, 'purchaseInvoice', invoiceId))
    await takeBack(tx, deps, row, actorId);
}

/** The invoices whose goods a receipt holds. */
export async function invoicesOfReceipt(
  tx: DatabaseConnection,
  receiptId: string,
): Promise<{ invoice: string; supplier: string }[]> {
  const knex = await tx.client<Knex>();
  const rows: Row[] = await knex('purchase_cash_losses as c')
    .where('c.status', 'posted')
    .whereIn(
      'c.purchase_invoice',
      knex('purchase_invoice_items')
        .select('document_id')
        .where('purchase_receipt', receiptId)
        .union(
          knex('purchase_receipt_items')
            .select('purchase_invoice')
            .where('document_id', receiptId)
            .whereNotNull('purchase_invoice'),
        ),
    )
    .distinct('c.purchase_invoice as invoice', 'c.supplier as supplier');
  return rows.map((row) => ({
    invoice: String(row.invoice),
    supplier: String(row.supplier),
  }));
}
