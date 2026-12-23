import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import {
  bypassesOrderCheck,
  checkCreditLimit,
} from '../accounting/credit-limit.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { readSettings } from '../accounting/settings.js';
import { docKey, type DocumentTypeDefinition } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { writeDeliveredWithInvoices, writeNotesInvoiced } from './invoice-progress.js';
import {
  assertReturnable,
  returnNoteVoucher,
  writeReturnedOfNotes,
} from './return-note.js';
import type { BeforeApprovalHook } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import type { ProcessEngine } from '../process/engine.js';
import { COUNTED_STATUSES } from '../process/declaration.js';
import { lockEntries } from '../process/progress.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { readStockContext } from '../stock/context.js';
import {
  buildStockGl,
  toPostingLines,
  type StockGlComposer,
} from '../stock/gl.js';
import type { StockEntryDraft, StockVoucher } from '../stock/ledger.js';
import { EVERYTHING } from '../stock/reports-shared.js';
import { parseSerials } from '../stock/serials.js';
import { suggestBatches } from '../stock/traceability.js';
import { timeNow } from '../stock/voucher-common.js';
import {
  voucherLedger,
  withoutCost,
} from '../stock/voucher-figures.js';
import { DELIVERY_NOTE, SALES_ORDER } from './documents.js';
import { headLocation } from './locations.js';
import { documentsBelow, linesRule, rightsOf } from './rules.js';
import {
  assertCustomerUsable,
  lineField,
  readCustomer,
  readItems,
  refuse,
  type Row,
  type SalesDeps,
} from './shared.js';

/**
 * The delivery note (docs/design/ban-hang-fields/dot-2-giao-hang.md): the goods that leave a warehouse for a customer. Approving it
 * writes the stock ledger (`deliveryVoucher`, through `registerStockVoucherType`), reads the cost of what left back onto the lines
 * (`incomingRate`), writes what the order has delivered (`writeDelivered`) and, for a company that keeps stock by `perpetual`, has the
 * posting path write Nợ 632 / Có 155 or 156. It writes no revenue: the invoice does (dot 3).
 */

/** The states a delivery note counts from: what is delivered is what an approved note says, not a draft, not a cancelled one. */
const COUNTED = [...COUNTED_STATUSES];

async function headerOf(
  tx: DatabaseConnection,
  id: string,
): Promise<Row | undefined> {
  return tx.query
    .selectFrom('deliveryNotes')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
}

