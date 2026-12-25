import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import type { PostingLine } from '../accounting/posting-types.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { ProcessEngine } from '../process/engine.js';
import { readStockContext } from '../stock/context.js';
import {
  buildStockGl,
  InventoryAccounts,
  toPostingLines,
  type StockGlComposer,
} from '../stock/gl.js';
import {
  LEDGER_TABLE,
  type StockEntryDraft,
  type StockLedgerService,
  type StockVoucher,
} from '../stock/ledger.js';
import { EVERYTHING } from '../stock/reports-shared.js';
import { parseSerials } from '../stock/serials.js';
import { suggestBatches } from '../stock/traceability.js';
import { timeNow } from '../stock/voucher-common.js';
import type { BeforeApprovalHook } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { SALES_INVOICE } from './documents.js';
import { refuseInvoice } from './invoice-errors.js';
import { assertSalesInvoiceQuantities } from './invoice-chain.js';
import { writeSalesInvoiced } from './invoice-progress.js';
import { writeReturnedOfInvoices } from './return-invoice.js';
import { readItems, type Row, type SalesDeps } from './shared.js';

/**
 * An invoice that takes the goods out (docs/design/ban-hang-fields/dot-3-hoa-don.md 4.2 and 4.3, `updateStock`): the stock ledger rows and
 * the cost of what left, the same way a delivery note writes them (`delivery.ts`). The entries of the revenue are the invoice's own
 * (`buildInvoiceLines`); what this file adds is the other half the way ERPNext's sales invoice posts it
 * (`SalesInvoiceGLComposer`, `get_stock_ledger_entries` side): Nợ 632 (or the account the line names) / Có the stock account of the item's
 * warehouse (TT99 TK 632 and TT133 Điều 62), only when the company keeps stock by `perpetual` (`buildStockGl` writes nothing for a company
 * that counts at the end of the period: its cost of goods is entered by the closing of the period).
 *
 * Wiring (the provider, with the hook of `invoice-build.ts`): `useStockGlComposer('salesInvoice', salesInvoiceComposer())`, and the hooks of
 * `salesStockHooks`, whose `extraLines` the builder appends to the lines of the invoice.
 */

export interface SalesStockDeps extends SalesDeps {
  readonly stock: () => StockLedgerService;
}

async function headerOf(
  tx: DatabaseConnection,
  id: string,
): Promise<Row | undefined> {
  return tx.query
    .selectFrom('salesInvoices')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
}

