/** Sản xuất: lệnh đang mở, sản lượng và hàng hỏng, nguyên liệu so với định mức, giờ máy chạy. Công nhân thấy không có tiền. */
import {
  byIds,
  daysBetween,
  day,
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
import { upWhole, wholeUnitsOf } from '../catalogs/uom.js';

const OPEN = ['approved', 'active', 'paused'];
const BOOKED = ['approved', 'active', 'completed'];

export async function mfgOpen(ctx: ReportContext): Promise<Payload> {
  const { knex } = ctx;
  let orders = await rows(
    knex('work_orders')
      .whereIn('status', OPEN)
      .select('id as doc', 'number', 'status', 'item_id', 'item_name', 'qty', 'uom_id', 'produced_qty', 'expected_end_date', 'sales_order_id'),
  );
  orders = await visible(ctx, 'workOrder', orders);
  const ids = orders.map((row) => String(row.doc));
  const [products, operations, sources, paused] = await Promise.all([
    byIds(ids, (part) =>
      knex('work_order_products')
        .whereIn('document_id', part)
        .orderBy('sort')
        .select('id', 'document_id', 'item_id', 'item_name', 'qty', 'uom_id', 'produced_qty'),
    ),
    byIds(ids, (part) =>
      knex('work_order_operations')
        .whereIn('document_id', part)
        .orderBy('sequence')
        .orderBy('sort')
        .select('document_id', 'work_order_product_id', 'operation_id', 'workstation_id', 'completed_qty'),
    ),
    byIds(ids, (part) =>
      knex('work_order_product_orders').whereIn('document_id', part).select('product_id as product', 'sales_order_id'),
    ),
    byIds(ids, (part) => knex('job_cards').whereIn('work_order_id', part).where('is_paused', true).select('work_order_id')),
  ]);
  const lines = orders.flatMap((order) => {
    const own = products.filter((product) => product.document_id === order.doc);
    return own.length
      ? own.map((product) => ({ order, product: product as Row | undefined, line: product }))
      : [{ order, product: undefined as Row | undefined, line: order }];
  });
  const [items, operationNames, stations, sales] = await Promise.all([
    itemInfo(knex, lines.map((row) => row.line.item_id)),
    namesById(knex, 'operations', operations.map((row) => row.operation_id)),
    namesById(knex, 'workstations', operations.map((row) => row.workstation_id)),
    byIds([...orders.map((row) => row.sales_order_id), ...sources.map((row) => row.sales_order_id)], (part) =>
      knex('sales_orders').select('id', 'customer_name').whereIn('id', part),
    ),
  ]);
  const customer = new Map(sales.map((row) => [String(row.id), str(row.customer_name)]));
  const stopped = new Set(paused.map((row) => String(row.work_order_id)));
  const facts = lines.map(({ order, product, line }): Fact => {
    const qty = num(line.qty);
    const own = operations.filter(
      (op) => op.document_id === order.doc && (!product || !op.work_order_product_id || op.work_order_product_id === product.id),
    );
    const done = own.reduce((sum, op) => sum + Math.min(num(op.completed_qty), qty), 0);
    const at = own.find((op) => num(op.completed_qty) < qty);
    const forWhom = unique(
      (product
        ? sources.filter((row) => row.product === product.id).map((row) => row.sales_order_id)
        : [order.sales_order_id]
      )
        .map((id) => customer.get(String(id)))
        .filter((name): name is string => !!name),
    );
    const due = day(order.expected_end_date);
    return {
      ...itemFields(items, line.item_id, line.item_name),
      line: `${String(order.doc)}|${String(line.item_id)}`,
      doc: str(order.doc),
      docType: 'workOrder',
      number: str(order.number),
      customerName: forWhom.join(', ') || null,
      qty,
      received: num(line.produced_qty),
      percent: own.length && qty ? round((done / (qty * own.length)) * 100, 1) : qty ? round((num(line.produced_qty) / qty) * 100, 1) : 0,
      operation: at ? (operationNames.get(String(at.operation_id)) ?? null) : null,
      station: at ? (stations.get(String(at.workstation_id)) ?? null) : null,
      paused: order.status === 'paused' || stopped.has(String(order.doc)),
      due,
      left: due ? daysBetween(ctx.today, due) : null,
    };
  });
  facts.sort((a, b) => Number(a.left ?? 1e9) - Number(b.left ?? 1e9));
  return { rows: facts, span: null, before: null, today: ctx.today, can: { money: false, cost: false, create: false } };
}

/** The runs of job cards in a span of days, one row per time log with its card. */
async function runs(ctx: ReportContext, from: string, to: string): Promise<Row[]> {
  const { knex } = ctx;
  const found = await rows(
    knex('job_card_time_logs as t')
      .join('job_cards as c', 'c.id', 't.document_id')
      .whereNot('c.status', 'cancelled')
      .where('t.from_time', '>=', `${from}T00:00:00`)
      .where('t.from_time', '<=', `${to}T23:59:59.999`)
      .select(
        't.id as log',
        't.employee_name',
        't.from_time',
        't.time_in_mins',
        't.completed_qty',
        'c.id as doc',
        'c.number',
        'c.work_order_id',
        'c.work_order_product_id',
        'c.operation_id',
        'c.workstation_id',
        'c.sequence',
        'c.item_id',
        'c.item_name',
        'c.for_quantity',
        'c.process_loss_qty',
        'c.time_required',
      )
      .orderBy('t.from_time'),
  );
  return visible(ctx, 'jobCard', found);
}

async function runFacts(ctx: ReportContext, list: Row[], current: (date: string) => boolean): Promise<Fact[]> {
  const { knex } = ctx;
  const [items, operations, stations, cards] = await Promise.all([
    itemInfo(knex, list.map((row) => row.item_id)),
    namesById(knex, 'operations', list.map((row) => row.operation_id)),
    namesById(knex, 'workstations', list.map((row) => row.workstation_id)),
    byIds(list.map((row) => row.work_order_id), (part) =>
      knex('job_cards').whereIn('work_order_id', part).whereNot('status', 'cancelled').select('work_order_id', 'work_order_product_id', 'sequence'),
    ),
  ]);
  const key = (row: Row) => `${String(row.work_order_id)}|${str(row.work_order_product_id) ?? ''}`;
  const last = new Map<string, number>();
  for (const card of cards) last.set(key(card), Math.max(last.get(key(card)) ?? 0, num(card.sequence)));
  // A card's scrap is on the card: counted once, with its latest run.
  const latest = new Map(list.map((row) => [String(row.doc), String(row.log)]));
  return list.map((row): Fact => {
    const date = day(row.from_time) ?? '';
    const made = num(row.completed_qty);
    const loss = latest.get(String(row.doc)) === String(row.log) ? num(row.process_loss_qty) : 0;
    return {
      ...itemFields(items, row.item_id, row.item_name),
      doc: str(row.doc),
      docType: 'jobCard',
      number: str(row.number),
      date,
      current: current(date),
      operation: operations.get(String(row.operation_id)) ?? null,
      station: stations.get(String(row.workstation_id)) ?? null,
      worker: str(row.employee_name),
      final: num(row.sequence) === last.get(key(row)),
      made,
      loss,
      minutes: num(row.time_in_mins),
      standard: num(row.for_quantity) ? round((num(row.time_required) * made) / num(row.for_quantity), 2) : 0,
    };
  });
}

export async function mfgOutput(ctx: ReportContext, query: ReportQuery): Promise<Payload> {
  const { knex } = ctx;
  const { current, before } = spans(query.period, ctx.today, query.from, query.to);
  const [now, then] = await Promise.all([runs(ctx, current.from, current.to), runs(ctx, before.from, before.to)]);
  const facts = await runFacts(ctx, [...then, ...now], (date) => date >= current.from && date <= current.to);
  let entries = await rows(
    knex('manufacture_entries')
      .whereIn('status', BOOKED)
      .whereBetween('posting_date', [current.from, current.to])
      .select('id as doc', 'number', 'posting_date', 'item_id', 'item_name', 'fg_qty'),
  );
  entries = await visible(ctx, 'manufactureEntry', entries);
  const items = await itemInfo(knex, entries.map((row) => row.item_id));
  for (const row of entries)
    facts.push({
      ...itemFields(items, row.item_id, row.item_name),
      doc: str(row.doc),
      docType: 'manufactureEntry',
      number: str(row.number),
      date: day(row.posting_date),
      current: true,
      received: num(row.fg_qty),
      final: false,
      made: 0,
      loss: 0,
    });
  return { rows: facts, span: current, before, today: ctx.today, can: { money: false, cost: false, create: false } };
}

export async function mfgMaterial(ctx: ReportContext, query: ReportQuery): Promise<Payload> {
  const { knex } = ctx;
  const money = await seesCost(ctx);
  const { current } = spans(query.period, ctx.today, query.from, query.to);
  // The orders that made something in the period: the standard is what the made quantity calls for.
  const active = await rows(
    knex('manufacture_entries')
      .whereIn('status', BOOKED)
      .whereBetween('posting_date', [current.from, current.to])
      .distinct('work_order_id'),
  );
  let orders = await byIds(active.map((row) => row.work_order_id), (part) =>
    knex('work_orders').whereIn('id', part).select('id as doc', 'number', 'item_id', 'item_name', 'qty', 'produced_qty', 'process_loss_qty'),
  );
  orders = await visible(ctx, 'workOrder', orders);
  const lines = await byIds(orders.map((row) => row.doc), (part) =>
    knex('work_order_items')
      .whereIn('document_id', part)
      .select('id', 'document_id', 'item_id', 'item_name', 'required_stock_qty', 'consumed_qty', 'rate'),
  );
  const items = await itemInfo(knex, lines.map((row) => row.item_id));
  const counted = await byIds(unique(lines.map((row) => String(row.item_id))), (part) =>
    knex('items').whereIn('id', part).select('id', 'uom'),
  );
  const whole = await wholeUnitsOf(ctx.connection, counted.map((row) => String(row.uom)));
  const countedWhole = new Set(counted.filter((row) => whole.has(String(row.uom))).map((row) => String(row.id)));
  const byOrder = new Map(orders.map((row) => [String(row.doc), row]));
  // An order of several goods shares its materials out: each one is called for only by the goods that use it.
  const [shares, goods] = await Promise.all(
    ['work_order_item_shares', 'work_order_products'].map((table) =>
      byIds(orders.map((row) => row.doc), (part) => knex(table).whereIn('document_id', part)),
    ),
  );
  const goodsById = new Map(goods.map((row) => [String(row.id), row]));
  const madeShare = (row: Row): number => {
    const made = num(row.produced_qty) + num(row.process_loss_qty);
    return num(row.qty) ? Math.min(made / num(row.qty), 1) : 0;
  };
  const facts = lines.map((row): Fact => {
    const order = byOrder.get(String(row.document_id))!;
    const parts = shares.flatMap((part) => {
      const good = part.work_order_item_id === row.id ? goodsById.get(String(part.product_id)) : undefined;
      return good ? [{ part, good }] : [];
    });
    const standard = round(
      parts.length
        ? parts.reduce((sum, { part, good }) => sum + num(part.required_stock_qty) * madeShare(good), 0)
        : num(row.required_stock_qty) * madeShare(order),
      3,
    );
    const actual = num(row.consumed_qty);
    // A unit counted whole is used whole: 5 cartons against 4,8 is the standard, not 0,2 over.
    const due =
      countedWhole.has(String(row.item_id)) && actual > standard && actual <= upWhole(standard, true)
        ? actual
        : standard;
    return {
      ...itemFields(items, row.item_id, row.item_name),
      line: str(row.id),
      doc: str(order.doc),
      docType: 'workOrder',
      number: str(order.number),
      // One name to a line; the screen says "… và N mã nữa" for more.
      product: parts.length ? unique(parts.map(({ good }) => str(good.item_name))).join('\n') : str(order.item_name),
      standard: due,
      actual,
      diffAmount: money ? round((actual - due) * num(row.rate), 0) : null,
    };
  });
  return { rows: facts, span: current, before: null, today: ctx.today, can: { money, cost: money, create: false } };
}

export async function mfgMachine(ctx: ReportContext, query: ReportQuery): Promise<Payload> {
  const { current } = spans(query.period, ctx.today, query.from, query.to);
  const facts = await runFacts(ctx, await runs(ctx, current.from, current.to), () => true);
  return { rows: facts, span: current, before: null, today: ctx.today, can: { money: false, cost: false, create: false } };
}
