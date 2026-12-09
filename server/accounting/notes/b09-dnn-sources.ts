import {
  bySide,
  calc,
  closing,
  manualRow,
  pair,
  same,
  type RowSource,
} from './note-dsl.js';

/**
 * Where each figure of B09-DNN comes from (Circular 133 Điều 81 mục 3; docs/design/accounting-fields/bctc-bo-sung.md 2.5). The key is the
 * `order` of the row on the form (`tt133-note-forms.ts`); a Cộng is the sum of its table unless listed. A line that restates a line of
 * B01a-DNN or B02-DNN takes that line's own reading ({@link same}), and a detail line is the accounts of its name; the lines whose
 * name or figure the ledger cannot give are typed (`manualRow`, each with its reason).
 */
const DETAIL =
  'The circular names this line but the chart of accounts has no account for it: the person who writes the note types the figure.';
const OVERDUE =
  'Overdue receivables need the agreed due dates of each debt; the ledger does not carry them for this line, so the person who writes the note types the figure.';

export const B09_DNN_SOURCES: Readonly<Record<number, RowSource>> = {
  // V.1 Tiền và tương đương tiền: 111, 112 and the rest of code 110 of the statement (term deposits of up to three months).
  29: pair('asAt', closing(['111'])),
  30: pair('asAt', closing(['112'])),
  31: pair('asAt', calc('total - cash - bank'), {
    total: same('B01a', 'ms_110'),
    cash: closing(['111']),
    bank: closing(['112']),
  }),
  // V.2 Các khoản đầu tư tài chính. a) Chứng khoán kinh doanh is account 121; the chart gives it no sub-account for shares or bonds.
  34: pair('asAt', closing(['121'])),
  35: manualRow(DETAIL, 2),
  36: manualRow(DETAIL, 2),
  37: manualRow(DETAIL, 2),
  // b) Đầu nắm giữ đến ngày đáo hạn: the statement's line 122 split into other held-to-maturity investments (1288) and the term deposits left.
  39: pair('asAt', calc('held - other'), {
    held: same('B01a', 'ms_122'),
    other: closing(['1288']),
  }),
  40: pair('asAt', closing(['1288'])),
  // c) Dự phòng tổn thất đầu tư tài chính: 2291 and 2292 (credit balances, shown negative as on the statement).
  42: pair('asAt', closing(['2291'])),
  43: pair('asAt', closing(['2292'])),
  // V.3 Các khoản phải thu.
  46: pair('asAt', same('B01a', 'ms_131')),
  48: pair('asAt', same('B01a', 'ms_132')),
  50: pair('asAt', same('B01a', 'ms_134')),
  51: manualRow(DETAIL, 2),
  52: pair('asAt', closing(['141'])),
  53: pair('asAt', closing(['1368'])),
  54: pair('asAt', closing(['1386', '1388'])),
  // d) Tài sản thiếu chờ xử lý (1381) by kind of asset: the chart does not split it.
  56: manualRow(DETAIL, 2),
  57: manualRow(DETAIL, 2),
  58: manualRow(DETAIL, 2),
  59: manualRow(DETAIL, 2),
  60: manualRow(OVERDUE, 2),
  // V.4 Hàng tồn kho: accounts 151 to 157, and what the person types about its condition.
  62: pair('asAt', closing(['151'])),
  63: pair('asAt', closing(['152'])),
  64: pair('asAt', closing(['153'])),
  65: pair('asAt', closing(['154'])),
  66: pair('asAt', closing(['155'])),
  67: pair('asAt', closing(['156'])),
  68: pair('asAt', closing(['157'])),
  71: { ...manualRow(DETAIL, 2), outOfTotal: true },
  72: { ...manualRow(DETAIL, 2), outOfTotal: true },
  // V.7 Xây dựng cơ bản dở dang: 2411, 2412, 2413.
  107: pair('asAt', closing(['2411'])),
  108: pair('asAt', closing(['2412'])),
  109: pair('asAt', closing(['2413'])),
  // V.8 Tài sản khác: prepaid expenses (242) and what the State owes the company (debit balances of 333).
  112: pair('asAt', closing(['242'])),
  113: pair(
    'asAt',
    bySide(['TT133-413 Thuế và các khoản phải nộp Nhà nước'], 'debit'),
  ),
};

/** The Cộng of a table that is a line of the statement must agree with it; the screen warns when it does not. */
export const B09_DNN_CHECKS: readonly {
  readonly row: string;
  readonly table: string;
  readonly label: string;
  readonly statement: RowSource;
}[] = [
  {
    row: '32',
    table: 'V.1',
    label: 'B01a-DNN 110',
    statement: pair('asAt', same('B01a', 'ms_110')),
  },
  {
    row: '69',
    table: 'V.4',
    label: 'B01a-DNN 141',
    statement: pair('asAt', same('B01a', 'ms_141')),
  },
  {
    row: '110',
    table: 'V.7',
    label: 'B01a-DNN 170',
    statement: pair('asAt', same('B01a', 'ms_170')),
  },
];
