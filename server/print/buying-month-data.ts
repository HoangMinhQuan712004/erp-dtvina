import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { dateText } from '../accounting/records.js';
import { numberText, wordsText } from './format.js';
import type { PrintLanguage } from './language.js';
import { inChunks } from '../purchasing/payables.js';
import type { TagInfo } from './dto.js';

/**
 * The merged Mẫu số 02/TNDN (dot-4 3.3): every approved, not cancelled buying list of a month, by day of buying, for one place of
 * buying or, without one, for all of them (the general table of the note under the form). The figures are `d.rep.*`.
 * What the person may read decides it: only the sheets of their view scope, no identity number without the group `identity`, no
 * money without the price level.
 */

export const BUYING_MONTH_REPORT = 'buyingListMonth';
/** More sheets than this are printed as a background run, like many documents. */
export const BUYING_MONTH_SHEETS = 100;

type Row = Record<string, unknown>;
const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'bigint'
      ? String(value)
      : '';
const num = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const round = (value: number): number => Math.round(value * 1e4) / 1e4;
const day = (value: unknown): string => {
  const raw = (dateText(value) ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/u.test(raw)
    ? raw.split('-').reverse().join('/')
    : '';
};

/** The heading of the general table of every place. */
const ALL_PLACES = 'Tất cả các nơi thu mua (bảng kê tổng hợp chung)';

/** The rows a query answers, typed once here. */
async function rowsOf(query: Knex.QueryBuilder): Promise<Row[]> {
  const found: unknown = await query;
  return Array.isArray(found) ? (found as Row[]) : [];
}

export interface BuyingMonthAccess {
  /** Sheets the person may view: all, or these ids. */
  readonly visible: ReadonlySet<string> | true;
  readonly identity: boolean;
  readonly prices: boolean;
}

export async function buyingMonthData(
  connection: DatabaseConnection,
  access: BuyingMonthAccess,
  filters: { readonly month?: unknown; readonly place?: unknown },
  language: PrintLanguage,
): Promise<{ data: Record<string, unknown>; documents: number }> {
  const month = text(filters.month);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/u.test(month))
    throw new Error('A month as YYYY-MM is needed.');
  const place = text(filters.place);
  const [year, mm] = month.split('-').map(Number) as [number, number];
  const from = `${month}-01`;
  const to = `${month}-${String(new Date(Date.UTC(year, mm, 0)).getUTCDate()).padStart(2, '0')}`;
  const knex = await connection.client<Knex>();
  const query = (ids?: readonly string[]) => {
    const found = knex('purchase_invoices as h')
      .join('purchase_invoice_items as i', 'i.document_id', 'h.id')
      .leftJoin('uoms as u', 'u.id', 'i.uom')
      .where('h.purchase_kind', 'buyingList')
      .where('h.status', 'approved')
      .where('h.posting_date', '>=', from)
      .where('h.posting_date', '<=', to)
      .orderBy('h.posting_date')
      .orderBy('h.number')
      .orderBy('i.sort')
      .select(
        'h.id as doc',
        'h.posting_date',
        'h.seller_name',
        'h.seller_address',
        'h.seller_id_number',
        'h.seller_phone',
        'h.buying_place',
        'i.item_name',
        'i.description',
        'i.qty',
        'i.base_net_amount',
        'i.line_note',
        'u.name as uom_name',
      );
    if (place) void found.where('h.buying_place', place);
    if (ids) void found.whereIn('h.id', [...ids]);
    return found;
  };
  let found: Row[] = [];
  if (access.visible === true) found = (await query()) as Row[];
  else
    for (const part of inChunks([...access.visible]))
      found.push(...((await query(part)) as Row[]));
  if (access.visible !== true)
    found.sort(
      (a, b) =>
        text(a.posting_date).localeCompare(text(b.posting_date)) ||
        text(a.doc).localeCompare(text(b.doc)),
    );
  const documents = new Set(found.map((row) => text(row.doc))).size;
  const lineOf = (row: Row, index: number) => {
    const qty = num(row.qty);
    const amount = num(row.base_net_amount);
    const line = {
      no: index + 1,
      date: day(row.posting_date),
      sellerName: text(row.seller_name),
      sellerAddress: text(row.seller_address),
      sellerIdNumber: access.identity ? text(row.seller_id_number) : '',
      sellerPhone: text(row.seller_phone),
      // The description starts as a copy of the name: say it once.
      name: [text(row.item_name), text(row.description)]
        .filter((part, at, all) => Boolean(part) && all.indexOf(part) === at)
        .join(', '),
      qtyText: numberText(round(qty), 6),
      rateText: access.prices
        ? numberText(round(qty ? amount / qty : 0), 4)
        : '',
      amountText: access.prices ? numberText(round(amount), 2) : '',
      note: text(row.line_note),
    };
    return { line, amount };
  };
  const placeIds = [
    ...new Set(found.map((row) => text(row.buying_place)).filter(Boolean)),
  ];
  const places = new Map<string, string>();
  for (const part of inChunks(placeIds))
    for (const one of await rowsOf(
      knex('buying_places').whereIn('id', part).select('id', 'name', 'address'),
    ))
      places.set(
        text(one.id),
        [text(one.name), text(one.address)].filter(Boolean).join(', '),
      );
  /** One whole form: the rows of `list` numbered from 1 with their total. */
  const section = (list: readonly Row[], placeLabel: string) => {
    const lines = list.map(lineOf);
    const total = round(lines.reduce((sum, one) => sum + one.amount, 0));
    return {
      form: 'Mẫu số: 02/TNDN',
      month: String(mm).padStart(2, '0'),
      year: String(year),
      place: placeLabel,
      documents: new Set(list.map((row) => text(row.doc))).size,
      rows: lines.map((one) => one.line),
      totalText: access.prices ? numberText(total, 2) : '',
      totalWords: access.prices ? wordsText(total, 'VND', language) : '',
    };
  };
  // Each place of buying keeps its own sheet table; the general table of all of them follows (the note under the form,
  // tt20-2026.txt lines 254-255). One place asked for is that place's table alone.
  const sections: ReturnType<typeof section>[] = [];
  if (place) sections.push(section(found, places.get(place) ?? ''));
  else {
    const named = [...places.entries()].sort((a, b) =>
      a[1].localeCompare(b[1], 'vi'),
    );
    for (const [id, label] of named)
      sections.push(
        section(
          found.filter((row) => text(row.buying_place) === id),
          label,
        ),
      );
    // One place alone has nothing to add up: its own form is the general one.
    if (named.length > 1) sections.push(section(found, ALL_PLACES));
  }
  return { documents, data: { rep: { documents, sections } } };
}

const tag = (path: string, example: string, kind = 'text'): TagInfo => ({
  tag: `{d.rep.sections[i].${path}}`,
  kind,
  titleKey: null,
  example,
});
const row = (name: string, example: string): TagInfo => ({
  ...tag(`rows[i].${name}`, example, 'rows'),
  line: 'rep.sections[i].rows',
});

export const buyingMonthTags = (): TagInfo[] => [
  tag('form', 'Mẫu số: 02/TNDN'),
  tag('month', '12'),
  tag('year', '2026'),
  tag('place', 'Điểm thu mua A, Xã B'),
  tag('documents', '12'),
  tag('totalText', '42.850.000'),
  tag('totalWords', 'Bốn mươi hai triệu tám trăm năm mươi nghìn đồng chẵn'),
  row('no', '1'),
  row('date', '05/12/2026'),
  row('sellerName', 'Lê Thị Hoa'),
  row('sellerAddress', 'Ấp 3, xã C'),
  row('sellerIdNumber', '079123456789'),
  row('sellerPhone', '0901234567'),
  row('name', 'Gạo thường'),
  row('qtyText', '250'),
  row('rateText', '14.500'),
  row('amountText', '3.625.000'),
  row('note', ''),
];