async function itemsOf(tx: DatabaseConnection, id: string): Promise<Row[]> {
  return tx.query
    .selectFrom('deliveryNoteItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

/** 632 "Giá vốn hàng bán": where the cost of what was delivered goes (an item's own account on the line wins). */
async function costOfGoodsAccount(tx: DatabaseConnection): Promise<string> {
  const row = await tx.query
    .selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', '=', '632')
    .where('isGroup', '=', false)
    .executeTakeFirst<Row>();
  const account =
    text(row?.id) ??
    (await readStockContext(tx)).company.stockAdjustmentAccount;
  if (!account)
    throw new DocumentError(
      'SALES_SETUP_INCOMPLETE',
      'The setup of Bán hàng is not complete.',
    );
  return account;
}

/** The other side of a delivery's stock entry: the account the line names, else 632. */
export function deliveryComposer(): StockGlComposer {
  const lineOf = async (
    tx: DatabaseConnection,
    id: string,
    detail: string | null,
  ): Promise<Row | undefined> =>
    detail
      ? tx.query
          .selectFrom('deliveryNoteItems')
          .select(['expenseAccount', 'costCenter'])
          .where('id', '=', detail)
          .where('documentId', '=', id)
          .executeTakeFirst<Row>()
      : undefined;
  return {
    async counterAccount(tx, voucher, row) {
      const line = await lineOf(tx, voucher.id, row.voucherDetailNo);
      return text(line?.expenseAccount) ?? (await costOfGoodsAccount(tx));
    },
    async costCenter(tx, voucher, row) {
      return text(
        (await lineOf(tx, voucher.id, row.voucherDetailNo))?.costCenter,
      );
    },
  };
}

/** The accounting of the type: the posting path reads the entries of the stock rows (nothing here works a number out). */
export const deliveryAccounting: NonNullable<
  DocumentTypeDefinition['accounting']
> = {
  postingDate: 'postingDate',
  balanceAllowance: 'half',
  build: async (context) =>
    toPostingLines(
      await buildStockGl(context.connection, {
        type: DELIVERY_NOTE,
        id: String(context.record.id),
      }),
    ),
};

/** The orders the lines of a note name. */
const ordersOf = (items: readonly Row[]): string[] => [
  ...new Set(items.flatMap((row) => text(row.againstSalesOrder) ?? [])),
];

/** The rules of the note: its lines are built like an order's, its day and time are filled when nobody typed them. */
export function deliveryRules(deps: SalesDeps): DocumentRules {
  return {
    prepare: (caller) => rightsOf(deps, caller.userId),
    lines: linesRule('delivery', deps),
    beforeCreate: async ({ tx }, values) => {
      values.postingDate ??= companyToday();
      values.postingTime ??= timeNow();
      if (!flag(values.isReturn)) {
        values.isReturn = false;
        values.returnAgainst = null;
        values.returnReason = null;
      }
      // Bán hàng dot 6: a note made with no place is made from the head office.
      // (Not when `salesTaxLocations` is off: the note has no place then.)
      if (
        !text(values.businessLocation) &&
        !(await deps.closed(tx)).has('salesTaxLocations')
      ) {
        const head = await headLocation(tx);
        if (head) values.businessLocation = head;
      }
    },
    // A return takes the number of the note it returns with a suffix: PGH-2026-00137-TH1, -TH2 (dot-4-tra-hang.md 1).
    fixedNumber: {
      applies: (values) =>
        flag(values.isReturn) && Boolean(text(values.returnAgainst)),
      next: async (tx, values) => {
        const sourceId = String(values.returnAgainst);
        // Two returns of one note made together take one after the other.
        await lockEntries(tx, [docKey(DELIVERY_NOTE, sourceId)]);
        const source = await headerOf(tx, sourceId);
        const base = text(source?.number);
        if (!source || !base)
          return refuse(
            'SALES_RETURN_SOURCE',
            'Choose the delivery note the goods came from.',
            'returnAgainst',
          );
        const made = await tx.query
          .selectFrom('deliveryNotes')
          .select(['number'])
          .where('returnAgainst', '=', sourceId)
          .where('isReturn', '=', true)
          .execute<Row>();
        const last = made.reduce((max, row) => {
          const found = /-TH(\d+)$/u.exec(text(row.number) ?? '');
          return found ? Math.max(max, Number(found[1])) : max;
        }, 0);
        return `${base}-TH${last + 1}`;
      },
    },
    // What a note is does not change once it is made: a delivery never turns into a return, a return never names another note.
    beforeUpdate: (_context, { values }) => {
      delete values.isReturn;
      delete values.returnAgainst;
      return Promise.resolve();
    },
  };
}

/**
 * What a note checks before it is approved (delivery_note.py `so_required`:290, `check_credit_limit`:616, selling_controller.py
 * `check_sales_order_on_hold_or_close`:663, status_updater.py `check_overflow_with_allowance`:552). Runs in the step's transaction; a
 * refusal rolls the step back.
 */
export function deliveryApproval(deps: SalesDeps): BeforeApprovalHook {
  return async (caller, { id }) => {
    const tx = deps.connection();
    const record = await headerOf(tx, id);
    if (!record) return;
    // A return takes goods back: what it may take is read again under the locks (return-note.ts), nothing of a delivery applies.
    if (flag(record.isReturn)) {
      await assertReturnable(tx, record, await itemsOf(tx, id));
      return;
    }
    const customerId = String(record.customer);
    assertCustomerUsable(await readCustomer(tx, customerId));
    const items = await itemsOf(tx, id);
    if (!items.length)
      refuse('SALES_NO_ITEMS', 'The delivery note has no item line.', 'lines');
    const selling = await readSettingsGroup(tx, 'selling');
    const goods = await readItems(
      tx,
      items.map((row) => String(row.itemCode)),
    );
    for (const [index, row] of items.entries()) {
      const item = goods.get(String(row.itemCode));
      const name = text(row.itemName) ?? item?.name ?? '';
      if (!(numberOf(row.qty) > 0))
        refuse(
          'SALES_QTY',
          `Row ${index + 1}: the quantity must be above zero.`,
          lineField(index, 'qty'),
          { item: name },
        );
      if (selling.soRequired === true && !text(row.againstSalesOrder))
        refuse(
          'SALES_ORDER_REQUIRED',
          `A sales order is required for ${name}.`,
          lineField(index, 'itemCode'),
          { item: name },
        );
      if (item?.isStockItem && !text(row.warehouse))
        refuse(
          'SALES_WAREHOUSE_REQUIRED',
          `Choose the warehouse that delivers ${name}.`,
          lineField(index, 'warehouse'),
          { item: name },
        );
    }

    // The orders of the lines: confirmed and not on hold or closed; the note does not go past what each line asks for.
    const orderIds = ordersOf(items);
    if (orderIds.length) {
      // Two people approving two notes of one order wait for each other here.
      await lockEntries(
        tx,
        orderIds.map((order) => docKey(SALES_ORDER, order)),
      );
      const heads = await tx.query
        .selectFrom('salesOrders')
        .select(['id', 'number', 'status'])
        .where('id', 'in', orderIds)
        .execute<Row>();
      for (const head of heads) {
        const number = text(head.number) ?? '';
        const status = String(head.status);
        if (status === 'paused' || status === 'closed')
          refuse(
            'SALES_ORDER_ON_HOLD',
            `Order ${number} is on hold or closed.`,
            undefined,
            { number },
          );
        if (!['approved', 'active', 'completed'].includes(status))
          refuse(
            'SALES_ORDER_NOT_DELIVERABLE',
            `Order ${number} is not confirmed or was cancelled.`,
            undefined,
            { number },
          );
      }
      const lines = await tx.query
        .selectFrom('salesOrderItems')
        .select(['id', 'qty', 'deliveredQty'])
        .where('documentId', 'in', orderIds)
        .execute<Row>();
      const byId = new Map(lines.map((line) => [String(line.id), line]));
      const allowance = numberOf(selling.overDeliveryAllowance);
      const role = text(selling.overDeliveryRole);
      const exempt = role ? await deps.holdsRole(caller.userId, role) : false;
      const added = new Map<string, number>();
      for (const [index, row] of items.entries()) {
        const detail = text(row.soDetail);
        const line = detail ? byId.get(detail) : undefined;
        const item = goods.get(String(row.itemCode));
        // Services are done when they are billed: no limit on what the note says of them.
        if (!detail || !line || !item?.isStockItem) continue;
        const asked = numberOf(line.qty);
        const before = numberOf(line.deliveredQty) + (added.get(detail) ?? 0);
        const qty = numberOf(row.qty);
        added.set(detail, (added.get(detail) ?? 0) + qty);
        if (exempt || before + qty <= asked * (1 + allowance / 100) + 1e-6)
          continue;
        const left = roundTo(Math.max(asked - before, 0), 6);
        refuse(
          'SALES_OVER_DELIVERY',
          `${text(row.itemName) ?? item.name}: delivering ${qty}, the order still waits for ${left}.`,
          lineField(index, 'qty'),
          { item: text(row.itemName) ?? item.name, qty, remaining: left },
        );
      }
    }

    // delivery_note.py `check_credit_limit`: not for a note billed in full; with the check bypassed at the order every note is
    // checked, else only a note with a line that belongs to no order. Its own share is added: a draft is in no sum yet.
    if (numberOf(record.progressInvoiced) < 100) {
      const bypassed = await bypassesOrderCheck(tx, customerId);
      const free = items.some(
        (row) => !text(row.againstSalesOrder) && !text(row.againstSalesInvoice),
      );
      if (bypassed || free) {
        const settings = await readSettings(deps.connection());
        const controller = text(settings.creditController)
          ? await deps.holdsRole(
              caller.userId,
              String(settings.creditController),
            )
          : false;
        await checkCreditLimit(
          tx,
          customerId,
          (numberOf(record.baseGrandTotal) *
            (100 - numberOf(record.progressInvoiced))) /
            100,
          {
            isCreditController: controller,
            exclude: { type: 'deliveryNote', id },
          },
        );
      }
    }
  };
}

/**
 * The stock rows a note asks of the ledger (docs/design/ban-hang-fields/dot-2-giao-hang.md 5): every line of an item kept in stock
 * issues its stock quantity from its warehouse. An item kept by batch that names none takes the lots that expire first (or came in first,
 * by Thiết lập kho); one kept by serial number names its serials, or the ledger takes the oldest. A service line is no stock row.
 */
export async function deliveryVoucher(
  tx: DatabaseConnection,
  id: string,
): Promise<StockVoucher> {
  const record = await headerOf(tx, id);
  if (!record)
    throw new DocumentError(
      'INVALID_VALUE',
      'The delivery note does not exist.',
    );
  const items = await itemsOf(tx, id);
  // A return puts the goods back at the cost they left at (dot-4-tra-hang.md 5.1).
  if (flag(record.isReturn)) return returnNoteVoucher(tx, record, items);
  let postingDate = text(record.postingDate)?.slice(0, 10) ?? companyToday();
  let postingTime = text(record.postingTime) ?? timeNow();
  // The day of the stock ledger is the day the goods left: now, unless the person set the day and time on purpose.
  if (!flag(record.setPostingTime)) {
    postingDate = companyToday();
    postingTime = timeNow();
    await tx.query
      .updateTable('deliveryNotes')
      .set({ postingDate, postingTime })
      .where('id', '=', id)
      .execute();
  }
  const goods = await readItems(
    tx,
    items.map((row) => String(row.itemCode)),
  );
  const batched = await batchItems(tx, items);
  const entries: StockEntryDraft[] = [];
  for (const row of items) {
    if (!goods.get(String(row.itemCode))?.isStockItem) continue;
    const qty = roundTo(
      numberOf(row.stockQty) ||
        numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
      9,
    );
    if (!(qty > 0)) continue;
    const warehouse = String(row.warehouse);
    const project = text(row.project);
    const batchNo = text(row.batchNo);
    const base = {
      itemCode: String(row.itemCode),
      warehouse,
      voucherDetailNo: String(row.id),
      project,
    };
    if (!batchNo && batched.has(String(row.itemCode))) {
      const picks = (
        await suggestBatches(tx, EVERYTHING, {
          warehouse,
          lines: [{ itemCode: String(row.itemCode), qty }],
        })
      )[0]?.picks;
      let left = qty;
      for (const pick of picks ?? []) {
        const take = Math.min(left, pick.qty);
        if (!(take > 0)) continue;
        entries.push({ ...base, actualQty: -take, batchNo: pick.batchNo });
        left = roundTo(left - take, 9);
      }
      if (picks?.length === 1)
        await tx.query
          .updateTable('deliveryNoteItems')
          .set({ batchNo: picks[0].batchNo })
          .where('id', '=', String(row.id))
          .execute();
      // What no lot can give goes on with no lot, and the ledger says which row is short.
      if (left > 1e-9) entries.push({ ...base, actualQty: -left });
      continue;
    }
    entries.push({
      ...base,
      actualQty: -qty,
      batchNo,
      serialNos: parseSerials(row.serialNo),
    });
  }
  return {
    voucherType: DELIVERY_NOTE,
    voucherId: id,
    voucherNumber: text(record.number),
    postingDate,
    postingTime,
    entries,
    expired: 'block',
    serialLineTable: 'deliveryNoteItems',
  };
}

/** The items of the lines that are kept by batch. */
async function batchItems(
  tx: DatabaseConnection,
  items: readonly Row[],
): Promise<Set<string>> {
  const codes = [...new Set(items.map((row) => String(row.itemCode)))];
  if (!codes.length) return new Set();
  const rows = await tx.query
    .selectFrom('items')
    .select(['id', 'hasBatchNo'])
    .where('id', 'in', codes)
    .execute<Row>();
  return new Set(
    rows.filter((row) => flag(row.hasBatchNo)).map((row) => String(row.id)),
  );
}

/**
 * What an order has delivered, in the unit of its lines: from the approved notes that name the line (status_updater.py
 * `update_qty`). Written under the order's lock; the engine does not write it (`takenFrom` leaves the column to the type).
 */
export async function writeDelivered(
  tx: DatabaseConnection,
  orderIds: readonly string[],
): Promise<void> {
  const ids = [...new Set(orderIds)];
  if (!ids.length) return;
  await lockEntries(
    tx,
    ids.map((order) => docKey(SALES_ORDER, order)),
  );
  for (const orderId of ids) {
    const lines = await tx.query
      .selectFrom('salesOrderItems')
      .select(['id', 'deliveredQty', 'returnedQty'])
      .where('documentId', '=', orderId)
      .execute<Row>();
    const rows = await tx.query
      .selectFrom('deliveryNoteItems')
      .innerJoin(
        'deliveryNotes',
        'deliveryNotes.id',
        'deliveryNoteItems.documentId',
      )
      .select([
        'deliveryNoteItems.soDetail as soDetail',
        'deliveryNoteItems.qty as qty',
        'deliveryNotes.isReturn as isReturn',
      ])
      .where('deliveryNoteItems.againstSalesOrder', '=', orderId)
      .where('deliveryNotes.status', 'in', COUNTED)
      .execute<Row>();
    // A return holds its quantity negative: what it gives back lowers what the order has delivered, and is kept as "Đã trả"
    // (status_updater.py: the return counts with its own sign; `returnedQty` of the order line).
    const sums = new Map<string, number>();
    const back = new Map<string, number>();
    for (const row of rows) {
      const key = text(row.soDetail);
      if (!key) continue;
      sums.set(key, (sums.get(key) ?? 0) + numberOf(row.qty));
      if (flag(row.isReturn))
        back.set(key, (back.get(key) ?? 0) - numberOf(row.qty));
    }
    for (const line of lines) {
      const next = roundTo(sums.get(String(line.id)) ?? 0, 9);
      const returned = roundTo(back.get(String(line.id)) ?? 0, 9);
      if (
        Math.abs(next - numberOf(line.deliveredQty)) < 1e-9 &&
        Math.abs(returned - numberOf(line.returnedQty)) < 1e-9
      )
        continue;
      await tx.query
        .updateTable('salesOrderItems')
        .set({ deliveredQty: next, returnedQty: returned })
        .where('id', '=', String(line.id))
        .execute();
    }
  }
}

/**
 * After the ledger rows of an approval are written (or taken back by a cancel): the cost of each line read from the ledger
 * (selling_controller.py `set_incoming_rate`:702), the cost of the whole note, and what the orders have delivered.
 */
export async function afterDeliveryStep(
  tx: DatabaseConnection,
  engine: ProcessEngine | null,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  const items = await itemsOf(tx, step.id);
  const record = await headerOf(tx, step.id);
  if (!step.cancelling && record) {
    const context = await readStockContext(tx);
    const places = context.precision.money;
    const knex = await tx.client<Knex>();
    const rows: Row[] = await knex('stock_ledger_entries')
      .where({
        voucher_type: DELIVERY_NOTE,
        voucher_no: step.id,
        is_cancelled: false,
      })
      .select('voucher_detail_no', 'actual_qty', 'stock_value_difference');
    let total = 0;
    for (const item of items) {
      const mine = rows.filter((row) => row.voucher_detail_no === item.id);
      if (!mine.length) continue;
      const value = mine.reduce(
        (sum, row) => sum + Math.abs(numberOf(row.stock_value_difference)),
        0,
      );
      const moved = mine.reduce(
        (sum, row) => sum + Math.abs(numberOf(row.actual_qty)),
        0,
      );
      total += value;
      await tx.query
        .updateTable('deliveryNoteItems')
        .set({ incomingRate: moved ? roundTo(value / moved, places + 3) : 0 })
        .where('id', '=', String(item.id))
        .execute();
    }
    await tx.query
      .updateTable('deliveryNotes')
      .set({ costOfGoods: roundTo(total, places) })
      .where('id', '=', step.id)
      .execute();
  }
  // What came back: "Đã trả" and the share returned of the note it returns, and what is left of it to bill.
  const against = text(record?.returnAgainst);
  if (record && flag(record.isReturn) && against) {
    await lockEntries(tx, [docKey(DELIVERY_NOTE, against)]);
    await writeReturnedOfNotes(tx, [against]);
    await writeNotesInvoiced(tx, [against]);
  }
  const orders = ordersOf(items);
  if (!orders.length) return;
  // What invoices that took goods out added is kept: `writeDelivered` alone would erase it (invoice-progress.ts).
  await writeDeliveredWithInvoices(tx, orders);
  await engine?.settle(
    tx,
    orders.map((order) => docKey(SALES_ORDER, order)),
    {
      type: DELIVERY_NOTE,
      id: step.id,
      number: text(record?.number),
    },
  );
}

/**
 * Before a note is cancelled (delivery_note.py `on_cancel`:584): its orders are not on hold or closed, and no document stands below it
 * (`check_next_docstatus`:656: an invoice already approved from it).
 */
export async function beforeDeliveryCancel(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const items = await itemsOf(tx, id);
  const orders = ordersOf(items);
  if (orders.length) {
    const heads = await tx.query
      .selectFrom('salesOrders')
      .select(['number', 'status'])
      .where('id', 'in', orders)
      .execute<Row>();
    for (const head of heads)
      if (head.status === 'paused' || head.status === 'closed')
        refuse(
          'SALES_ORDER_ON_HOLD',
          `Order ${text(head.number) ?? ''} is on hold or closed.`,
          undefined,
          { number: text(head.number) ?? '' },
        );
  }
  const below = await documentsBelow(tx, DELIVERY_NOTE, id);
  if (below.length) {
    const list = below.join(', ');
    refuse(
      'SALES_HAS_NEXT_DOC',
      `The note already has ${list}. Cancel these first.`,
      undefined,
      { number: list },
    );
  }
}

/**
 * The stock ledger rows a delivery note wrote (empty for a draft). Needs view on the note; the money (the value moved and the rate)
 * needs the "Giá mua, giá vốn" group, else it is left blank.
 */
export async function deliveryLedger(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  id: string,
): Promise<{ readonly rows: readonly Row[] }> {
  if (!(await documents.canView(caller, DELIVERY_NOTE, id)))
    throw new DocumentError('ACTION_DENIED', 'You may not do this.');
  const access = await documents.fieldAccess(caller, DELIVERY_NOTE);
  // The ledger holds the cost of the goods, never the selling price.
  const priced = (access.levels.get('cost') ?? 'edit') !== 'hidden';
  const found = await voucherLedger(connection, { type: DELIVERY_NOTE, id });
  const rows = found.rows.map((row): Row => ({ ...row }));
  return priced ? { rows } : withoutCost({ rows });
}
