import type {
  BuyingJournal,
  JournalPage,
  JournalTotals,
} from '../accounting/reports/buying-journal.js';
import type { TagInfo } from './dto.js';
import { dateParts, numberText } from './format.js';

/**
 * The purchase journal on its form (docs/design/mua-hang/luat-mua-hang.md 9): S03a3-DN of Thông tư 99 and S03a3-DNN of Thông tư
 * 133, under `d.jn`. The figures are the screen's own reader (`buyingJournal` with every page): one sheet for each page of 25
 * lines, with "Số trang trước chuyển sang" at its head and "Cộng chuyển sang trang sau" at its foot. A voucher that debits several
 * other accounts takes one row for each of them, the first row carrying the voucher's own figures.
 */

export interface JournalTarget {
  readonly key: string;
  readonly titleKey: string;
  readonly code: 'S03a3-DN' | 'S03a3-DNN';
}

export const JOURNAL_TARGETS: readonly JournalTarget[] = [
  {
    key: 'tt99.s03a3dn',
    titleKey: 'print.reports.tt99s03a3dn',
    code: 'S03a3-DN',
  },
  {
    key: 'tt133.s03a3dnn',
    titleKey: 'print.reports.tt133s03a3dnn',
    code: 'S03a3-DNN',
  },
];

export const journalTarget = (key: string): JournalTarget | undefined =>
  JOURNAL_TARGETS.find((target) => target.key === key);

/** A book longer than this is exported to Excel instead (the page holds 25 lines). */
export const JOURNAL_PRINT_PAGES = 400;

const money = (value: number): string => (value ? numberText(value, 2) : '');
const day = (value: string | null): string =>
  value ? (dateParts(value)?.text ?? value) : '';

const totalsOf = (sums: JournalTotals | null) => ({
  goodsText: sums ? money(sums.goods) : '',
  materialsText: sums ? money(sums.materials) : '',
  otherText: sums ? money(sums.other) : '',
  payableText: sums ? money(sums.payable) : '',
});

function pageOf(page: JournalPage) {
  const rows = page.lines.flatMap((line) => {
    const others = line.others.length ? line.others : [null];
    return others.map((other, at) => ({
      dateText: at === 0 ? day(line.postingDate) : '',
      number: at === 0 ? line.voucherNumber : '',
      voucherDateText: at === 0 ? day(line.voucherDate) : '',
      remarks: at === 0 ? line.remarks : '',
      goodsText: at === 0 ? money(line.goods) : '',
      materialsText: at === 0 ? money(line.materials) : '',
      account: other?.account ?? '',
      otherText: other ? money(other.amount) : '',
      payableText: at === 0 ? money(line.payable) : '',
    }));
  });
  return {
    // Empty: the template writes it in the first paragraph of a sheet, which is how Carbone knows the sheet starts there.
    marker: '',
    no: String(page.number).padStart(2, '0'),
    carriedIn: totalsOf(
      page.carriedIn ?? { goods: 0, materials: 0, other: 0, payable: 0 },
    ),
    rows,
    carriedOut: totalsOf(page.carriedOut),
  };
}

export function journalData(
  source: BuyingJournal & { readonly pages?: readonly JournalPage[] },
  head: { readonly from: string; readonly to: string },
): Record<string, unknown> {
  const pages = (source.pages ?? []).map(pageOf);
  const count = String(Math.max(pages.length, 1)).padStart(2, '0');
  return {
    jn: {
      code: source.form.code,
      yearText: head.to.slice(0, 4),
      openedText: day(head.from),
      pageCountText: count,
      pages: pages.map((page) => ({ ...page, countText: count })),
      total: {
        ...totalsOf(source.total),
        linesText: String(source.total.lines),
      },
    },
  };
}

const tag = (
  path: string,
  example: string,
  line?: 'jn.pages' | 'jn.pages[i].rows',
): TagInfo => ({
  tag: `{d.jn.${path}}`,
  kind: line ? 'rows' : 'text',
  titleKey: null,
  example,
  ...(line ? { line } : {}),
});

export const journalTags = (): TagInfo[] => [
  tag('code', 'S03a3-DN'),
  tag('yearText', '2026'),
  tag('openedText', '01/12/2026'),
  tag('pageCountText', '03'),
  tag('total.goodsText', '48.750.000'),
  tag('total.payableText', '51.200.000'),
  tag('pages[i].marker', '', 'jn.pages'),
  tag('pages[i].no', '01', 'jn.pages'),
  tag('pages[i].countText', '03', 'jn.pages'),
  ...['goodsText', 'materialsText', 'otherText', 'payableText'].flatMap(
    (field) => [
      tag(`pages[i].carriedIn.${field}`, '12.500.000', 'jn.pages'),
      tag(`pages[i].carriedOut.${field}`, '24.000.000', 'jn.pages'),
    ],
  ),
  ...[
    'dateText',
    'number',
    'voucherDateText',
    'remarks',
    'goodsText',
    'materialsText',
    'account',
    'otherText',
    'payableText',
  ].map((field) =>
    tag(
      `pages[i].rows[i].${field}`,
      field === 'remarks' ? 'Mua thép cuộn' : '3.625.000',
      'jn.pages[i].rows',
    ),
  ),
];
