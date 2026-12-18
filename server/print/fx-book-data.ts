import {
  FX_FORMS,
  fxRows,
  type FxForm,
} from '../accounting/reports/fx-book-sheet.js';
import type { FxBook, FxBookKind } from '../accounting/reports/fx-books.js';
import viVN from '../locales/vi-VN.js';
import type { TagInfo } from './dto.js';

/**
 * The books of settlements in a foreign currency on their forms (docs/design/ngoai-te-dac-ta.md 4.3): S32-DN and S33-DN of
 * Thông tư 99, S13-DNN and S14-DNN of Thông tư 133, under `d.fx`. The figures are the screen's own reader (`readFxBook`) and the
 * rows are the Excel form's own (`fxRows`), so the printed sheet and the file carry the same lines and the same "x". One book for
 * each account, party and currency: each starts a page, its lines run on from page to page under the repeated headings.
 */

export interface FxBookTarget {
  readonly key: string;
  readonly titleKey: string;
  readonly regime: 'tt99' | 'tt133';
  readonly kind: FxBookKind;
}

export const FX_BOOK_TARGETS: readonly FxBookTarget[] = [
  {
    key: 'tt99.s32dn',
    titleKey: 'print.reports.tt99s32dn',
    regime: 'tt99',
    kind: 'party',
  },
  {
    key: 'tt99.s33dn',
    titleKey: 'print.reports.tt99s33dn',
    regime: 'tt99',
    kind: 'payment',
  },
  {
    key: 'tt133.s13dnn',
    titleKey: 'print.reports.tt133s13dnn',
    regime: 'tt133',
    kind: 'party',
  },
  {
    key: 'tt133.s14dnn',
    titleKey: 'print.reports.tt133s14dnn',
    regime: 'tt133',
    kind: 'payment',
  },
];

export const fxBookTarget = (key: string): FxBookTarget | undefined =>
  FX_BOOK_TARGETS.find((target) => target.key === key);

/** The most lines a print holds; a longer period is exported to Excel instead. */
export const FX_BOOK_PRINT_ROWS = 5000;

const numberFormat = (fraction: boolean): Intl.NumberFormat =>
  new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: fraction ? 2 : 0,
    maximumFractionDigits: fraction ? 6 : 0,
  });
const whole = numberFormat(false);
const fractional = numberFormat(true);

/** A figure as the Excel form shows it: no decimals for a whole number, else its own (two at least, six at most). */
const figure = (value: string | number | null): string =>
  typeof value === 'number'
    ? (Number.isInteger(value) ? whole : fractional).format(value)
    : (value ?? '');

/** The name of a voucher type, in the words of the form (the same words as the Excel file in Vietnamese). */
const voucherWord = (type: string): string => {
  const words = viVN.accountingReports.voucherTypes as Record<string, string>;
  return words[type] ?? viVN.accountingReports.rows.otherVoucher;
};

/** One row of a book: the columns A to E, the rate, the discount day (S32, S13 only), the four movements, the four balances. */
const COLUMNS = [
  'dateText',
  'number',
  'voucherDateText',
  'remarks',
  'counter',
  'rate',
] as const;
const FIGURES = [
  'debitFx',
  'debit',
  'creditFx',
  'credit',
  'balanceDebitFx',
  'balanceDebit',
  'balanceCreditFx',
  'balanceCredit',
] as const;

function rowOf(
  values: readonly (string | number | null)[],
  discount: boolean,
): Record<string, string> {
  const names = [
    ...COLUMNS,
    ...(discount ? (['discountText'] as const) : []),
    ...FIGURES,
  ];
  return Object.fromEntries(
    names.map((name, at) => [name, figure(values[at] ?? null)]),
  );
}

/** A form with nothing on it: no account has a line in the period, the person still gets the blank form. */
const BLANK: FxBook = {
  account: '',
  accountNumber: '',
  accountName: '',
  partyType: null,
  party: null,
  partyName: null,
  currency: '',
  opening: { fx: 0, base: 0 },
  lines: [],
  total: { debitFx: 0, debit: 0, creditFx: 0, credit: 0 },
  closing: { fx: 0, base: 0 },
};

export function fxBookData(
  target: FxBookTarget,
  books: readonly FxBook[],
  company: { readonly currency: string },
): Record<string, unknown> {
  const form: FxForm = FX_FORMS[target.regime][target.kind];
  const blank = books.length === 0;
  const drawn = blank ? [BLANK] : books;
  const [issuedFirst = '', issuedSecond = ''] = form.issued
    .replace(/^\(/u, '')
    .replace(/\)$/u, '')
    .split(/(?= ngày )/u);
  return {
    fx: {
      code: form.code,
      issuedFirst: `(${issuedFirst.trim()}`,
      issuedSecond: `${issuedSecond.trim()})`,
      title: form.title,
      usedFor: form.usedFor,
      preparer: form.preparer,
      note: form.notes[0] ?? '',
      companyCurrency: company.currency,
      books: drawn.map((book) => ({
        // Empty: the template writes it in the first paragraph of a sheet, which is how Carbone knows the sheet starts there.
        marker: '',
        accountText: blank
          ? '……………………'
          : `${book.accountNumber} - ${book.accountName}`,
        partyText: blank ? '……………………' : (book.partyName ?? ''),
        currencyText: blank ? '……………………' : book.currency,
        rows: fxRows(
          {
            ...book,
            lines: book.lines.map((line) => ({
              ...line,
              remarks:
                line.remarks ||
                `${voucherWord(line.voucherType)} ${line.voucherNumber}`,
            })),
          },
          form.discount,
        ).map((row) => rowOf(row.values, form.discount)),
      })),
    },
  };
}

/** The lines of every book together: the most a print holds is counted on these. */
export const fxBookLineCount = (books: readonly FxBook[]): number =>
  books.reduce((sum, book) => sum + book.lines.length, 0);

const tag = (
  path: string,
  example: string,
  line?: 'fx.books' | 'fx.books[i].rows',
): TagInfo => ({
  tag: `{d.fx.${path}}`,
  kind: line ? 'rows' : 'text',
  titleKey: null,
  example,
  ...(line ? { line } : {}),
});

export function fxBookTags(key: string): TagInfo[] {
  const target = fxBookTarget(key);
  if (!target) return [];
  const discount = FX_FORMS[target.regime][target.kind].discount;
  return [
    tag('code', FX_FORMS[target.regime][target.kind].code),
    tag('issuedFirst', '(Kèm theo Thông tư số 99/2025/TT-BTC'),
    tag(
      'issuedSecond',
      'ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)',
    ),
    tag(
      'title',
      'SỔ CHI TIẾT THANH TOÁN VỚI NGƯỜI MUA (NGƯỜI BÁN) BẰNG NGOẠI TỆ',
    ),
    tag('usedFor', '(Dùng cho TK: 131, 331)'),
    tag('preparer', 'Người ghi sổ'),
    tag('note', ''),
    tag('books[i].marker', '', 'fx.books'),
    tag('books[i].accountText', '131 - Phải thu của khách hàng', 'fx.books'),
    tag('books[i].partyText', 'Công ty ABC', 'fx.books'),
    tag('books[i].currencyText', 'USD', 'fx.books'),
    ...[
      'dateText',
      'number',
      'voucherDateText',
      'remarks',
      'counter',
      'rate',
      ...(discount ? ['discountText'] : []),
      ...FIGURES,
    ].map((field) =>
      tag(
        `books[i].rows[i].${field}`,
        field === 'remarks' ? 'Bán hàng xuất khẩu' : '25.400',
        'fx.books[i].rows',
      ),
    ),
  ];
}
