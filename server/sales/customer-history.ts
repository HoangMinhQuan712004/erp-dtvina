/**
 * "Hàng bán" and "Chứng từ" of a customer's page in a project of short forms (`de-bai-man-xem.md`, mock `xem-khach-hang`): what
 * was invoiced to them by item, and the documents made for them. Only records the caller may open; money only with the price
 * group of the document it comes from.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag } from '../accounting/records.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { Row } from './shared.js';

const textOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** Ids are read in slices this long: a customer of many years has more documents than one query takes. */
const SLICE = 500;

const sliced = async (ids: readonly string[], read: (some: readonly string[]) => Promise<Row[]>): Promise<Row[]> => {
  const found: Row[] = [];
  for (let at = 0; at < ids.length; at += SLICE) found.push(...(await read(ids.slice(at, at + SLICE))));
  return found;
};

export interface SoldItem {
  readonly id: string;
  readonly item: string;
  readonly itemName: string;
  readonly uom: string;
  /** Sold, less what came back, in the unit of the latest sale. */
  readonly qty: number;
  readonly lastDate: string | null;
  /** Left out without the invoice's price group. Before tax, in the company currency. */
  readonly lastPrice?: number;
  readonly value?: number;
}

export async function soldItems(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  customer: string,
  priced: boolean,
  limit: number,
): Promise<{ readonly rows: readonly SoldItem[]; readonly total: number }> {
  const heads = await tx.query
    .selectFrom('salesInvoices')
    .select(['id', 'postingDate', 'isOpening', 'isReturn'])
    .where('customer', '=', customer)
    .where('status', 'in', ['approved', 'active', 'completed'])
    .execute<Row>();
  const real = heads.filter((head) => !flag(head.isOpening));
  const seen = await documents.viewable(
    caller,
    'salesInvoice',
    real.map((head) => String(head.id)),
  );
  const mine = new Map(real.filter((head) => seen.has(String(head.id))).map((head) => [String(head.id), head]));
  if (!mine.size) return { rows: [], total: 0 };
  const lines = await sliced([...mine.keys()], (some) =>
    tx.query
      .selectFrom('salesInvoiceItems')
      .select(['documentId', 'itemCode', 'itemName', 'uom', 'qty', 'stockQty', 'baseNetRate', 'baseNetAmount'])
      .where('documentId', 'in', [...some])
      .execute<Row>(),
  );
  interface Sum {
    stock: number;
    value: number;
    name: string;
    uom: string;
    factor: number;
    date: string;
    price: number;
  }
  const items = new Map<string, Sum>();
  for (const line of lines) {
    const head = mine.get(String(line.documentId))!;
    const key = textOf(line.itemCode) || textOf(line.itemName);
    const date = dateText(head.postingDate) ?? '';
    const qty = numberOf(line.qty);
    const stock = numberOf(line.stockQty) || qty;
    const sum = items.get(key) ?? { stock: 0, value: 0, name: '', uom: '', factor: 1, date: '', price: 0 };
    sum.stock += stock;
    sum.value += numberOf(line.baseNetAmount);
    // The unit and the price are those of the latest sale; a return says neither.
    if (!flag(head.isReturn) && date >= sum.date) {
      sum.date = date;
      sum.uom = textOf(line.uom);
      sum.factor = qty ? stock / qty : 1;
      sum.price = numberOf(line.baseNetRate);
      sum.name = textOf(line.itemName);
    }
    sum.name ||= textOf(line.itemName);
    sum.uom ||= textOf(line.uom);
    items.set(key, sum);
  }
  const sorted = [...items].sort(([a, x], [b, y]) => y.date.localeCompare(x.date) || a.localeCompare(b));
  const page = sorted.slice(0, limit);
  const ids = [...new Set(page.map(([, sum]) => sum.uom).filter(Boolean))];
  const units = new Map(
    (ids.length ? await tx.query.selectFrom('uoms').select(['id', 'name']).where('id', 'in', ids).execute<Row>() : []).map(
      (row) => [String(row.id), textOf(row.name)],
    ),
  );
  return {
    total: sorted.length,
    rows: page.map(([key, sum]) => ({
      id: key,
      item: key,
      itemName: sum.name || key,
      uom: units.get(sum.uom) ?? '',
      qty: roundTo(sum.stock / (sum.factor || 1), 6),
      lastDate: sum.date || null,
      ...(priced ? { lastPrice: roundTo(sum.price, 2), value: roundTo(sum.value, 2) } : {}),
    })),
  };
}

