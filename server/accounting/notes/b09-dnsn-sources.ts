import {
  calc,
  closing,
  manualRow,
  movement,
  pair,
  same,
  type AutoCell,
  type RowSource,
} from './note-dsl.js';

/**
 * Where each figure of B09-DNSN comes from (Circular 133 Điều 82 mục 3; docs/design/accounting-fields/bctc-bo-sung.md 2.5). The key is the
 * `order` of the row on the form (`tt133-note-forms.ts`); a Cộng is the sum of its table, never listed here.
 */
const CHI_TIET =
  'The circular gives no name and no account for this line ("Chi tiết theo yêu cầu quản lý"): the person who writes the note names it and types its figures.';

export const B09_DNSN_SOURCES: Readonly<Record<number, RowSource>> = {
  // IV.1 Tiền và tương đương tiền: 111, 112, and the rest of code 110 of the statement (term deposits of up to three months).
  13: pair('asAt', closing(['111'])),
  14: pair('asAt', closing(['112'])),
  15: pair('asAt', calc('total - cash - bank'), {
    total: same('B01a', 'ms_110'),
    cash: closing(['111']),
    bank: closing(['112']),
  }),
  // IV.2 Các khoản phải thu: the lines are the company's.
  18: manualRow(CHI_TIET, 2, { typedName: true }),
  19: manualRow(CHI_TIET, 2, { typedName: true }),
  // IV.3 Hàng tồn kho: accounts 151 to 157 (155 and 156 together on one line).
  22: pair('asAt', closing(['151'])),
  23: pair('asAt', closing(['152'])),
  24: pair('asAt', closing(['153'])),
  25: pair('asAt', closing(['154'])),
  26: pair('asAt', closing(['155', '156'])),
  27: pair('asAt', closing(['157'])),
  // IV.4 Thuế và các khoản phải nộp nhà nước: one line for each tax account (333xx) that has a figure.
  30: {
    cells: [],
    perAccount: {
      accounts: ['333'],
      cells: (number): readonly AutoCell[] => [
        {
          kind: 'auto',
          layout: 'asAt',
          column: 1,
          body: closing([number], 'credit'),
        },
        {
          kind: 'auto',
          layout: 'period',
          column: 0,
          body: movement([number], 'mv', 'credit'),
        },
        {
          kind: 'auto',
          layout: 'period',
          column: 0,
          body: movement([number], 'mv', 'debit'),
        },
        {
          kind: 'auto',
          layout: 'asAt',
          column: 0,
          body: closing([number], 'credit'),
        },
      ],
    },
  },
  // IV.5 Phải trả khác: the circular gives the total and no line; it is the "Phải trả khác" lines of B01a-DNN that code 360 of B01-DNSN adds.
  34: pair('asAt', calc('a + b + c + d + e'), {
    a: same('B01a', 'ms_315'),
    b: same('B01a', 'ms_317'),
    c: same('B01a', 'ms_318'),
    d: same('B01a', 'ms_319'),
    e: same('B01a', 'ms_320'),
  }),
  // V.1 Doanh thu thuần: the two lines of statement lines 01 and 02 of B02-DNN.
  39: pair('period', same('B02', 'ms_01')),
  40: pair('period', same('B02', 'ms_02')),
  // V.2 Chi phí quản lý kinh doanh: 6421 and 6422.
  42: pair('period', movement(['6421'], 'pl', 'debitMinusCredit')),
  43: pair('period', movement(['6422'], 'pl', 'debitMinusCredit')),
  // V.3 Lãi/lỗ: 515 less 635, and 711 less 811.
  45: pair('period', movement(['515', '635'], 'pl', 'creditMinusDebit')),
  46: pair('period', movement(['711', '811'], 'pl', 'creditMinusDebit')),
};

/**
 * The sums a typed table must agree with: the Cộng of IV.2 is code 130 of B01-DNSN, which adds lines 131 to 136 of B01a-DNN. The screen
 * warns when they differ and never refuses (a note is the company's own statement; the warning says which statement line it disagrees with).
 */
export const B09_DNSN_CHECKS: readonly {
  readonly row: string;
  readonly table: string;
  readonly label: string;
  readonly statement: RowSource;
}[] = [
  {
    row: '20',
    table: 'IV.2',
    label: 'B01-DNSN 130',
    statement: pair('asAt', calc('a + b + c + d + e + f'), {
      a: same('B01a', 'ms_131'),
      b: same('B01a', 'ms_132'),
      c: same('B01a', 'ms_133'),
      d: same('B01a', 'ms_134'),
      e: same('B01a', 'ms_135'),
      f: same('B01a', 'ms_136'),
    }),
  },
];
