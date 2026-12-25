/** Mua hàng: tiền mua, hàng đang chờ về, yêu cầu chưa đặt, chưa có hoá đơn, giá mua. */
import { runReport } from '../purchasing/buying-reports.js';
import { reportAccess } from '../purchasing/visibility.js';

import {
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

const BOOKED = ['approved', 'active', 'completed'];

/** The lines of booked purchase invoices (returns lower the money), by the days given. */
function invoiceLines(ctx: ReportContext) {
  return ctx.knex('purchase_invoice_items as l')
    .join('purchase_invoices as i', 'i.id', 'l.document_id')
    .whereIn('i.status', BOOKED)
    .where((w) => void w.where('i.is_opening', false).orWhereNull('i.is_opening'))
    .whereNotNull('l.item_code')
    .select(
      'i.id as doc',
      'i.number',
      'i.posting_date',
      'i.created_at',
      'i.supplier',
      'i.supplier_name',
      'i.is_return',
      'l.id as line',
      'l.item_code',
      'l.item_name',
      'l.stock_qty',
      'l.base_net_amount',
      'l.base_net_rate',
      'l.conversion_factor',
    );
}

const rateOf = (row: Row) => round(num(row.base_net_rate) / (num(row.conversion_factor) || 1), 4);
const byTime = (a: Row, b: Row) =>
  String(day(a.posting_date)).localeCompare(String(day(b.posting_date))) || String(a.line).localeCompare(String(b.line));

export async function buyingMoney(ctx: ReportContext, query: ReportQuery): Promise<Payload> {
  const { knex } = ctx;
  const money = await seesCost(ctx);
  const { current, before } = spans(query.period, ctx.today, query.from, query.to);
  let lines = await rows(invoiceLines(ctx).whereBetween('i.posting_date', [current.from, current.to]));
  lines = await visible(ctx, 'purchaseInvoice', lines);
  const codes = unique(lines.map((row) => String(row.item_code)));
  const items = await itemInfo(knex, codes);
  // The price of each item the last time before the period, whoever sold it: its newest line before the first day.
  const previous = new Map<string, number>();
  if (money && codes.length) {
    let older: Row[] = [];
    for (let at = 0; at < codes.length; at += 500)
      older = older.concat(
        await rows(
          invoiceLines(ctx)
            .where('i.posting_date', '<', current.from)
            .where('i.is_return', false)
            .whereIn('l.item_code', codes.slice(at, at + 500)),
        ),
      );
    for (const row of (await visible(ctx, 'purchaseInvoice', older)).sort(byTime))
      previous.set(String(row.item_code), rateOf(row));
  }
  const facts = lines.sort(byTime).map((row): Fact => {
    const sign = row.is_return ? -1 : 1;
    const date = day(row.posting_date) ?? '';
    return {
      ...itemFields(items, row.item_code, row.item_name),
      doc: str(row.doc),
      docType: 'purchaseInvoice',
      number: str(row.number),
      date,
      month: date.slice(0, 7),
      supplier: str(row.supplier),
      supplierName: str(row.supplier_name),
      qty: sign * Math.abs(num(row.stock_qty)),
      amount: money ? sign * Math.abs(num(row.base_net_amount)) : null,
      previous: money ? (previous.get(String(row.item_code)) ?? null) : null,
      current: true,
    };
  });
  return { rows: facts, span: current, before, today: ctx.today, can: { money, cost: money, create: false } };
}

/** Lines of confirmed orders still to arrive. */
export async function buyingIncoming(ctx: ReportContext): Promise<Payload> {
  const { knex } = ctx;
  const [money, create] = await Promise.all([seesCost(ctx), canDocument(ctx, 'purchaseReceipt', 'create')]);
  let lines = await rows(
    knex('purchase_order_items as l')
      .join('purchase_orders as o', 'o.id', 'l.document_id')
      .join('items as it', 'it.id', 'l.item_code')
      .whereIn('o.status', ['approved', 'active'])
      .where('it.is_stock_item', true)
      .whereRaw('l.qty > coalesce(l.received_qty, 0)')
      .select(
        'o.id as doc',
        'o.number',
        'o.supplier',
        'o.supplier_name',
        'o.schedule_date as order_day',
        'l.id as line',
        'l.item_code',
        'l.item_name',
        'l.uom as line_uom',
        'l.schedule_date',
        'l.qty',
        'l.received_qty',
        'l.base_net_amount',
      )
      .orderByRaw('coalesce(l.schedule_date, o.schedule_date)'),
  );
  lines = await visible(ctx, 'purchaseOrder', lines);
  const [items, uoms] = await Promise.all([
    itemInfo(knex, lines.map((row) => row.item_code)),
    namesById(knex, 'uoms', lines.map((row) => row.line_uom)),
  ]);
  const facts = lines.map((row): Fact => {
    const qty = num(row.qty);
    const left = round(qty - num(row.received_qty));
    const due = day(row.schedule_date) ?? day(row.order_day);
    return {
      ...itemFields(items, row.item_code, row.item_name),
      uom: uoms.get(String(row.line_uom)) ?? '',
      line: str(row.line),
      doc: str(row.doc),
      docType: 'purchaseOrder',
      number: str(row.number),
      supplier: str(row.supplier),
      supplierName: str(row.supplier_name),
      qty,
      done: num(row.received_qty),
      left,
      due,
      late: due && due < ctx.today ? daysBetween(due, ctx.today) : 0,
      value: money && qty ? round((num(row.base_net_amount) * left) / qty, 0) : null,
    };
  });
  return { rows: facts, span: null, before: null, today: ctx.today, can: { money, cost: money, create } };
}

/** Lines of approved purchase requests not yet ordered in full, in the stock unit. */
export async function buyingRequests(ctx: ReportContext): Promise<Payload> {
  const { knex } = ctx;
  const create = await canDocument(ctx, 'purchaseOrder', 'create');
  let lines = await rows(
    knex('material_request_items as l')
      .join('material_requests as m', 'm.id', 'l.document_id')
      .where('m.purpose', 'purchase')
      .whereIn('m.status', ['approved', 'active'])
      .whereRaw('l.stock_qty > coalesce(l.ordered_qty, 0)')
      .select(
        'm.id as doc',
        'm.number',
        'm.owner_id',
        'l.id as line',
        'l.item_code',
        'l.item_name',
        'l.schedule_date',
        'l.stock_qty',
        'l.ordered_qty',
      )
      .orderBy('l.schedule_date'),
  );
  lines = await visible(ctx, 'materialRequest', lines);
  const [items, people] = await Promise.all([
    itemInfo(knex, lines.map((row) => row.item_code)),
    namesById(knex, 'user', lines.map((row) => row.owner_id)),
  ]);
  const facts = lines.map((row): Fact => {
    const due = day(row.schedule_date);
    return {
      ...itemFields(items, row.item_code, row.item_name),
      line: str(row.line),
      doc: str(row.doc),
      docType: 'materialRequest',
      number: str(row.number),
      requester: people.get(String(row.owner_id)) ?? null,
      qty: num(row.stock_qty),
      done: num(row.ordered_qty),
      left: round(num(row.stock_qty) - num(row.ordered_qty)),
      due,
      late: due && due < ctx.today ? daysBetween(due, ctx.today) : 0,
    };
  });
  return { rows: facts, span: null, before: null, today: ctx.today, can: { money: false, cost: false, create } };
}

/** Goods received and not billed, as the provisional payable counts them (the same reading as the old report). */
export async function buyingUnbilled(
  ctx: ReportContext,
  registry: Parameters<typeof reportAccess>[1],
): Promise<Payload> {
  const [access, money, create] = await Promise.all([
    reportAccess(ctx.documents, registry, ctx.caller),
    seesCost(ctx),
    canDocument(ctx, 'purchaseInvoice', 'create'),
  ]);
  const found = await runReport(ctx.connection, 'unbilledReceipts', {
    access,
    filters: {},
    limit: 10_000,
    all: true,
    today: ctx.today,
    companyCurrency: ctx.currency,
  });
  const lines = found.rows as Row[];
  const items = await itemInfo(ctx.knex, lines.map((row) => row.itemCode));
  const uoms = await namesById(ctx.knex, 'uoms', lines.map((row) => row.uom));
  const facts = lines.map((row): Fact => ({
    ...itemFields(items, row.itemCode, row.itemName),
    uom: uoms.get(String(row.uom)) ?? '',
    doc: str(row.voucherId),
    docType: str(row.voucherType),
    number: str(row.number),
    supplier: str(row.supplier),
    supplierName: str(row.supplierName),
    qty: row.qty === null ? null : num(row.qty),
    done: row.invoicedQty === null ? null : num(row.invoicedQty),
    left: row.waitingQty === null ? null : num(row.waitingQty),
    value: money && row.amount !== null ? num(row.amount) : null,
    date: str(row.date),
    waited: row.daysWaiting === null ? null : num(row.daysWaiting),
  }));
  return {
    rows: facts,
    span: null,
    before: null,
    today: ctx.today,
    can: { money, cost: money, create },
    truncated: found.capped,
  };
}

/** One row per item: its latest price, the one before, the range and the average over the period. */
export async function buyingPrices(ctx: ReportContext, query: ReportQuery): Promise<Payload> {
  const { knex } = ctx;
  const money = await seesCost(ctx);
  const { current, before } = spans(query.period, ctx.today, query.from, query.to);
  let lines = await rows(
    invoiceLines(ctx).where('i.is_return', false).where('i.posting_date', '<=', current.to),
  );
  lines = await visible(ctx, 'purchaseInvoice', lines);
  const byItem = new Map<string, Row[]>();
  for (const row of lines.sort(byTime)) {
    const list = byItem.get(String(row.item_code));
    if (list) list.push(row);
    else byItem.set(String(row.item_code), [row]);
  }
  const bought = [...byItem].filter(([, list]) => String(day(list.at(-1)!.posting_date)) >= current.from);
  const items = await itemInfo(knex, bought.map(([code]) => code));
  const facts: Fact[] = [];
  for (const [code, list] of bought) {
    const own = list.filter((row) => String(day(row.posting_date)) >= current.from);
    const last = own.at(-1)!;
    // The purchase before is the newest of another document.
    const prior = [...list].reverse().find((row) => row.doc !== last.doc);
    const rates = own.map(rateOf);
    const qty = own.reduce((sum, row) => sum + num(row.stock_qty), 0);
    const total = own.reduce((sum, row) => sum + num(row.base_net_amount), 0);
    const head: Fact = {
      ...itemFields(items, code, last.item_name),
      price: money ? rateOf(last) : null,
      previous: money && prior ? rateOf(prior) : null,
      low: money ? Math.min(...rates) : null,
      high: money ? Math.max(...rates) : null,
      average: money && qty ? round(total / qty, 4) : null,
      times: unique(own.map((row) => String(row.doc))).length,
      supplier: str(last.supplier),
      supplierName: str(last.supplier_name),
      date: day(last.posting_date),
      doc: str(last.doc),
      docType: 'purchaseInvoice',
      number: str(last.number),
    };
    facts.push(head);
    for (const row of own)
      facts.push({
        item: code,
        purchase: true,
        doc: str(row.doc),
        docType: 'purchaseInvoice',
        number: str(row.number),
        date: day(row.posting_date),
        supplierName: str(row.supplier_name),
        qty: num(row.stock_qty),
        uom: head.uom ?? '',
        price: money ? rateOf(row) : null,
        amount: money ? num(row.base_net_amount) : null,
      });
  }
  return { rows: facts, span: current, before, today: ctx.today, can: { money, cost: money, create: false } };
}
