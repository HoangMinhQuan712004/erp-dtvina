import type { DatabaseConnection } from '@nocobase/db';

import type { PostingService } from '../accounting/posting.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { readCompany } from '../accounting/company.js';
import { dateText, flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { lockEntries } from '../process/progress.js';
import { draftingAdjustment } from './invoice-chain.js';
import { APPROVED } from './capture.js';
import { parseList, type TaxShare } from './invoice-goods.js';
import { writeInvoiceReceived } from './invoiced.js';
import { awaitedByOthers, stillWaitable } from './order-waits.js';
import { readItems, refuse, today, type Row } from './shared.js';
import { createTransit, lastMonthEnd, monthEndOf } from './transit.js';

/** What a person does to an approved purchase invoice whose goods are short, and the documents made from it. */

const head = async (tx: DatabaseConnection, id: string): Promise<Row> => {
  const row = await tx.query
    .selectFrom('purchaseInvoices')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row || !APPROVED.includes(String(row.status)))
    refuse(
      'PURCHASING_PI_NOT_APPROVED',
      'The invoice is not approved or was cancelled.',
    );
  return row;
};

const rowsOf = (tx: DatabaseConnection, id: string): Promise<Row[]> =>
  tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

/** The rows the supplier was to correct that no approved adjusting invoice answers. */
async function openAdjustments(
  tx: DatabaseConnection,
  rows: readonly Row[],
): Promise<Row[]> {
  const short = rows.filter(
    (row) =>
      row.missingHandling === 'supplierAdjusts' && numberOf(row.missingQty) > 0,
  );
  if (!short.length) return [];
  const answered = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .innerJoin(
      'purchaseInvoices',
      'purchaseInvoices.id',
      'purchaseInvoiceItems.documentId',
    )
    .select(['purchaseInvoiceItems.purchaseInvoiceItem as item'])
    .where(
      'purchaseInvoiceItems.purchaseInvoiceItem',
      'in',
      short.map((row) => String(row.id)),
    )
    .where('purchaseInvoices.isSupplierAdjustment', '=', true)
    .where('purchaseInvoices.status', 'in', APPROVED)
    .execute<Row>();
  const done = new Set(answered.map((row) => String(row.item)));
  return short.filter((row) => !done.has(String(row.id)));
}

/**
 * "Người bán sẽ điều chỉnh" becomes "chờ giao nốt" when the supplier delivers the rest after all: the debt of those goods
 * comes back, the tax is in the books already (decision 3), the goods are awaited.
 */
export async function awaitMissing(
  tx: DatabaseConnection,
  posting: PostingService,
  id: string,
  actorId: string,
): Promise<void> {
  await lockEntries(tx, [docKey('purchaseInvoice', id)]);
  const invoice = await head(tx, id);
  const open = await openAdjustments(tx, await rowsOf(tx, id));
  if (!open.length)
    refuse(
      'PURCHASING_PI_NOTHING_TO_AWAIT',
      'No row of this invoice waits for an adjusting invoice.',
    );
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  for (const row of open) {
    const m = numberOf(row.missingQty) / (numberOf(row.qty) || 1);
    const directVat = flag(invoice.vatDirect)
      ? parseList<TaxShare>(row.taxShares).reduce(
          (sum, one) => sum + (one.vat ? one.amount : 0),
          0,
        )
      : 0;
    await tx.query
      .updateTable('purchaseInvoiceItems')
      .set({
        missingHandling: 'await',
        awaitingQty: numberOf(row.missingQty),
        waitingAmount: roundTo(
          roundTo(numberOf(row.baseNetAmount) * m, places) +
            roundTo(directVat * m, places),
          places,
        ),
      })
      .where('id', '=', String(row.id))
      .execute();
  }
  await tx.query
    .updateTable('purchaseInvoices')
    .set({ awaitingAdjustment: false })
    .where('id', '=', id)
    .execute();
  await posting.rebuildPaymentLedger(tx, { type: 'purchaseInvoice', id });
  await writeInvoiceReceived(tx, id);
  const posted = dateText(invoice.postingDate) ?? '';
  if (posted && monthEndOf(posted) <= lastMonthEnd())
    await createTransit(tx, posting, id, monthEndOf(posted), actorId);
}

export interface AdjustmentInput {
  readonly billNo?: string | null;
  readonly billDate?: string | null;
  readonly postingDate?: string;
}

