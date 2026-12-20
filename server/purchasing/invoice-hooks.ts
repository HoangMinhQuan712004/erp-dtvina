import type { DatabaseConnection } from '@nocobase/db';

import type { InvoicePostingHooks } from '../accounting/invoice-build.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { parseSerials } from '../stock/serials.js';
import type { PostingService } from '../accounting/posting.js';
import type { ProcessEngine } from '../process/engine.js';
import { captureGoods, type GoodsDeps } from './capture.js';
import { writeInvoiced } from './invoiced.js';
import {
  closeTransit,
  createTransit,
  lastMonthEnd,
  monthEndOf,
} from './transit.js';
import { refuse, type Row } from './shared.js';

/** What posting a purchase invoice does to the goods: the warehouse, the orders and the receipts it names. */

const rowsOf = (tx: DatabaseConnection, id: string): Promise<Row[]> =>
  tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

const timeNow = (): string =>
  new Date().toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour12: false,
  });

/** "Nhập kho luôn": the rows with a warehouse enter the stock at what their entries debit. */
async function receiveWithInvoice(
  deps: GoodsDeps,
  tx: DatabaseConnection,
  invoice: Row,
  rows: readonly Row[],
  actorId: string | null,
): Promise<void> {
  const entries = rows.flatMap((row) => {
    const qty = roundTo(
      numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
      9,
    );
    if (!text(row.warehouse) || !(qty > 0)) return [];
    return [
      {
        itemCode: String(row.itemCode),
        warehouse: String(row.warehouse),
        actualQty: qty,
        incomingRate: numberOf(row.provisionalAmount) / qty,
        voucherDetailNo: String(row.id),
        project: text(row.project) ?? text(invoice.project),
        batchNo: text(row.batchNo),
        manufacturingDate: dateText(row.manufacturingDate),
        expiryDate: dateText(row.expiryDate),
        supplier: text(invoice.supplier),
        serialNos: parseSerials(row.serialNo),
      },
    ];
  });
  if (!entries.length) return;
  await deps.stock().post(tx, {
    voucherType: 'purchaseInvoice',
    voucherId: String(invoice.id),
    voucherNumber: text(invoice.number),
    postingDate: dateText(invoice.postingDate) ?? '',
    postingTime: text(invoice.postingTime) ?? timeNow(),
    actorId,
    entries,
    serialLineTable: 'purchaseInvoiceItems',
  });
}

/** A supplier's adjusting invoice answers the wait of the invoice it corrects, and its cancellation brings it back. */
async function markAdjusted(
  tx: DatabaseConnection,
  adjustment: Row,
  done: boolean,
): Promise<void> {
  if (!flag(adjustment.isSupplierAdjustment)) return;
  await tx.query
    .updateTable('purchaseInvoices')
    .set({ awaitingAdjustment: !done })
    .where('id', '=', String(adjustment.returnAgainst))
    .execute();
}

export function goodsHooks(
  deps: GoodsDeps,
  engine: () => ProcessEngine | null,
  posting: () => PostingService,
): InvoicePostingHooks {
  return {
    captureGoods: (context, header, lines, spec) =>
      captureGoods(deps, context, header, lines, spec),
    afterPost: async (tx, invoice, spec, step) => {
      if (spec.kind !== 'purchase') return;
      const id = String(invoice.id);
      const record = await tx.query
        .selectFrom('purchaseInvoices')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<Row>();
      if (!record) return;
      if (flag(record.goodsCaptured) && flag(record.updateStock))
        await receiveWithInvoice(
          deps,
          tx,
          record,
          await rowsOf(tx, id),
          step?.actorId ?? null,
        );
      await writeInvoiced(tx, id, engine());
      await markAdjusted(tx, record, true);
      // Dated in a month already over: what waits is entered on 151 at once, not by the next run of the job.
      const posted = dateText(record.postingDate) ?? '';
      if (posted && monthEndOf(posted) <= lastMonthEnd())
        await createTransit(
          tx,
          posting(),
          id,
          monthEndOf(posted),
          step?.actorId ?? null,
        );
    },
    afterCancel: async (tx, invoice, spec, step) => {
      if (spec.kind !== 'purchase') return;
      const id = String(invoice.id);
      const rows = await rowsOf(tx, id);
      // Goods of this invoice that arrived later went in by their own receipt: that one is cancelled first.
      const later = await tx.query
        .selectFrom('purchaseReceiptItems')
        .innerJoin(
          'purchaseReceipts',
          'purchaseReceipts.id',
          'purchaseReceiptItems.documentId',
        )
        .select(['purchaseReceipts.number as number'])
        .where('purchaseReceiptItems.purchaseInvoice', '=', id)
        .where('purchaseReceiptItems.purchaseInvoiceItem', 'is not', null)
        .where('purchaseReceipts.status', 'in', [
          'approved',
          'active',
          'completed',
        ])
        .execute<Row>();
      if (later.length) {
        const list = [...new Set(later.map((row) => String(row.number)))].join(
          ', ',
        );
        refuse(
          'PURCHASING_PI_RECEIVED_LATER',
          `The goods were received by ${list}: cancel it first.`,
          undefined,
          { list },
        );
      }
      const record = await tx.query
        .selectFrom('purchaseInvoices')
        .select(['goodsCaptured'])
        .where('id', '=', id)
        .executeTakeFirst<Row>();
      // The goods received with the invoice, and the value it changed on goods received before.
      if (
        flag(record?.goodsCaptured) &&
        rows.some((row) => text(row.warehouse) || text(row.stockSpread))
      )
        await deps.stock().cancel(tx, {
          voucherType: 'purchaseInvoice',
          voucherId: id,
          actorId: step?.actorId ?? null,
        });
      await closeTransit(tx, id);
      const own = await tx.query
        .selectFrom('purchaseInvoices')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<Row>();
      if (own) await markAdjusted(tx, own, false);
      await writeInvoiced(tx, id, engine());
    },
  };
}
