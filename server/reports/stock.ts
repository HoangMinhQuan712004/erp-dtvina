/** Kho: nhập xuất tồn, sổ kho, lô và hạn dùng, hàng sắp hết. Stock value is cost money. */
import type { Knex } from 'knex';
import { upWhole, wholeUnitsOf } from '../catalogs/uom.js';

import { projectedOf } from '../purchasing/projected.js';
import { reorderNeed } from '../purchasing/reorder-need.js';
import { netMoves, voucherMoves } from '../stock/movements.js';
import { reachFor } from '../stock/reports-reach.js';
import {
  balancesAt,
  restrict,
  warehouseTree,
  type Reach,
} from '../stock/reports-shared.js';
import { outflowPerDay } from '../stock/traceability.js';
import { usableParts } from '../stock/usable.js';

import {
  addDays,
  byIds,
  canDocument,
  day,
  daysBetween,
  itemFields,
  itemInfo,
  namesById,
  num,
  round,
  rows,
  seesCost,
  spans,
  str,
  unique,
  visible,
  type Fact,
  type Payload,
  type ReportContext,
  type ReportQuery,
  type Row,
} from './common.js';
import { draftAsk, draftAskRows } from '../purchasing/request-drafts.js';

const LEDGER = 'stock_ledger_entries';
export const LEDGER_LIMIT = 3000;

/** Where each voucher of the ledger lives, the column that names who it is for, and its screen. */
const VOUCHERS: Readonly<Record<string, { table: string; party?: string }>> = {
  stockEntry: { table: 'stock_entries' },
  stockReconciliation: { table: 'stock_reconciliations' },
  purchaseReceipt: { table: 'purchase_receipts', party: 'supplier_name' },
  purchaseInvoice: { table: 'purchase_invoices', party: 'supplier_name' },
  deliveryNote: { table: 'delivery_notes', party: 'customer_name' },
  salesInvoice: { table: 'sales_invoices', party: 'customer_name' },
  manufactureEntry: { table: 'manufacture_entries' },
  manufactureTransfer: { table: 'manufacture_transfers' },
  manufactureConsumption: { table: 'manufacture_consumptions' },
};

interface Voucher {
  readonly number: string | null;
  readonly date: string | null;
  readonly party: string | null;
  /** The kind the screen names: the voucher type, or the purpose of a stock entry or a count. */
  readonly kind: string;
}

/** The vouchers of some ledger rows, one read per table, keyed `type|id`. */
async function vouchers(
  knex: Knex,
  list: readonly { voucherType: string; voucherNo: string }[],
) {
  const out = new Map<string, Voucher>();
  for (const [type, source] of Object.entries(VOUCHERS)) {
    const ids = list
      .filter((row) => row.voucherType === type)
      .map((row) => row.voucherNo);
    if (!ids.length) continue;
    const extra = [
      ...(source.party ? [source.party] : []),
      ...(type === 'stockEntry' || type === 'stockReconciliation'
        ? ['purpose']
        : []),
      ...(type.startsWith('manufacture') ? ['work_order_id'] : []),
    ];
    const found = await byIds(ids, (part) =>
      knex(source.table)
        .select('id', 'number', 'posting_date', ...extra)
        .whereIn('id', part),
    );
    const orders = await namesOfOrders(
      knex,
      found.map((row) => row.work_order_id),
    );
    for (const row of found)
      out.set(`${type}|${String(row.id)}`, {
        number: str(row.number),
        date: day(row.posting_date),
        party: source.party
          ? str(row[source.party])
          : (orders.get(String(row.work_order_id)) ?? null),
        kind: str(row.purpose) ?? type,
      });
  }
  return out;
}

async function namesOfOrders(knex: Knex, ids: readonly unknown[]) {
  const found = await byIds(ids, (part) =>
    knex('work_orders').select('id', 'number').whereIn('id', part),
  );
  return new Map(found.map((row) => [String(row.id), str(row.number) ?? '']));
}

/** The reach, the chosen warehouse and whether money may be told: `null` when stock records are closed to the person. */
async function scopeOf(ctx: ReportContext, query: ReportQuery) {
  const [reach, money] = await Promise.all([
    reachFor(ctx.documents, ctx.caller),
    seesCost(ctx),
  ]);
  const warehouses = query.warehouse
    ? await warehouseTree(ctx.knex, query.warehouse)
    : undefined;
  return { reach, money, warehouses };
}

const within = (
  ctx: ReportContext,
  reach: Reach,
  warehouses: readonly string[] | undefined,
) => {
  const builder = restrict(ctx.knex(LEDGER), reach).where(
    'is_cancelled',
    false,
  );
  if (warehouses) void builder.whereIn('warehouse', [...warehouses]);
  return builder;
};

