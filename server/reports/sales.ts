/** Bán hàng: doanh số và lãi, đơn còn phải giao, khách còn nợ. */
import { partyReach } from '../documents/party-reach.js';
import { receivableEntries } from '../sales/receivables.js';
import { figuresOf, usableParts } from '../stock/usable.js';

import {
  byIds,
  canDocument,
  day,
  daysBetween,
  itemFields,
  itemInfo,
  mapById,
  namesById,
  num,
  round,
  rows,
  seesCost,
  seesPrice,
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

const NOT_BOOKED = ['draft', 'cancelled', 'returned', 'review'];

/**
 * One fact per line of a booked sales invoice, of the period asked for and of the one compared with it. A return lowers the
 * sales; the cost is the valuation of the delivery note line the invoice line came from (`cost_of_goods` on the invoice is
 * not kept), else the line's own rate when the invoice itself moved the stock.
 */
export async function salesProfit(ctx: ReportContext, query: ReportQuery): Promise<Payload> {
  const { knex } = ctx;
  const [money, cost] = await Promise.all([seesPrice(ctx), seesCost(ctx)]);
  const { current, before } = spans(query.period, ctx.today, query.from, query.to);
  let lines = await rows(
    knex('sales_invoice_items as l')
      .join('sales_invoices as i', 'i.id', 'l.document_id')
      .whereNotIn('i.status', NOT_BOOKED)
      .where((w) => void w.where('i.is_opening', false).orWhereNull('i.is_opening'))
      .where((w) =>
        void w
          .whereBetween('i.posting_date', [current.from, current.to])
          .orWhereBetween('i.posting_date', [before.from, before.to]),
      )
      .select(
        'i.id as doc',
        'i.number',
        'i.posting_date',
        'i.customer',
        'i.customer_name',
        'i.owner_id',
        'i.is_return',
        'i.update_stock',
        'l.item_code',
        'l.item_name',
        'l.stock_qty',
        'l.base_net_amount',
        'l.dn_detail',
        'l.incoming_rate',
        'l.sales_order',
      )
      .orderBy('i.posting_date'),
  );
  const orders = await mapById(knex, 'sales_orders', lines.map((row) => row.sales_order), ['owner_id']);
  const sellerOf = (row: Row) => str(orders.get(String(row.sales_order))?.owner_id) ?? str(row.owner_id);
  // A seller counts what they sold even when somebody else wrote the invoice (#232); its number then opens nothing.
  const [opened, people] = await Promise.all([
    ctx.documents.viewable(ctx.caller, 'salesInvoice', unique(lines.map((row) => String(row.doc)))),
    ctx.documents.reachedPeople(ctx.caller, 'salesInvoice'),
  ]);
  lines = lines.filter((row) => opened.has(String(row.doc)) || people.has(sellerOf(row) ?? ''));
  const [items, notes] = await Promise.all([
    itemInfo(knex, lines.map((row) => row.item_code)),
    mapById(knex, 'delivery_note_items', lines.map((row) => row.dn_detail), ['incoming_rate']),
  ]);
  // A service has no goods behind it: nothing it sells costs stock, so all of it is margin.
  const services = new Set(
    (
      await rows(
        knex('items')
          .whereIn('id', [...new Set(lines.map((row) => String(row.item_code)))])
          .where('is_stock_item', false)
          .select('id'),
      )
    ).map((row) => String(row.id)),
  );
  const sellers = await namesById(knex, 'user', lines.map(sellerOf));
  const facts = lines.map((row): Fact => {
    const sign = row.is_return ? -1 : 1;
    const date = day(row.posting_date) ?? '';
    const rate = row.dn_detail
      ? notes.get(str(row.dn_detail) ?? '')?.incoming_rate
      : row.update_stock
        ? row.incoming_rate
        : null;
    const service = services.has(String(row.item_code));
    const known = service || (rate !== null && rate !== undefined && num(rate) !== 0);
    const seller = sellerOf(row);
    return {
      ...itemFields(items, row.item_code, row.item_name),
      doc: str(row.doc),
      docType: 'salesInvoice',
      number: str(row.number),
      closed: !opened.has(String(row.doc)),
      date,
      month: date.slice(0, 7),
      current: date >= current.from && date <= current.to,
      customer: str(row.customer),
      customerName: str(row.customer_name),
      seller,
      sellerName: seller ? (sellers.get(seller) ?? null) : null,
      qty: sign * Math.abs(num(row.stock_qty)),
      amount: money ? sign * Math.abs(num(row.base_net_amount)) : null,
      // The amount of the lines whose cost is known: the margin is worked out on these alone.
      costed: money && cost && known ? sign * Math.abs(num(row.base_net_amount)) : null,
      cost: cost && known ? (service ? 0 : round(sign * Math.abs(num(row.stock_qty)) * num(rate), 2)) : null,
    };
  });
  return { rows: facts, span: current, before, today: ctx.today, can: { money, cost: money && cost, create: false } };
}

/** The lines of confirmed orders still to be delivered. */
export async function salesOrdersOpen(ctx: ReportContext): Promise<Payload> {
  const { knex } = ctx;
  const [money, create] = await Promise.all([seesPrice(ctx), canDocument(ctx, 'deliveryNote', 'create')]);
  let lines = await rows(
    knex('sales_order_items as l')
      .join('sales_orders as o', 'o.id', 'l.document_id')
      .join('items as it', 'it.id', 'l.item_code')
      .whereIn('o.status', ['approved', 'active'])
      .where((w) => void w.where('o.skip_delivery_note', false).orWhereNull('o.skip_delivery_note'))
      .where('it.is_stock_item', true)
      .whereRaw('l.qty > coalesce(l.delivered_qty, 0)')
      .select(
        'o.id as doc',
        'o.number',
        'o.customer',
        'o.customer_name',
        'o.delivery_date as order_day',
        'l.id as line',
        'l.item_code',
        'l.item_name',
        'l.delivery_date',
        'l.qty',
        'l.delivered_qty',
        'l.conversion_factor',
        'l.uom as line_uom',
        'l.base_net_amount',
      )
      .orderByRaw('coalesce(l.delivery_date, o.delivery_date)'),
  );
  lines = await visible(ctx, 'salesOrder', lines);
  const codes = unique(lines.map((row) => String(row.item_code)));
  const [items, uoms, parts] = await Promise.all([
    itemInfo(knex, codes),
    namesById(knex, 'uoms', lines.map((row) => row.line_uom)),
    usableParts(ctx.connection, codes),
  ]);
  const byItem = new Map<string, typeof parts>();
  for (const part of parts) byItem.set(part.item, [...(byItem.get(part.item) ?? []), part]);
  const facts = lines.map((row): Fact => {
    const qty = num(row.qty);
    const delivered = num(row.delivered_qty);
    const left = round(qty - delivered);
    const due = day(row.delivery_date) ?? day(row.order_day);
    const figures = figuresOf(byItem.get(String(row.item_code)) ?? []);
    const late = due && due < ctx.today ? daysBetween(due, ctx.today) : 0;
    return {
      ...itemFields(items, row.item_code, row.item_name),
      uom: uoms.get(String(row.line_uom)) ?? '',
      line: str(row.line),
      doc: str(row.doc),
      docType: 'salesOrder',
      number: str(row.number),
      customer: str(row.customer),
      customerName: str(row.customer_name),
      qty,
      done: delivered,
      left,
      // In the line's unit, as the other figures of the row.
      stock: round((figures.onHand - figures.reserved) / (num(row.conversion_factor) || 1), 3),
      due,
      late,
      value: money && qty ? round((num(row.base_net_amount) * left) / qty, 0) : null,
    };
  });
  return { rows: facts, span: null, before: null, today: ctx.today, can: { money, cost: false, create } };
}

/**
 * What each customer owed at the start of the period, bought and paid in it and owes at its end, off the payment ledger (the
 * books behind "Công nợ phải thu"); the ages are of what is open today, from the same reading that screen uses.
 */
export async function salesDebt(ctx: ReportContext, query: ReportQuery): Promise<Payload> {
  const { knex } = ctx;
  const { current } = spans(query.period, ctx.today, query.from, query.to);
  const [scope, reach] = await Promise.all([
    ctx.documents.roleScope(ctx.caller, ctx.documents.type('salesInvoice'), 'view'),
    partyReach(ctx.connection, ctx.documents, ctx.caller, 'customer'),
  ]);
  const listed =
    scope === true
      ? true
      : scope === false
        ? new Set<string>()
        : new Set(
            (await ctx.documents.list(ctx.caller, 'salesInvoice', {}, { idsOnly: true })).items.map((item) => String(item.id)),
          );
  const reaches = (party: string) => reach.parties === true || reach.parties.has(party);
  const [ledger, open] = await Promise.all([
    rows(
      knex('payment_ledger_entries')
        .where({ delinked: false, party_type: 'customer', account_type: 'receivable' })
        .where('posting_date', '<=', current.to)
        .groupBy('party', 'voucher_type', 'voucher_no', 'posting_date')
        .select('party', 'voucher_type', 'voucher_no', 'posting_date')
        .sum({ amount: 'amount' }),
    ),
    receivableEntries(ctx.connection, {
      today: ctx.today,
      companyCurrency: ctx.currency,
      visible: listed,
      reach,
    }),
  ]);
  const mine = ledger.filter((row) => reaches(String(row.party)));
  // Of a customer within reach the whole debt is read, but a document outside the person's scope is not named (party-reach).
  const seen = (type: unknown, id: unknown) => {
    const allowed = type === 'salesInvoice' ? listed : reach.vouchers;
    return allowed === true || allowed.has(String(id));
  };
  const inPeriod = mine.filter((row) => String(day(row.posting_date)) >= current.from);
  const numberOfVoucher = async (type: string, table: string) =>
    mapById(knex, table, inPeriod.filter((row) => row.voucher_type === type).map((row) => row.voucher_no), ['number']);
  const [invoices, payments, journals, customers, limits, groupLimits, company] = await Promise.all([
    numberOfVoucher('salesInvoice', 'sales_invoices'),
    numberOfVoucher('paymentEntry', 'payment_entries'),
    numberOfVoucher('journalEntry', 'journal_entries'),
    mapById(knex, 'customers', [...mine.map((row) => row.party), ...open.map((entry) => entry.customer)], ['name', 'customer_group']),
    rows(knex('customer_credit_limits').select('document_id', 'credit_limit')),
    rows(knex('customer_group_credit_limits').select('document_id', 'credit_limit')),
    knex('companies').where('id', 'main').first('credit_limit') as unknown as Promise<Row | undefined>,
  ]);
  const own = new Map(limits.map((row) => [String(row.document_id), num(row.credit_limit)]));
  const byGroup = new Map(groupLimits.map((row) => [String(row.document_id), num(row.credit_limit)]));
  const limitOf = (customer: string) =>
    own.get(customer) || byGroup.get(String(customers.get(customer)?.customer_group)) || num(company?.credit_limit) || 0;
  const who = (customer: string) => ({
    customer,
    customerName: str(customers.get(customer)?.name) ?? customer,
    limit: limitOf(customer),
  });
  const facts: Fact[] = [];
  const opening = new Map<string, number>();
  for (const row of mine) {
    const party = String(row.party);
    const date = String(day(row.posting_date));
    const amount = num(row.amount);
    if (date < current.from) {
      opening.set(party, (opening.get(party) ?? 0) + amount);
      continue;
    }
    const type = String(row.voucher_type);
    const book = type === 'salesInvoice' ? invoices : type === 'paymentEntry' ? payments : journals;
    const sale = type === 'salesInvoice';
    facts.push({
      ...who(party),
      ...(seen(type, row.voucher_no)
        ? { doc: str(row.voucher_no), docType: type, number: str(book.get(String(row.voucher_no))?.number) }
        : { doc: null, docType: null, number: '—' }),
      date,
      opening: 0,
      sales: sale ? amount : 0,
      paid: sale ? 0 : -amount,
      owed: amount,
    });
  }
  for (const [party, amount] of opening)
    if (Math.abs(amount) > 0.004)
      facts.push({ ...who(party), doc: null, docType: null, number: null, date: null, opening: amount, sales: 0, paid: 0, owed: amount });
  // The ages are today's, so they belong to a period that reaches today.
  if (current.to >= ctx.today)
    for (const entry of open) {
      const late = entry.daysOverdue;
      const amount = entry.outstandingBase;
      facts.push({
        ...who(entry.customer),
        doc: entry.voucherId,
        docType: entry.voucherType,
        number: null,
        date: entry.date ?? null,
        notDue: late ? 0 : amount,
        d30: late >= 1 && late <= 30 ? amount : 0,
        d60: late > 30 && late <= 60 ? amount : 0,
        d90: late > 60 && late <= 90 ? amount : 0,
        over: late > 90 ? amount : 0,
        aged: true,
      });
    }
  const aged = facts.filter((fact) => fact.aged);
  const numbers = new Map(
    (
      await byIds(
        aged.map((fact) => fact.doc),
        (part) => knex('sales_invoices').select('id', 'number').whereIn('id', part),
      )
    ).map((row) => [String(row.id), str(row.number)]),
  );
  for (const fact of aged)
    if (seen(fact.docType, fact.doc)) fact.number = numbers.get(String(fact.doc)) ?? null;
    else Object.assign(fact, { doc: null, docType: null, number: '—' });
  return { rows: facts, span: current, before: null, today: ctx.today, can: { money: true, cost: false, create: false } };
}