/** The supplier's adjusting invoice as a draft: the short quantities taken off, at the invoice's own price and tax. */
export async function createAdjustment(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  id: string,
  input: AdjustmentInput,
): Promise<string> {
  const invoice = await head(connection, id);
  const rows = await rowsOf(connection, id);
  const open = await openAdjustments(connection, rows);
  if (!open.length)
    refuse(
      'PURCHASING_PI_NOTHING_TO_AWAIT',
      'No row of this invoice waits for an adjusting invoice.',
    );
  const net = numberOf(invoice.netTotal);
  const share = net
    ? open.reduce(
        (sum, row) =>
          sum +
          (numberOf(row.netAmount) * numberOf(row.missingQty)) /
            (numberOf(row.qty) || 1),
        0,
      ) / net
    : 0;
  const taxes = await connection.query
    .selectFrom('purchaseInvoiceTaxes')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const places = precisionOf(text(invoice.currency) ?? 'VND');
  const created = await draftingAdjustment.run(true, () =>
    documents.create(caller, 'purchaseInvoice', {
      values: {
        supplier: String(invoice.supplier),
        isReturn: true,
        returnAgainst: id,
        updateOutstandingForSelf: false,
        updateStock: false,
        currency: text(invoice.currency),
        conversionRate: numberOf(invoice.conversionRate),
        creditTo: text(invoice.creditTo),
        postingDate: input.postingDate ?? today(),
        setPostingTime: true,
        billNo: input.billNo ?? null,
        billDate: input.billDate ?? null,
      },
      lines: {
        items: open.map((row) => ({
          values: {
            itemCode: text(row.itemCode),
            itemName: text(row.itemName),
            uom: text(row.uom),
            conversionFactor: numberOf(row.conversionFactor) || 1,
            qty: -numberOf(row.missingQty),
            rate: numberOf(row.netRate),
            expenseAccount: text(row.expenseAccount),
            costCenter: text(row.costCenter),
            itemTaxTemplate: text(row.itemTaxTemplate),
            purchaseInvoiceItem: String(row.id),
            purchaseOrder: text(row.purchaseOrder),
            purchaseOrderItem: text(row.purchaseOrderItem),
          },
        })),
        taxes: taxes.map((row) => ({
          values: {
            chargeType: text(row.chargeType),
            accountHead: text(row.accountHead),
            description: text(row.description),
            category: text(row.category),
            addDeductTax: text(row.addDeductTax),
            includedInPrintRate: flag(row.includedInPrintRate),
            rowId: row.rowId ?? null,
            costCenter: text(row.costCenter),
            ...(row.chargeType === 'actual'
              ? {
                  taxAmount: roundTo(-numberOf(row.taxAmount) * share, places),
                }
              : { rate: numberOf(row.rate) }),
          },
        })),
      },
    }),
  );
  const adjustment = String(created.id);
  await connection.query
    .updateTable('purchaseInvoices')
    .set({ isSupplierAdjustment: true })
    .where('id', '=', adjustment)
    .execute();
  return adjustment;
}

/** A draft receipt of what an invoice still waits for; the person says what really came. */
export async function createArrivalReceipt(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  id: string,
  setWarehouse?: string,
): Promise<string> {
  const invoice = await head(connection, id);
  // Goods of an order line that was received since are not waited for: no second receipt of them.
  const named = await rowsOf(connection, id);
  const lineIds = named.flatMap((row) => text(row.purchaseOrderItem) ?? []);
  const orderLines = lineIds.length
    ? await connection.query
        .selectFrom('purchaseOrderItems')
        .selectAll()
        .where('id', 'in', lineIds)
        .execute<Row>()
    : [];
  const byLine = new Map(orderLines.map((line) => [String(line.id), line]));
  const elsewhere = await awaitedByOthers(connection, orderLines, id);
  const rows = named
    .map((row): Row => ({
      ...row,
      awaitingQty: stillWaitable(
        row,
        byLine.get(text(row.purchaseOrderItem) ?? ''),
        elsewhere,
      ),
    }))
    .filter((row) => numberOf(row.awaitingQty) > 0);
  if (!rows.length)
    refuse('PURCHASING_PR_NOT_AWAITED', 'No invoice waits for these goods.');
  const items = await readItems(
    connection,
    rows.map((row) => String(row.itemCode)),
  );
  // Where the part that came already went, for the rows matched to a receipt.
  const matched = rows.flatMap((row) => text(row.purchaseReceiptItem) ?? []);
  const received = new Map(
    (matched.length
      ? await connection.query
          .selectFrom('purchaseReceiptItems')
          .select(['id', 'warehouse'])
          .where('id', 'in', matched)
          .execute<Row>()
      : []
    ).map((row) => [String(row.id), text(row.warehouse)]),
  );
  const orders = [
    ...new Set(rows.flatMap((row) => text(row.purchaseOrder) ?? [])),
  ];
  const created = await documents.create(caller, 'purchaseReceipt', {
    values: {
      supplier: String(invoice.supplier),
      postingDate: today(),
      setWarehouse: setWarehouse ?? text(invoice.setWarehouse),
    },
    sources: orders.map((order) => ({ type: 'purchaseOrder', id: order })),
    lines: {
      items: rows.map((row) => ({
        values: {
          itemCode: String(row.itemCode),
          qty: numberOf(row.awaitingQty),
          uom: text(row.uom),
          conversionFactor: numberOf(row.conversionFactor) || 1,
          warehouse:
            text(row.warehouse) ??
            setWarehouse ??
            text(invoice.setWarehouse) ??
            received.get(String(row.purchaseReceiptItem)) ??
            items.get(String(row.itemCode))?.defaultWarehouse ??
            null,
          purchaseInvoiceItem: String(row.id),
        },
        ...(text(row.purchaseOrderItem)
          ? {
              source: {
                type: 'purchaseOrder',
                id: String(row.purchaseOrder),
                lineId: String(row.purchaseOrderItem),
              },
            }
          : {}),
      })),
    },
  });
  return String(created.id);
}