const empty = (ctx: ReportContext, money: boolean): Payload => ({
  rows: [],
  span: null,
  before: null,
  today: ctx.today,
  can: { money, cost: money, create: false },
});

/** The warehouses a person may choose: the ones in reach, by name. */
async function warehouseOptions(knex: Knex, reach: Reach) {
  const found = await rows(
    knex('warehouses')
      .select('id', 'name')
      .where('active', true)
      .orderBy('name'),
  );
  return found
    .filter((row) => !reach.warehouses || reach.warehouses.has(String(row.id)))
    .map((row) => ({ id: String(row.id), name: str(row.name) ?? '' }));
}

/** The reorder levels of each item (and warehouse), summed over its rows. */
async function levels(knex: Knex) {
  return rows(
    knex('item_reorders').select(
      'document_id',
      'warehouse',
      'warehouse_group',
      'reorder_level',
      'reorder_qty',
      'max_level',
    ),
  );
}

export async function stockSummary(
  ctx: ReportContext,
  query: ReportQuery,
): Promise<Payload> {
  const { knex } = ctx;
  const { reach, money, warehouses } = await scopeOf(ctx, query);
  if (!reach) return empty(ctx, money);
  const { current } = spans(query.period, ctx.today, query.from, query.to);
  const byPlace = query.by === 'warehouse';
  const [opening, moves, reorder, options] = await Promise.all([
    balancesAt(knex, addDays(current.from, -1), { reach, warehouses }),
    voucherMoves(
      knex,
      within(ctx, reach, warehouses).whereBetween('posting_date', [
        current.from,
        current.to,
      ]),
    ),
    levels(knex),
    warehouseOptions(knex, reach),
  ]);
  const keyOf = (item: string, warehouse: string) =>
    byPlace ? `${item}|${warehouse}` : item;
  const lines = new Map<
    string,
    {
      item: string;
      warehouse: string | null;
      openQty: number;
      openValue: number;
      inQty: number;
      inValue: number;
      outQty: number;
      outValue: number;
    }
  >();
  const slot = (item: string, warehouse: string) => {
    const key = keyOf(item, warehouse);
    let line = lines.get(key);
    if (!line) {
      line = {
        item,
        warehouse: byPlace ? warehouse : null,
        openQty: 0,
        openValue: 0,
        inQty: 0,
        inValue: 0,
        outQty: 0,
        outValue: 0,
      };
      lines.set(key, line);
    }
    return line;
  };
  for (const pair of opening) {
    if (!pair.qty && !pair.value) continue;
    const line = slot(pair.itemCode, pair.warehouse);
    line.openQty += pair.qty;
    line.openValue += pair.value;
  }
  for (const move of netMoves(
    moves,
    byPlace ? (m) => m.warehouse : undefined,
  )) {
    const line = slot(move.item, move.warehouse);
    if (move.incoming) {
      line.inQty += move.qty;
      line.inValue += move.value;
    } else {
      line.outQty -= move.qty;
      line.outValue -= move.value;
    }
  }
  const list = [...lines.values()];
  const [items, names] = await Promise.all([
    itemInfo(
      knex,
      list.map((line) => line.item),
    ),
    namesById(
      knex,
      'warehouses',
      list.map((line) => line.warehouse),
    ),
  ]);
  const minimum = new Map<string, number>();
  for (const row of reorder) {
    const key = byPlace
      ? `${String(row.document_id)}|${String(row.warehouse)}`
      : String(row.document_id);
    minimum.set(key, (minimum.get(key) ?? 0) + num(row.reorder_level));
  }
  const facts = list.map((line): Fact => {
    const closing = round(line.openQty + line.inQty - line.outQty);
    const level = minimum.get(keyOf(line.item, line.warehouse ?? '')) ?? 0;
    return {
      ...itemFields(items, line.item),
      warehouse: line.warehouse,
      warehouseName: line.warehouse
        ? (names.get(line.warehouse) ?? null)
        : null,
      openQty: round(line.openQty),
      inQty: round(line.inQty),
      outQty: round(line.outQty),
      openValue: money ? round(line.openValue, 2) : null,
      inValue: money ? round(line.inValue, 2) : null,
      outValue: money ? round(line.outValue, 2) : null,
      low: level > 0 && closing <= level,
    };
  });
  facts.sort((a, b) => String(a.name).localeCompare(String(b.name), 'vi'));
  return {
    rows: facts,
    span: current,
    before: null,
    today: ctx.today,
    can: { money, cost: money, create: false },
    options: { warehouse: options },
  };
}

