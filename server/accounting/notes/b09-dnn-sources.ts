import { B09_DNSN_SOURCES } from './b09-dnsn-sources.js';
import {
  bySide,
  calc,
  closing,
  manualRow,
  movement,
  pair,
  related,
  relatedLoan,
  same,
  type AutoCell,
  type Layout,
  type RowBody,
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
const SPLIT =
  'The circular splits this line by kind, and the chart of accounts does not: the person who writes the note types the figure, and the Cộng is checked against the statement.';
const OVERDUE =
  'Overdue receivables need the agreed due dates of each debt; the ledger does not carry them for this line, so the person who writes the note types the figure.';

/**
 * V.13 Vốn chủ sở hữu: seven figures for each of four lines. The two lines of balances are the equity lines of B01a-DNN (the opening and
 * the closing of the year, so the table is the statement spread by kind of equity); the two lines of movement are the credit side
 * (Tăng vốn) and the debit side (Giảm vốn) of the same accounts over the year, so opening + increase - decrease = closing.
 */
const EQUITY_ACCOUNTS: readonly (readonly string[])[] = [
  ['4111'],
  ['4112'],
  ['4118'],
  ['419'],
  ['413'],
  ['421', '418'],
];
const EQUITY_LINES = [
  'ms_411',
  'ms_412',
  'ms_413',
  'ms_414',
  'ms_415',
] as const;
const equityCells = (
  layout: Layout,
  column: 0 | 1,
  bodies: readonly RowBody[],
  helpers: (Readonly<Record<string, RowBody>> | undefined)[] = [],
): AutoCell[] =>
  bodies.map((body, at) => ({
    kind: 'auto',
    layout,
    column,
    body,
    ...(helpers[at] ? { helpers: helpers[at] } : {}),
  }));
/**
 * The profit not yet distributed is line 417 of the statement, which adds the profit of the years and of this year that no closing voucher
 * has moved to 421 yet (`fs.unclosedProfit`); the helpers are the rows of that line, so the table cannot differ from the statement.
 */
const PROFIT_ROWS = ['h417a_ad', 'h417a_u', 'h417b_ad', 'h417b_u'] as const;
const profitHelpers = (): Record<string, RowBody> =>
  Object.fromEntries(PROFIT_ROWS.map((code) => [code, same('B01a', code)]));
const PROFIT_SUM = PROFIT_ROWS.join(' + ');
/** The balances: the five lines of equity, the funds with the undistributed profit, and their total (line 400). */
const equityBalance = (column: 0 | 1): RowSource => ({
  cells: equityCells(
    'asAt',
    column,
    [
      ...EQUITY_LINES.map((code) => same('B01a', code)),
      calc(`funds + ${PROFIT_SUM}`),
      calc(
        `${EQUITY_LINES.map((_, at) => `e${at}`).join(' + ')} + funds + ${PROFIT_SUM}`,
      ),
    ],
    [
      ...EQUITY_LINES.map(() => undefined),
      { funds: same('B01a', 'ms_416'), ...profitHelpers() },
      {
        ...Object.fromEntries(
          EQUITY_LINES.map((code, at) => [`e${at}`, same('B01a', code)]),
        ),
        funds: same('B01a', 'ms_416'),
        ...profitHelpers(),
      },
    ],
  ),
});
/** The movement over the year: credit side for the increase, debit side for the decrease; the profit of this year not yet closed counts as an increase. */
const equityMovement = (side: 'credit' | 'debit'): RowSource => ({
  cells: equityCells(
    'period',
    0,
    [
      ...EQUITY_ACCOUNTS.slice(0, 5).map((accounts) =>
        movement(accounts, 'mv', side),
      ),
      side === 'credit'
        ? calc('moved + open')
        : movement(EQUITY_ACCOUNTS[5], 'mv', side),
      side === 'credit'
        ? calc('moved + open')
        : movement(EQUITY_ACCOUNTS.flat(), 'mv', side),
    ],
    side === 'credit'
      ? [
          ...EQUITY_ACCOUNTS.slice(0, 5).map(() => undefined),
          {
            moved: movement(EQUITY_ACCOUNTS[5], 'mv', 'credit'),
            open: same('B01a', 'h417b_u'),
          },
          {
            moved: movement(EQUITY_ACCOUNTS.flat(), 'mv', 'credit'),
            open: same('B01a', 'h417b_u'),
          },
        ]
      : [],
  ),
});

/**
 * V.5 and V.6: for one kind of asset the cost, the accumulated depreciation and the book value, each with its opening, increase, decrease and
 * closing. The cost grows on the debit side, the depreciation on the credit side; the book value is both accounts together, so its increase is
 * the debit side of both and its decrease the credit side, and opening + increase - decrease = closing on every line.
 */
const assetLine = (
  accounts: readonly string[],
  side: 'debit' | 'credit',
): RowSource => {
  const grow = side === 'debit' ? 'debit' : 'credit';
  const shrink = side === 'debit' ? 'credit' : 'debit';
  return {
    cells: [
      {
        kind: 'auto',
        layout: 'asAt',
        column: 1,
        body: closing(accounts, side),
      },
      {
        kind: 'auto',
        layout: 'period',
        column: 0,
        body: movement(accounts, 'mv', grow),
      },
      {
        kind: 'auto',
        layout: 'period',
        column: 0,
        body: movement(accounts, 'mv', shrink),
      },
      {
        kind: 'auto',
        layout: 'asAt',
        column: 0,
        body: closing(accounts, side),
      },
    ] satisfies AutoCell[],
  };
};
const bookLine = (cost: string, depreciation: string): RowSource => ({
  cells: [
    {
      kind: 'auto',
      layout: 'asAt',
      column: 1,
      body: closing([cost, depreciation]),
    },
    {
      kind: 'auto',
      layout: 'period',
      column: 0,
      body: movement([cost, depreciation], 'mv', 'debit'),
    },
    {
      kind: 'auto',
      layout: 'period',
      column: 0,
      body: movement([cost, depreciation], 'mv', 'credit'),
    },
    {
      kind: 'auto',
      layout: 'asAt',
      column: 0,
      body: closing([cost, depreciation]),
    },
  ] satisfies AutoCell[],
});
const TERM =
  'The circular splits the movement of the loans by term; the ledger holds the movement of the account, not of its term, so the person who writes the note types it.';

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
  // V.5 Tăng, giảm tài sản cố định: tangible (2111, 2141), intangible (2113, 2143) and leased (2112, 2142) assets.
  77: assetLine(['2111'], 'debit'),
  78: assetLine(['2141'], 'credit'),
  79: bookLine('2111', '2141'),
  81: assetLine(['2113'], 'debit'),
  82: assetLine(['2143'], 'credit'),
  83: bookLine('2113', '2143'),
  85: assetLine(['2112'], 'debit'),
  86: assetLine(['2142'], 'credit'),
  87: bookLine('2112', '2142'),
  // V.6 Bất động sản đầu tư: the chart has one account for it (217) and one for its depreciation (2147), so the lines of the property
  // for lease take both; the property held for a rise in price, and its impairment, are typed.
  95: assetLine(['217'], 'debit'),
  96: assetLine(['2147'], 'credit'),
  97: bookLine('217', '2147'),
  99: manualRow(DETAIL, 4),
  100: manualRow(DETAIL, 4),
  101: manualRow(DETAIL, 4),
  102: manualRow(DETAIL, 4),
  // V.11 Vay và nợ thuê tài chính: the short-term part by the terms of the accounts, the movement of the loans typed by term; the Cộng is
  // line 316 of the statement with the movement of 341.
  132: {
    cells: [
      {
        kind: 'auto',
        layout: 'asAt',
        column: 0,
        body: bySide(['TT133-416 Vay và nợ thuê tài chính ngắn hạn'], 'credit'),
      },
      { kind: 'manual', reason: TERM },
      { kind: 'manual', reason: TERM },
      {
        kind: 'auto',
        layout: 'asAt',
        column: 1,
        body: bySide(['TT133-416 Vay và nợ thuê tài chính ngắn hạn'], 'credit'),
      },
    ],
  },
  // The related-party lines, by the lender on the ledger lines: short-term and long-term loans (3411) told apart by the category of the
  // account, and the finance leases (3412).
  133: relatedLoan(['3411'], 'TT133-416 Vay và nợ thuê tài chính ngắn hạn'),
  135: relatedLoan(['3411'], 'TT133-425 Vay và nợ thuê tài chính dài hạn'),
  137: relatedLoan(['3412']),
  138: {
    cells: [
      { kind: 'auto', layout: 'asAt', column: 0, body: same('B01a', 'ms_316') },
      {
        kind: 'auto',
        layout: 'period',
        column: 0,
        body: movement(['341'], 'mv', 'credit'),
      },
      {
        kind: 'auto',
        layout: 'period',
        column: 0,
        body: movement(['341'], 'mv', 'debit'),
      },
      { kind: 'auto', layout: 'asAt', column: 1, body: same('B01a', 'ms_316') },
    ],
  },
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

  // V.9 Các khoản phải trả: the accounts of the lines (credit balances); the related-party lines are the parties marked on their customer or supplier record.
  117: {
    ...pair('asAt', related(['TT133-411 Phải trả người bán'], 'credit')),
    outOfTotal: true,
  },
  119: {
    ...pair('asAt', related(['TT133-131 Phải thu của khách hàng'], 'credit')),
    outOfTotal: true,
  },
  121: pair('asAt', closing(['335'], 'credit')),
  122: pair('asAt', closing(['3368'], 'credit')),
  123: pair('asAt', closing(['338'], 'credit')),
  124: pair('asAt', closing(['3381'], 'credit')),
  125: pair('asAt', closing(['3382', '3383', '3384', '3385'], 'credit')),
  126: pair('asAt', closing(['3386', '3387', '3388'], 'credit')),
  127: manualRow(OVERDUE, 2),
  // V.10 Thuế và các khoản phải nộp nhà nước: one line for each tax account, the same four figures as IV.4 of B09-DNSN.
  129: B09_DNSN_SOURCES[30],
  // V.13 Vốn chủ sở hữu: the opening, the increase, the decrease and the closing of each kind of equity.
  146: equityBalance(1),
  147: equityMovement('credit'),
  148: equityMovement('debit'),
  149: equityBalance(0),
  // V.12 Dự phòng phải trả: 3521, 3522, 3524.
  140: pair('asAt', closing(['3521'], 'credit')),
  141: pair('asAt', closing(['3522'], 'credit')),
  142: pair('asAt', closing(['3524'], 'credit')),
  // VI.1 Doanh thu: the other revenue (5118), and the Cộng is line 01 of B02-DNN (the lines by kind of sale are not cells of the form).
  169: pair('period', movement(['5118'], 'pl', 'creditMinusDebit')),
  170: pair('period', same('B02', 'ms_01')),
  // VI.2 to VI.5, VI.7, VI.8: the circular's split is not by account (the chart has no account for it): typed, checked against the statement.
  174: manualRow(SPLIT, 2),
  175: manualRow(SPLIT, 2),
  176: manualRow(SPLIT, 2),
  179: manualRow(SPLIT, 2),
  180: manualRow(SPLIT, 2),
  181: manualRow(SPLIT, 2),
  182: manualRow(SPLIT, 2),
  183: manualRow(SPLIT, 2),
  184: manualRow(SPLIT, 2),
  187: manualRow(SPLIT, 2),
  188: manualRow(SPLIT, 2),
  189: manualRow(SPLIT, 2),
  190: manualRow(SPLIT, 2),
  191: manualRow(SPLIT, 2),
  192: manualRow(SPLIT, 2),
  195: manualRow(SPLIT, 2),
  196: manualRow(SPLIT, 2),
  197: manualRow(SPLIT, 2),
  198: manualRow(SPLIT, 2),
  199: manualRow(SPLIT, 2),
  200: manualRow(SPLIT, 2),
  201: manualRow(SPLIT, 2),
  // VI.6 Chi phí quản lý kinh doanh: 6422 and 6421; the reductions are typed.
  203: pair('period', movement(['6422'], 'pl', 'debitMinusCredit')),
  204: pair('period', movement(['6421'], 'pl', 'debitMinusCredit')),
  205: manualRow(SPLIT, 2),
  209: manualRow(SPLIT, 2),
  210: manualRow(SPLIT, 2),
  211: manualRow(SPLIT, 2),
  212: manualRow(SPLIT, 2),
  213: manualRow(SPLIT, 2),
  216: manualRow(SPLIT, 2),
  217: manualRow(SPLIT, 2),
  218: manualRow(SPLIT, 2),
  219: manualRow(SPLIT, 2),
  // VI.9 Chi phí thuế TNDN hiện hành: 821 for the year, the correction of earlier years typed, the total is line 51 of B02-DNN.
  222: pair('period', movement(['821'], 'pl', 'debitMinusCredit')),
  223: manualRow(SPLIT, 2),
  224: pair('period', same('B02', 'ms_51')),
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
  {
    row: '177',
    table: 'VI.2',
    label: 'B02-DNN 02',
    statement: pair('period', same('B02', 'ms_02')),
  },
  {
    row: '185',
    table: 'VI.3',
    label: 'B02-DNN 11',
    statement: pair('period', same('B02', 'ms_11')),
  },
  {
    row: '193',
    table: 'VI.4',
    label: 'B02-DNN 21',
    statement: pair('period', same('B02', 'ms_21')),
  },
  {
    row: '214',
    table: 'VI.7',
    label: 'B02-DNN 31',
    statement: pair('period', same('B02', 'ms_31')),
  },
  {
    row: '220',
    table: 'VI.8',
    label: 'B02-DNN 32',
    statement: pair('period', same('B02', 'ms_32')),
  },
  {
    row: '143',
    table: 'V.12',
    label: 'B01a-DNN 318',
    statement: pair('asAt', same('B01a', 'ms_318')),
  },
];