async function itemsOf(tx: DatabaseConnection, id: string): Promise<Row[]> {
  return tx.query
    .selectFrom('salesInvoiceItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

/** 632 "Giá vốn hàng bán": where the cost of what left goes (an item's own account on the line wins). */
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

/**
 * The other side of the invoice's stock entries: the account the line names, else 632. `ownEntries`: the revenue of the invoice is its
 * own, so a repost of the stock never rewrites the whole voucher; `entered` says what the entry of a line took off the stock, so the
 * repost moves only what the ledger now holds differently (as `purchaseInvoice` does, `providers/purchasing-documents.ts`).
 */
export function salesInvoiceComposer(): StockGlComposer {
  const lineOf = async (
    tx: DatabaseConnection,
    id: string,
    detail: string | null,
  ): Promise<Row | undefined> =>
    detail
      ? tx.query
          .selectFrom('salesInvoiceItems')
          .select(['expenseAccount', 'costCenter'])
          .where('id', '=', detail)
          .where('documentId', '=', id)
          .executeTakeFirst<Row>()
      : undefined;
  return {
    ownEntries: true,
    async counterAccount(tx, voucher, row) {
      const line = await lineOf(tx, voucher.id, row.voucherDetailNo);
      return text(line?.expenseAccount) ?? (await costOfGoodsAccount(tx));
    },
    async costCenter(tx, voucher, row) {
      return text(
        (await lineOf(tx, voucher.id, row.voucherDetailNo))?.costCenter,
      );
    },
    async entered(tx, voucher, row) {
      const context = await readStockContext(tx);
      const knex = await tx.client<Knex>();
      const stock = await new InventoryAccounts(knex, context).of(
        row.itemCode,
        row.warehouse,
      );
      const lines: Row[] = await knex('gl_entries')
        .where({
          voucher_type: voucher.type,
          voucher_no: voucher.id,
          is_cancelled: false,
          account: stock,
          voucher_detail_no: row.voucherDetailNo,
        })
        .select('debit', 'credit');
      if (!lines.length) return null;
      return roundTo(
        lines.reduce(
          (sum, line) => sum + numberOf(line.debit) - numberOf(line.credit),
          0,
        ),
        context.precision.money,
      );
    },
  };
}

/**
 * The stock rows an invoice asks of the ledger: every line of an item kept in stock issues its stock quantity from its warehouse, as a
 * delivery note does. An item kept by batch that names none takes the lots that expire first; one kept by serial number names its
 * serials. A service line is no stock row. A return that takes the goods back puts them into the warehouse at the cost they left at
 * (`returnInvoiceVoucher`).
 */
export async function salesInvoiceVoucher(
  tx: DatabaseConnection,
  id: string,
): Promise<StockVoucher> {
  const record = await headerOf(tx, id);
  if (!record)
    refuseInvoice('SALES_INVOICE_LINE_MISMATCH', 'The invoice does not exist.');
  const head = record;
  const items = await itemsOf(tx, id);
  const base = {
    voucherType: SALES_INVOICE,
    voucherId: id,
    voucherNumber: text(head.number),
    postingDate: dateText(head.postingDate) ?? companyToday(),
    postingTime: text(head.postingTime) ?? timeNow(),
    expired: 'block' as const,
    serialLineTable: 'salesInvoiceItems',
  };
  if (!flag(head.updateStock)) return { ...base, entries: [] };
  if (flag(head.isReturn)) return returnInvoiceVoucher(tx, head, items, base);
  const goods = await readItems(
    tx,
    items.map((row) => String(row.itemCode)),
  );
  const batched = await batchItems(tx, items);
  const entries: StockEntryDraft[] = [];
  for (const row of items) {
    if (!goods.get(String(row.itemCode))?.isStockItem || flag(row.isFixedAsset))
      continue;
    const qty = roundTo(
      numberOf(row.stockQty) ||
        numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
      9,
    );
    if (!(qty > 0)) continue;
    const warehouse = String(row.warehouse);
    const draft = {
      itemCode: String(row.itemCode),
      warehouse,
      voucherDetailNo: String(row.id),
      project: text(row.project) ?? text(head.project),
    };
    const batchNo = text(row.batchNo);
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
        entries.push({ ...draft, actualQty: -take, batchNo: pick.batchNo });
        left = roundTo(left - take, 9);
      }
      if (picks?.length === 1)
        await tx.query
          .updateTable('salesInvoiceItems')
          .set({ batchNo: picks[0].batchNo })
          .where('id', '=', String(row.id))
          .execute();
      // What no lot can give goes on with no lot, and the ledger says which row is short.
      if (left > 1e-9) entries.push({ ...draft, actualQty: -left });
      continue;
    }
    entries.push({
      ...draft,
      actualQty: -qty,
      batchNo,
      serialNos: parseSerials(row.serialNo),
    });
  }
  return { ...base, entries };
}

/**
 * The stock rows of a return invoice that takes the goods back (dot-4-tra-hang.md 2.2 `updateStock`): every row of an item kept in stock
 * goes back into its warehouse at the cost the row it returns took it out at (`incomingRate` of that row, written by `writeInvoiceCost`).
 */
