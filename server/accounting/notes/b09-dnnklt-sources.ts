import { B09_DNN_SOURCES } from './b09-dnn-sources.js';
import { B09_DNSN_SOURCES } from './b09-dnsn-sources.js';
import {
  closing,
  manualRow,
  movement,
  pair,
  related,
  same,
  type AutoCell,
  type RowSource,
} from './note-dsl.js';

/**
 * Where each figure of B09-DNNKLT comes from (Circular 133 Điều 81 mục 3 for the enterprise that no longer meets the going-concern assumption;
 * docs/design/accounting-fields/bctc-bo-sung.md 2.5). The key is the `order` of the row on the form. The tables are those of B09-DNN
 * in the same words (cash, stock, payables, taxes, provisions, equity and the result tables), so a line takes the reading of its twin in
 * `b09-dnn-sources.ts` ({@link TWINS}: this form's order to that form's order); the lines only this form has are written below.
 */
const TWINS: readonly (readonly [number, number])[] = [
  // V.1
  [29, 29],
  [30, 30],
  [31, 31],
  // V.2 a) Chứng khoán kinh doanh and its three lines
  [34, 34],
  [35, 35],
  [36, 36],
  [37, 37],
  // V.3: other receivables, missing assets, bad debts
  [48, 51],
  [49, 52],
  [50, 53],
  [51, 54],
  [53, 56],
  [54, 57],
  [55, 58],
  [56, 59],
  [57, 60],
  // V.4: stock by account and the two typed lines
  [59, 62],
  [60, 63],
  [61, 64],
  [62, 65],
  [63, 66],
  [64, 67],
  [65, 68],
  [68, 71],
  [69, 72],
  // V.7: payables
  [92, 121],
  [93, 122],
  [94, 123],
  [95, 124],
  [96, 125],
  [97, 126],
  [98, 127],
  // V.9: provisions
  [103, 140],
  [104, 141],
  [105, 142],
  // V.10: equity (the same four lines of seven figures)
  [109, 146],
  [110, 147],
  [111, 148],
  [112, 149],
  // VI: the result tables (the other revenue, the deductions and the splits typed, the expenses by account, the tax)
  [132, 169],
  [133, 170],
  [137, 174],
  [138, 175],
  [139, 176],
  [142, 179],
  [143, 180],
  [144, 181],
  [145, 182],
  [146, 183],
  [147, 184],
  [150, 187],
  [151, 188],
  [152, 189],
  [153, 190],
  [154, 191],
  [155, 192],
  [158, 195],
  [159, 196],
  [160, 197],
  [161, 198],
  [162, 199],
  [166, 203],
  [167, 204],
  [168, 205],
  [172, 209],
  [173, 210],
  [174, 211],
  [175, 212],
  [176, 213],
  [179, 216],
  [180, 217],
  [181, 218],
  [182, 219],
  [185, 222],
  [186, 223],
  [187, 224],
];

const DETAIL =
  'The circular names this line but the chart of accounts has no account for it: the person who writes the note types the figure.';
const FLAG =
  'The loans are not kept by party in the ledger, so the part from related parties cannot be read from it: the person who writes the note types the figure.';

/**
 * V.5: the net book value of each kind of fixed asset, opening, increase, decrease and closing. The value is the cost account and its
 * accumulated depreciation together, so the increase is the debit side of both and the decrease the credit side (the depreciation of the
 * year is on the credit side of the second), and opening + increase - decrease = closing.
 */
const bookValue = (accounts: readonly string[]): RowSource => ({
  cells: [
    {
      kind: 'auto',
      layout: 'asAt',
      column: 1,
      body: closing(accounts),
    },
    {
      kind: 'auto',
      layout: 'period',
      column: 0,
      body: movement(accounts, 'mv', 'debit'),
    },
    {
      kind: 'auto',
      layout: 'period',
      column: 0,
      body: movement(accounts, 'mv', 'credit'),
    },
    {
      kind: 'auto',
      layout: 'asAt',
      column: 0,
      body: closing(accounts),
    },
  ] satisfies AutoCell[],
});

const own: Readonly<Record<number, RowSource>> = {
  // V.2: term deposits (1281) and investments in other units (228).
  39: pair('asAt', closing(['1281'])),
  41: pair('asAt', closing(['228'])),
  // V.3: the related-party lines.
  44: {
    ...pair('asAt', related(['TT133-131 Phải thu của khách hàng'], 'debit')),
    outOfTotal: true,
  },
  46: {
    ...pair('asAt', related(['TT133-411 Phải trả người bán'], 'debit')),
    outOfTotal: true,
  },
  // V.5: net book value of the tangible, intangible and leased assets and of the investment property.
  73: bookValue(['2111', '2141']),
  74: bookValue(['2113', '2143']),
  75: bookValue(['2112', '2142']),
  76: bookValue(['217', '2147']),
  // V.7: a) payables to suppliers, and the related-party line.
  87: pair('asAt', same('B01a', 'ms_311')),
  90: { ...B09_DNN_SOURCES[119], outOfTotal: true },
  // V.8: one line for each tax account.
  100: B09_DNSN_SOURCES[30],
  // V.6: loans have the same term split as V.11 of B09-DNN: typed until that table is automated.
  81: manualRow(DETAIL, 4),
  82: manualRow(FLAG, 4),
  83: manualRow(DETAIL, 4),
  84: manualRow(FLAG, 4),
};

export const B09_DNNKLT_SOURCES: Readonly<Record<number, RowSource>> = {
  ...Object.fromEntries(
    TWINS.map(([form, twin]) => [form, B09_DNN_SOURCES[twin]] as const),
  ),
  ...own,
};

/** The Cộng of a table that is a line of a statement must agree with it (the same checks as B09-DNN, by this form's rows). */
export const B09_DNNKLT_CHECKS: readonly {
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
    row: '66',
    table: 'V.4',
    label: 'B01a-DNN 141',
    statement: pair('asAt', same('B01a', 'ms_141')),
  },
  {
    row: '106',
    table: 'V.9',
    label: 'B01a-DNN 318',
    statement: pair('asAt', same('B01a', 'ms_318')),
  },
  {
    row: '140',
    table: 'VI.2',
    label: 'B02-DNN 02',
    statement: pair('period', same('B02', 'ms_02')),
  },
  {
    row: '148',
    table: 'VI.3',
    label: 'B02-DNN 11',
    statement: pair('period', same('B02', 'ms_11')),
  },
  {
    row: '156',
    table: 'VI.4',
    label: 'B02-DNN 21',
    statement: pair('period', same('B02', 'ms_21')),
  },
  {
    row: '177',
    table: 'VI.7',
    label: 'B02-DNN 31',
    statement: pair('period', same('B02', 'ms_31')),
  },
  {
    row: '183',
    table: 'VI.8',
    label: 'B02-DNN 32',
    statement: pair('period', same('B02', 'ms_32')),
  },
];
