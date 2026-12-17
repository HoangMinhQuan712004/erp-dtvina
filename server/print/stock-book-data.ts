import type { Book, BookLine, Summary } from '../stock/reports-books.js';
import type { TagInfo } from './dto.js';
import { dateParts, numberText } from './format.js';

/**
 * The figures of the stock books on their forms (K3; `.agents/rules/print.md`, "Sổ kho, sổ chi tiết và bảng tổng hợp"): the thẻ kho
 * (S12-DN of Circular 99, S08-DNN of Circular 133), the sổ chi tiết (S10-DN, S06-DNN) and the bảng tổng hợp chi tiết (S11-DN, S07-DNN),
 * under `d.sb`. They are the rows of the screens' own readers (`bookDetail`, `bookSummary`): nothing is worked out again, a figure the
 * application has no value for yet (the money of an issue before the period closes) is left empty and the form prints its dots.
 */

export type StockBookKind = 'card' | 'book' | 'summary';

export interface StockBookTarget {
  readonly key: string;
  readonly titleKey: string;
  readonly kind: StockBookKind;
}

export const STOCK_BOOK_TARGETS: readonly StockBookTarget[] = [
  { key: 'tt99.s12dn', titleKey: 'print.reports.tt99s12dn', kind: 'card' },
  { key: 'tt133.s08dnn', titleKey: 'print.reports.tt133s08dnn', kind: 'card' },
  { key: 'tt99.s10dn', titleKey: 'print.reports.tt99s10dn', kind: 'book' },
  { key: 'tt133.s06dnn', titleKey: 'print.reports.tt133s06dnn', kind: 'book' },
  { key: 'tt99.s11dn', titleKey: 'print.reports.tt99s11dn', kind: 'summary' },
  {
    key: 'tt133.s07dnn',
    titleKey: 'print.reports.tt133s07dnn',
    kind: 'summary',
  },
];

export const stockBookTarget = (key: string): StockBookTarget | undefined =>
  STOCK_BOOK_TARGETS.find((target) => target.key === key);

/** The most lines of a book the page holds; a longer one is exported to Excel instead. */
export const STOCK_BOOK_PRINT_ROWS = 2000;

const money = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : numberText(value, 2);
const quantity = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : numberText(value, 6);
/** A zero in a column of in or out is an empty place on the form. */
const nonZero = (text: string): string => (text === '0' ? '' : text);
const day = (value: string | null): string =>
  value ? (dateParts(value)?.text ?? value) : '';

const tag = (
  path: string,
  example: string,
  line?: 'rows',
  kind = 'text',
): TagInfo => ({
  tag: `{d.${path}}`,
  kind,
  titleKey: null,
  example,
  ...(line ? { line } : {}),
});

/** The tags of a stock book's form, for the upload check and the "Thẻ dữ liệu" screen. */
export function stockBookTags(key: string): TagInfo[] {
  const target = stockBookTarget(key);
  if (!target) return [];
  const own: TagInfo[] = [tag('typeTitle', 'Thẻ kho (Sổ kho)')];
  if (target.kind === 'summary')
    return [
      ...own,
      tag('sb.accountText', '152'),
      tag('sb.monthText', '12'),
      tag('sb.yearText', '2026'),
      ...['no', 'name', 'openingText', 'inText', 'outText', 'closingText'].map(
        (field) =>
          tag(
            `sb.rows[i].${field}`,
            field === 'name' ? 'Cà phê nhân Arabica Cầu Đất' : '36.206.400',
            'rows',
          ),
      ),
      ...['openingText', 'inText', 'outText', 'closingText'].map((field) =>
        tag(`sb.total.${field}`, '36.206.400'),
      ),
    ];
  const head: TagInfo[] = [
    tag('sb.itemName', 'Cà phê nhân Arabica Cầu Đất'),
    tag('sb.itemCode', 'CPN-001'),
    tag('sb.uom', 'kg'),
    tag('sb.warehouse', 'Kho tổng Thủ Đức'),
  ];
  if (target.kind === 'card')
    return [
      ...own,
      ...head,
      tag('sb.periodText', '01/12/2026 - 15/12/2026'),
      ...[
        'no',
        'dateText',
        'inNo',
        'outNo',
        'description',
        'movedText',
        'inQtyText',
        'outQtyText',
        'qtyText',
      ].map((field) =>
        tag(
          `sb.rows[i].${field}`,
          field === 'description' ? 'Nhập kho' : '200',
          'rows',
        ),
      ),
      ...['inQtyText', 'outQtyText', 'qtyText'].map((field) =>
        tag(`sb.total.${field}`, '360'),
      ),
    ];
  return [
    ...own,
    ...head,
    tag('sb.yearText', '2026'),
    tag('sb.accountText', '152'),
    tag('sb.opening.qtyText', '260'),
    tag('sb.opening.valueText', '47.320.000'),
    ...[
      'no',
      'dateText',
      'description',
      'counter',
      'rateText',
      'inQtyText',
      'inValueText',
      'outQtyText',
      'outValueText',
      'qtyText',
      'valueText',
    ].map((field) =>
      tag(
        `sb.rows[i].${field}`,
        field === 'description' ? 'Nhập kho' : '200',
        'rows',
      ),
    ),
  ];
}