/** The vouchers behind one "in" or "out" figure of the summary, netted exactly as the figure is. */
export async function stockDrill(
  ctx: ReportContext,
  query: ReportQuery & { item: string; place?: string | undefined },
): Promise<Payload> {
  const { knex } = ctx;
  const { reach, money, warehouses } = await scopeOf(ctx, {
    ...query,
    warehouse: query.place ?? query.warehouse,
  });
  if (!reach) return empty(ctx, money);
  const { current } = spans(query.period, ctx.today, query.from, query.to);
  const moves = await voucherMoves(
    knex,
    within(ctx, reach, query.place ? [query.place] : warehouses)
      .where('item_code', query.item)
      .whereBetween('posting_date', [current.from, current.to]),
  );
  const net = netMoves(moves);
  const [found, names] = await Promise.all([
    vouchers(knex, net),
    namesById(
      knex,
      'warehouses',
      net.map((move) => move.warehouse),
    ),
  ]);
  const facts = net.map((move): Fact => {
    const voucher = found.get(`${move.voucherType}|${move.voucherNo}`);
    return {
      doc: move.voucherNo,
      docType: move.voucherType,
      number: voucher?.number ?? null,
      date: voucher?.date ?? null,
      kind: voucher?.kind ?? move.voucherType,
      party: voucher?.party ?? null,
      warehouseName: names.get(move.warehouse) ?? null,
      incoming: move.incoming,
      qty: move.incoming ? move.qty : -move.qty,
      amount: money ? (move.incoming ? move.value : -move.value) : null,
    };
  });
  facts.sort(
    (a, b) =>
      String(a.date).localeCompare(String(b.date)) ||
      String(a.number).localeCompare(String(b.number)),
  );
  return {
    rows: facts,
    span: current,
    before: null,
    today: ctx.today,
    can: { money, cost: money, create: false },
  };
}