export interface CustomerPaper {
  readonly id: string;
  readonly type: string;
  readonly record: string;
  readonly number: string | null;
  readonly date: string | null;
  readonly status: string;
  readonly isReturn: boolean;
  /** Money paid back to the customer. */
  readonly refund: boolean;
  /** What the status chip of its own screen is read from (flags, progress, how far it is paid). */
  readonly state: Readonly<Record<string, unknown>>;
  /** Left out without the price group of this kind of document. */
  readonly amount?: number;
}

const PAPERS = [
  { type: 'quotation', table: 'quotations', date: 'transactionDate', amount: 'baseGrandTotal', returns: false, state: ['isLost', 'isExpired', 'isSuperseded'] },
  {
    type: 'salesOrder',
    table: 'salesOrders',
    date: 'transactionDate',
    amount: 'baseGrandTotal',
    returns: false,
    state: ['progressDelivered', 'progressInvoiced', 'skipDeliveryNote'],
  },
  {
    type: 'deliveryNote',
    table: 'deliveryNotes',
    date: 'postingDate',
    amount: 'baseGrandTotal',
    returns: true,
    state: ['progressInvoiced', 'progressReturned'],
  },
  {
    type: 'salesInvoice',
    table: 'salesInvoices',
    date: 'postingDate',
    amount: 'baseGrandTotal',
    returns: true,
    state: ['paymentStatus', 'outstandingAmount', 'grandTotal'],
  },
] as const;

export async function customerPapers(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  customer: string,
  /** Whether the money of a document type is shown; `undefined` for a type this project does not have. */
  pricedOf: (type: string) => Promise<boolean | undefined>,
  limit: number,
): Promise<{ readonly rows: readonly CustomerPaper[]; readonly total: number }> {
  const found: CustomerPaper[] = [];
  const read = async (type: string, rows: Row[], paper: (row: Row, priced: boolean) => Partial<CustomerPaper>) => {
    const priced = await pricedOf(type);
    if (priced === undefined) return;
    const seen = await documents.viewable(
      caller,
      type,
      rows.map((row) => String(row.id)),
    );
    for (const row of rows)
      if (seen.has(String(row.id)))
        found.push({
          id: `${type}:${String(row.id)}`,
          type,
          record: String(row.id),
          number: textOf(row.number) || null,
          status: textOf(row.status),
          isReturn: false,
          refund: false,
          state: {},
          date: null,
          ...paper(row, priced),
        });
  };
  for (const kind of PAPERS) {
    if ((await pricedOf(kind.type)) === undefined) continue;
    const rows = await tx.query
      .selectFrom(kind.table)
      .select(['id', 'number', 'status', kind.date, kind.amount, ...(kind.returns ? ['isReturn'] : []), ...kind.state])
      .where('customer', '=', customer)
      .where('status', '!=', 'cancelled')
      .execute<Row>();
    await read(kind.type, rows, (row, priced) => ({
      date: dateText(row[kind.date]),
      isReturn: kind.returns && flag(row.isReturn),
      // Money fields of the state (what is still owed) only with the price group, like the amount.
      state: Object.fromEntries(
        kind.state
          .filter((field) => priced || (field !== 'outstandingAmount' && field !== 'grandTotal'))
          .map((field) => [
            field,
            field === 'isLost' || field === 'isExpired' || field === 'isSuperseded' || field === 'skipDeliveryNote' ? flag(row[field]) : row[field],
          ]),
      ),
      ...(priced ? { amount: roundTo(numberOf(row[kind.amount]), 2) } : {}),
    }));
  }
  if ((await pricedOf('paymentEntry')) !== undefined) {
    const rows = await tx.query
      .selectFrom('paymentEntries')
      .select(['id', 'number', 'status', 'postingDate', 'paymentType', 'basePaidAmount', 'baseReceivedAmount'])
      .where('partyType', '=', 'customer')
      .where('party', '=', customer)
      .where('status', '!=', 'cancelled')
      .execute<Row>();
    await read('paymentEntry', rows, (row, priced) => {
      const refund = row.paymentType === 'pay';
      return {
        date: dateText(row.postingDate),
        refund,
        ...(priced ? { amount: roundTo(numberOf(refund ? row.basePaidAmount : row.baseReceivedAmount), 2) } : {}),
      };
    });
  }
  found.sort(
    (a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')) || String(b.number).localeCompare(String(a.number)),
  );
  return { total: found.length, rows: found.slice(0, limit) };
}