/** The date of a voucher line as the form writes it. */
const lineDay = (line: BookLine): string => day(line.date);

function cardData(book: Book): Record<string, unknown> {
  const rows: Record<string, string>[] = [];
  let qty = book.opening.qty;
  rows.push({
    no: '',
    dateText: '',
    inNo: '',
    outNo: '',
    description: 'Tồn đầu kỳ',
    movedText: '',
    inQtyText: '',
    outQtyText: '',
    qtyText: quantity(qty),
  });
  let at = 0;
  for (const line of book.lines) {
    if (line.kind !== 'voucher') continue;
    at += 1;
    qty = line.qtyAfter ?? qty;
    rows.push({
      no: String(at),
      dateText: lineDay(line),
      // A row of value alone has no quantity: its number goes on the side its value is on.
      inNo:
        line.inQty > 0 || (!line.outQty && line.inValue)
          ? (line.number ?? line.voucherNo ?? '')
          : '',
      outNo:
        line.outQty > 0 || (!line.inQty && line.outValue)
          ? (line.number ?? line.voucherNo ?? '')
          : '',
      description: line.description ?? '',
      movedText: lineDay(line),
      inQtyText: nonZero(quantity(line.inQty)),
      outQtyText: nonZero(quantity(line.outQty)),
      qtyText: quantity(qty),
    });
  }
  return {
    itemName: book.item.name ?? '',
    itemCode: book.item.code ?? '',
    uom: book.item.uomName ?? '',
    warehouse: book.warehouse.name ?? '',
    periodText: `${day(book.from)} - ${day(book.to)}`,
    rows,
    total: {
      inQtyText: quantity(book.totals.inQty),
      outQtyText: quantity(book.totals.outQty),
      qtyText: quantity(book.totals.closingQty),
    },
  };
}

function bookData(book: Book): Record<string, unknown> {
  const rows: Record<string, string>[] = [];
  let last: { qty: number | null; value: number | null } = {
    qty: book.opening.qty,
    value: book.opening.value,
  };
  for (const line of book.lines) {
    if (line.kind === 'voucher') {
      last = { qty: line.qtyAfter, value: line.valueAfter };
      rows.push({
        no: line.number ?? line.voucherNo ?? '',
        dateText: lineDay(line),
        description: line.description ?? '',
        counter: line.counterAccounts,
        rateText: money(line.rate),
        inQtyText: nonZero(quantity(line.inQty)),
        inValueText: nonZero(money(line.inValue)),
        outQtyText: nonZero(quantity(line.outQty)),
        outValueText: line.pending ? '' : nonZero(money(line.outValue)),
        qtyText: quantity(line.qtyAfter),
        valueText: money(line.valueAfter),
      });
    } else {
      const month = line.month ? line.month.split('-') : [];
      rows.push({
        no: '',
        dateText: month.length === 2 ? `${month[1]}/${month[0]}` : '',
        description: 'Cộng tháng',
        // The form crosses the account and the rate of a month's total.
        counter: 'x',
        rateText: 'x',
        inQtyText: quantity(line.inQty),
        inValueText: money(line.inValue),
        outQtyText: quantity(line.outQty),
        outValueText: money(line.outValue),
        qtyText: quantity(last.qty),
        valueText: money(last.value),
      });
    }
  }
  return {
    itemName: book.item.name ?? '',
    itemCode: book.item.code ?? '',
    uom: book.item.uomName ?? '',
    warehouse: book.warehouse.name ?? '',
    accountText: book.account?.number ?? '',
    yearText: book.to.slice(0, 4),
    opening: {
      qtyText: quantity(book.opening.qty),
      valueText: money(book.opening.value),
    },
    rows,
  };
}

function summaryData(summary: Summary): Record<string, unknown> {
  const from = summary.from.split('-');
  const to = summary.to.split('-');
  const month =
    from[1] === to[1] && from[0] === to[0] ? from[1] : `${from[1]} - ${to[1]}`;
  const year = from[0] === to[0] ? from[0] : `${from[0]} - ${to[0]}`;
  return {
    accountText: summary.account?.number ?? '',
    monthText: month ?? '',
    yearText: year ?? '',
    rows: summary.rows.map((row, index) => ({
      no: String(index + 1),
      name: [row.number, row.name].filter(Boolean).join(' '),
      openingText: money(row.opening),
      inText: money(row.inValue),
      outText: money(row.outValue),
      closingText: money(row.closing),
    })),
    total: {
      openingText: money(summary.totals.opening),
      inText: money(summary.totals.inValue),
      outText: money(summary.totals.outValue),
      closingText: money(summary.totals.closing),
    },
  };
}

/** The data of a stock book's template: `d.sb`, and the report's name. */
export function stockBookData(
  kind: StockBookKind,
  source: Book | Summary,
  title: string,
): Record<string, unknown> {
  const sb =
    kind === 'summary'
      ? summaryData(source as Summary)
      : kind === 'card'
        ? cardData(source as Book)
        : bookData(source as Book);
  return { sb, typeTitle: title };
}