async function returnInvoiceVoucher(
  tx: DatabaseConnection,
  head: Row,
  items: readonly Row[],
  base: Omit<StockVoucher, 'entries' | 'expired'>,
): Promise<StockVoucher> {
  const goods = await readItems(
    tx,
    items.map((row) => String(row.itemCode)),
  );
  const sources = items.flatMap((row) => text(row.salesInvoiceItem) ?? []);
  const from = new Map(
    sources.length
      ? (
          await tx.query
            .selectFrom('salesInvoiceItems')
            .select(['id', 'incomingRate'])
            .where('id', 'in', sources)
            .execute<Row>()
        ).map((row) => [String(row.id), row])
      : [],
  );
  const entries: StockEntryDraft[] = [];
  let free = false;
  for (const row of items) {
    if (!goods.get(String(row.itemCode))?.isStockItem || flag(row.isFixedAsset))
      continue;
    const qty = roundTo(
      Math.abs(
        numberOf(row.stockQty) ||
          numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
      ),
      9,
    );
    if (!(qty > 0) || !text(row.warehouse)) continue;
    const rate = numberOf(from.get(text(row.salesInvoiceItem) ?? '')?.incomingRate);
    if (!(rate > 0)) free = true;
    entries.push({
      itemCode: String(row.itemCode),
      warehouse: String(row.warehouse),
      actualQty: qty,
      incomingRate: rate,
      voucherDetailNo: String(row.id),
      returnAgainstDetailNo: text(row.salesInvoiceItem),
      project: text(row.project) ?? text(head.project),
      batchNo: text(row.batchNo),
      serialNos: parseSerials(row.serialNo),
    });
  }
  // The goods come back: a batch past its expiry date is taken back all the same.
  return {
    ...base,
    expired: 'allow',
    entries,
    ...(free ? { allowZeroRate: true } : {}),
  };
}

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

/** Whether the ledger already holds live rows of this invoice (a repost builds the lines again and must not write them twice). */
async function hasLiveRows(
  tx: DatabaseConnection,
  id: string,
): Promise<boolean> {
  const knex = await tx.client<Knex>();
  const row: Row | undefined = await knex(LEDGER_TABLE)
    .where({ voucher_type: SALES_INVOICE, voucher_no: id, is_cancelled: false })
    .first('id');
  return Boolean(row);
}

/**
 * The cost of what left, read from the stock ledger and put back on the rows (selling_controller.py `set_incoming_rate`:702) and on the
 * head (`costOfGoods`). Reads the live rows, so a repost that moved the value is read again too.
 */
export async function writeInvoiceCost(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const context = await readStockContext(tx);
  const places = context.precision.money;
  const knex = await tx.client<Knex>();
  const rows: Row[] = await knex(LEDGER_TABLE)
    .where({ voucher_type: SALES_INVOICE, voucher_no: id, is_cancelled: false })
    .select('voucher_detail_no', 'actual_qty', 'stock_value_difference');
  let total = 0;
  for (const item of await itemsOf(tx, id)) {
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
      .updateTable('salesInvoiceItems')
      .set({ incomingRate: moved ? roundTo(value / moved, places + 3) : 0 })
      .where('id', '=', String(item.id))
      .execute();
  }
  await tx.query
    .updateTable('salesInvoices')
    .set({ costOfGoods: rows.length ? roundTo(total, places) : null })
    .where('id', '=', id)
    .execute();
}

/**
 * Writes the stock rows of an invoice that takes the goods out, once (a second call finds them and writes nothing), and the cost they
 * say. Called before the entries are built, since the cost lines are read from these rows.
 */
export async function ensureStockPosted(
  deps: SalesStockDeps,
  tx: DatabaseConnection,
  id: string,
  actorId: string | null,
): Promise<void> {
  if (await hasLiveRows(tx, id)) return;
  const voucher = await salesInvoiceVoucher(tx, id);
  if (!voucher.entries.length) return;
  await deps.stock().post(tx, { ...voucher, actorId });
  await writeInvoiceCost(tx, id);
}

/**
 * Nợ 632 / Có 155, 156 of what the invoice took out, from its live stock rows. Nothing for an invoice that takes nothing out and for a
 * company that counts at the end of the period.
 */
export async function salesCostLines(
  tx: DatabaseConnection,
  id: string,
): Promise<PostingLine[]> {
  return toPostingLines(await buildStockGl(tx, { type: SALES_INVOICE, id }));
}

/** An invoice with approved returns standing on it is not cancelled before them (sales_invoice.py `on_cancel`; dot-3 6, SALES_HAS_NEXT_DOC). */
export async function beforeSalesInvoiceCancel(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const returns = await tx.query
    .selectFrom('salesInvoices')
    .select(['id', 'number', 'status'])
    .where('returnAgainst', '=', id)
    .where('isReturn', '=', true)
    .execute<Row>();
  const open = returns.filter((row) => String(row.status) !== 'cancelled');
  if (!open.length) return;
  const list = open.map((row) => text(row.number) ?? String(row.id)).join(', ');
  refuseInvoice(
    'SALES_HAS_NEXT_DOC',
    `The invoice already has ${list}. Cancel these first.`,
    undefined,
    { list },
  );
}