export async function stockLedger(
  ctx: ReportContext,
  query: ReportQuery,
): Promise<Payload> {
  const { knex } = ctx;
  const { reach, money, warehouses } = await scopeOf(ctx, query);
  if (!reach) return empty(ctx, money);
  const { current } = spans(query.period, ctx.today, query.from, query.to);
  const base = within(ctx, reach, warehouses).whereBetween('posting_date', [
    current.from,
    current.to,
  ]);
  // The items a person may choose: all that moved in the period, also while one of them is chosen.
  const moved = rows(base.clone().distinct('item_code'));
  if (query.item) void base.where('item_code', query.item);
  const [found, options, choices] = await Promise.all([
    rows(
      base
        .select(
          'id',
          'item_code',
          'warehouse',
          'posting_date',
          'posting_time',
          'voucher_type',
          'voucher_no',
          'voucher_number',
          'actual_qty',
          'qty_after_transaction',
          'incoming_rate',
          'outgoing_rate',
          'valuation_rate',
          'stock_value_difference',
          'batch_no',
        )
        .orderBy('posting_datetime', 'desc')
        .orderBy('seq', 'desc')
        .limit(LEDGER_LIMIT + 1),
    ),
    warehouseOptions(knex, reach),
    moved,
  ]);
  const truncated = found.length > LEDGER_LIMIT;
  const page = found.slice(0, LEDGER_LIMIT).reverse();
  const keys = page.map((row) => ({
    voucherType: String(row.voucher_type),
    voucherNo: String(row.voucher_no),
  }));
  const [items, names, docs] = await Promise.all([
    itemInfo(
      knex,
      page.map((row) => row.item_code),
    ),
    namesById(
      knex,
      'warehouses',
      page.map((row) => row.warehouse),
    ),
    vouchers(knex, keys),
  ]);
  const facts = page.map((row): Fact => {
    const qty = num(row.actual_qty);
    const voucher = docs.get(
      `${String(row.voucher_type)}|${String(row.voucher_no)}`,
    );
    const rate = qty > 0 ? num(row.incoming_rate) : num(row.outgoing_rate);
    return {
      ...itemFields(items, row.item_code),
      line: str(row.id),
      doc: str(row.voucher_no),
      docType: str(row.voucher_type),
      number: str(row.voucher_number) ?? voucher?.number ?? null,
      date: day(row.posting_date),
      time: str(row.posting_time)?.slice(0, 5) ?? null,
      kind: voucher?.kind ?? str(row.voucher_type),
      party: voucher?.party ?? null,
      warehouseName: names.get(String(row.warehouse)) ?? null,
      inQty: qty > 0 ? qty : null,
      outQty: qty < 0 ? -qty : null,
      after: num(row.qty_after_transaction),
      rate: money ? rate || num(row.valuation_rate) : null,
      amount: money ? num(row.stock_value_difference) : null,
      batch: str(row.batch_no),
    };
  });
  return {
    rows: facts,
    span: current,
    before: null,
    today: ctx.today,
    can: { money, cost: money, create: false },
    truncated,
    options: {
      warehouse: options,
      item: [
        ...(await namesById(
          knex,
          'items',
          choices.map((row) => row.item_code),
        )),
      ]
        .map(([id, name]) => ({ id, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    },
  };
}

export async function stockLots(
  ctx: ReportContext,
  query: ReportQuery,
): Promise<Payload> {
  const { knex } = ctx;
  const { reach, money, warehouses } = await scopeOf(ctx, query);
  if (!reach) return empty(ctx, money);
  const builder = restrict(knex('stock_batch_bins'), reach).where(
    'actual_qty',
    '>',
    0,
  );
  if (warehouses) void builder.whereIn('warehouse', [...warehouses]);
  const [bins, options] = await Promise.all([
    rows(
      builder.select(
        'id',
        'item_code',
        'warehouse',
        'batch_no',
        'actual_qty',
        'stock_value',
      ),
    ),
    warehouseOptions(knex, reach),
  ]);
  const [items, names, batches] = await Promise.all([
    itemInfo(
      knex,
      bins.map((row) => row.item_code),
    ),
    namesById(
      knex,
      'warehouses',
      bins.map((row) => row.warehouse),
    ),
    byIds(
      bins.map((row) => row.batch_no),
      (part) =>
        knex('batches')
          .select(
            'name',
            'item_code',
            'manufacturing_date',
            'expiry_date',
            'supplier',
            'receipt_voucher_type',
            'receipt_voucher_no',
          )
          .whereIn('name', part),
    ),
  ]);
  const batchOf = new Map(
    batches.map((row) => [`${String(row.item_code)}|${String(row.name)}`, row]),
  );
  // The supplier: the lot's own, else who the receipt that brought it in names.
  const receipts = await vouchers(
    knex,
    batches.flatMap((row) =>
      row.receipt_voucher_type
        ? [
            {
              voucherType: str(row.receipt_voucher_type) ?? '',
              voucherNo: str(row.receipt_voucher_no) ?? '',
            },
          ]
        : [],
    ),
  );
  const suppliers = await namesById(
    knex,
    'suppliers',
    batches.map((row) => row.supplier),
  );
  const facts = bins.map((row): Fact => {
    const batch = batchOf.get(
      `${String(row.item_code)}|${String(row.batch_no)}`,
    );
    const expiry = day(batch?.expiry_date);
    const receipt = receipts.get(
      `${String(batch?.receipt_voucher_type)}|${String(batch?.receipt_voucher_no)}`,
    );
    return {
      ...itemFields(items, row.item_code),
      line: str(row.id),
      batch: str(row.batch_no),
      warehouseName: names.get(String(row.warehouse)) ?? null,
      qty: num(row.actual_qty),
      made: day(batch?.manufacturing_date),
      expiry,
      left: expiry ? daysBetween(ctx.today, expiry) : null,
      supplierName:
        (batch?.supplier ? suppliers.get(str(batch.supplier) ?? '') : null) ??
        receipt?.party ??
        null,
      value: money ? num(row.stock_value) : null,
    };
  });
  facts.sort(
    (a, b) =>
      Number(a.left ?? 1e9) - Number(b.left ?? 1e9) ||
      String(a.name).localeCompare(String(b.name), 'vi'),
  );
  return {
    rows: facts,
    span: null,
    before: null,
    today: ctx.today,
    can: { money, cost: money, create: false },
    options: { warehouse: options },
  };
}

/** Items at or under the minimum of one of their reorder rows. */
export async function stockLow(
  ctx: ReportContext,
  query: ReportQuery,
): Promise<Payload> {
  const { knex } = ctx;
  const { reach, money, warehouses } = await scopeOf(ctx, query);
  if (!reach) return empty(ctx, money);
  const create = await canDocument(ctx, 'materialRequest', 'create');
  const reorder = (await levels(knex)).filter(
    (row) =>
      (!reach.items || reach.items.has(String(row.document_id))) &&
      (!reach.warehouses || reach.warehouses.has(String(row.warehouse))) &&
      (!warehouses || warehouses.includes(String(row.warehouse))),
  );
  const codes = unique(reorder.map((row) => String(row.document_id)));
  const [bins, parts, speeds, items, names, options] = await Promise.all([
    byIds(codes, (part) =>
      knex('stock_bins')
        .select('item_code', 'warehouse', 'actual_qty')
        .whereIn('item_code', part),
    ),
    usableParts(ctx.connection, codes),
    outflowPerDay(knex, codes, ctx.today),
    itemInfo(knex, codes),
    namesById(
      knex,
      'warehouses',
      reorder.map((row) => row.warehouse),
    ),
    warehouseOptions(knex, reach),
  ]);
  const projected = projectedOf(parts);
  // The stock units that take whole numbers: what is asked for in them goes up to a whole one.
  const units = await byIds(codes, (part) =>
    knex('items').whereIn('id', part).select('id', 'uom'),
  );
  const whole = await wholeUnitsOf(
    ctx.connection,
    units.map((row) => String(row.uom)),
  );
  const countedWhole = new Set(
    units
      .filter((row) => whole.has(String(row.uom)))
      .map((row) => String(row.id)),
  );
  // The newest purchase of each item names its last supplier.
  const bought = await visible(
    ctx,
    'purchaseReceipt',
    await byIds(codes, (part) =>
      knex('purchase_receipt_items as l')
        .join('purchase_receipts as r', 'r.id', 'l.document_id')
        .whereIn('r.status', ['approved', 'active', 'completed'])
        .whereIn('l.item_code', part)
        .orderBy('r.posting_date')
        .select('r.id as doc', 'l.item_code', 'r.supplier_name'),
    ),
  );
  const supplier = new Map<string, Row>(
    bought.map((row) => [String(row.item_code), row]),
  );
  // Requests to buy that are still waiting: they are why a row asks for less, or for nothing.
  const drafts = await draftAskRows(ctx.connection, codes);
  const unsent = new Set(drafts.map((row) => row.id));
  const asked = parts.filter(
    (part) =>
      part.kind === 'requested' &&
      part.qty > 0 &&
      part.documentId &&
      !unsent.has(part.documentId),
  );
  const openable = new Set(
    (
      await visible(
        ctx,
        'materialRequest',
        drafts.map((row) => ({ doc: row.id })),
      )
    ).map((row) => String(row.doc)),
  );
  const readable = new Set(
    (
      await visible(
        ctx,
        'materialRequest',
        asked.map((part) => ({ doc: part.documentId })),
      )
    ).map((row) => String(row.doc)),
  );
  const facts = reorder.flatMap((row): Fact[] => {
    const item = String(row.document_id);
    const warehouse = String(row.warehouse);
    const level = num(row.reorder_level);
    const have = bins.find(
      (bin) => bin.item_code === item && bin.warehouse === warehouse,
    );
    const onHand = num(have?.actual_qty);
    if (!(level > 0) || onHand > level) return [];
    const coming = parts
      .filter((part) => part.item === item && part.warehouse === warehouse)
      .filter(
        (part) =>
          part.kind === 'purchase' ||
          part.kind === 'billed' ||
          part.kind === 'transit' ||
          part.kind === 'making',
      )
      .reduce((sum, part) => sum + part.qty, 0);
    const speed = speeds.get(item) ?? 0;
    const requests = asked.filter(
      (part) => part.item === item && part.warehouse === warehouse,
    );
    const request = requests
      .filter((part) => readable.has(String(part.documentId)))
      .at(-1);
    const draft = draftAsk(
      drafts.filter(
        (one) =>
          one.item === item && (!one.warehouse || one.warehouse === warehouse),
      ),
      openable,
    );
    return [
      {
        ...itemFields(items, item),
        line: `${item}|${warehouse}`,
        draftQty: draft?.qty ?? null,
        draftNumber: draft?.number ?? draft?.maker ?? null,
        draftDoc: draft?.id ?? null,
        warehouseName: names.get(warehouse) ?? null,
        qty: onHand,
        min: level,
        max: num(row.max_level) || null,
        coming: round(coming),
        need: upWhole(
          reorderNeed(
            { level, max: num(row.max_level), qty: num(row.reorder_qty) },
            projected.get(`${item}|${warehouse}`) ?? 0,
          ),
          countedWhole.has(item),
        ),
        requested: requests.length > 0,
        requestNumber: request?.number ?? null,
        requestDoc: request?.documentId ?? null,
        // Without anything leaving in the last 30 days there is nothing to tell.
        cover: speed > 0 ? Math.round(Math.max(onHand, 0) / speed) : null,
        supplierName: str(supplier.get(item)?.supplier_name),
      },
    ];
  });
  facts.sort((a, b) => String(a.name).localeCompare(String(b.name), 'vi'));
  return {
    rows: facts,
    span: null,
    before: null,
    today: ctx.today,
    can: { money, cost: money, create },
    options: { warehouse: options },
  };
}