/** The hooks of the posting path for the sales invoice that takes goods out and is made from orders and notes (`InvoicePostingHooks`). */
export interface SalesStockHooks {
  /** Before the lines are read: the stock rows are written (when the approval step has not), so the cost lines have something to read. */
  prepareLines(
    context: {
      readonly connection: DatabaseConnection;
      readonly record: Readonly<Record<string, unknown>>;
      readonly type: string;
    },
    spec: { readonly type: string },
  ): Promise<void>;
  /** The lines of the cost of goods, appended to the lines of the invoice. */
  extraLines(
    context: {
      readonly connection: DatabaseConnection;
      readonly record: Readonly<Record<string, unknown>>;
    },
    spec: { readonly type: string },
  ): Promise<PostingLine[]>;
  afterPost(
    tx: DatabaseConnection,
    invoice: Row,
    spec: { readonly type: string },
  ): Promise<void>;
  afterCancel(
    tx: DatabaseConnection,
    invoice: Row,
    spec: { readonly type: string },
    step?: { readonly actorId: string | null },
  ): Promise<void>;
}

/** An invoice that moves the stock: takes the goods out, or (a return) back in. */
const takesGoods = (
  record: Readonly<Record<string, unknown>>,
  spec: { readonly type: string },
): boolean => spec.type === SALES_INVOICE && flag(record.updateStock);

export function salesStockHooks(
  deps: SalesStockDeps,
  engine: () => ProcessEngine | null,
): SalesStockHooks {
  return {
    prepareLines: async (context, spec) => {
      if (!takesGoods(context.record, spec)) return;
      // The approval step writes the rows with the real approver (`salesInvoiceApproval`); this only catches a path that skipped it.
      await ensureStockPosted(
        deps,
        context.connection,
        String(context.record.id),
        null,
      );
    },
    extraLines: async (context, spec) =>
      takesGoods(context.record, spec)
        ? salesCostLines(context.connection, String(context.record.id))
        : [],
    afterPost: async (tx, invoice, spec) => {
      if (spec.type !== SALES_INVOICE) return;
      await writeSalesInvoiced(tx, String(invoice.id), engine(), {
        number: text(invoice.number),
      });
      // A return: "Đã trả" of the invoice it returns (dot 4).
      const against = text(invoice.returnAgainst);
      if (flag(invoice.isReturn) && against)
        await writeReturnedOfInvoices(tx, against, {
          include: String(invoice.id),
        });
    },
    afterCancel: async (tx, invoice, spec, step) => {
      if (spec.type !== SALES_INVOICE) return;
      const id = String(invoice.id);
      await beforeSalesInvoiceCancel(tx, id);
      if (await hasLiveRows(tx, id))
        await deps.stock().cancel(tx, {
          voucherType: SALES_INVOICE,
          voucherId: id,
          actorId: step?.actorId ?? null,
        });
      await writeSalesInvoiced(tx, id, engine(), {
        number: text(invoice.number),
      });
      const against = text(invoice.returnAgainst);
      if (flag(invoice.isReturn) && against)
        await writeReturnedOfInvoices(tx, against, { exclude: id });
    },
  };
}

/**
 * Before an invoice that takes goods out is approved, by a person or by the last approver of a flow: the stock rows are written with
 * the real approver, so the frozen date and the closed period of the stock (checked by the ledger for a person without the role) hold
 * for the invoice the way they do for a delivery note. Runs in the step's transaction; a refusal rolls the approval back.
 */
export function salesInvoiceApproval(deps: SalesStockDeps): BeforeApprovalHook {
  return async (caller, { id }) => {
    const tx = deps.connection();
    // First: what the order and the notes still have to bill, under their lock.
    await assertSalesInvoiceQuantities(tx, id);
    const record = await headerOf(tx, id);
    if (!record || !takesGoods(record, { type: SALES_INVOICE })) return;
    await ensureStockPosted(deps, tx, id, caller.userId);
  };
}
