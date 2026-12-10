import type { TemplateRowSeed } from '../financial/template-types.js';
import { TT99_TEMPLATES } from '../financial/tt99-templates.js';
import {
  calc,
  closing,
  manual,
  pair,
  relatedLoan,
  type AutoCell,
  type Cell,
  type Layout,
  type RowBody,
  type RowSource,
} from './note-dsl.js';
import type { NoteFormKey } from './note-types.js';
import { TT99_NOTE_FORMS } from './tt99-note-forms.js';

/**
 * Where each figure of B09-DN and B09-DNKLT (Circular 99, Phụ lục IV) comes from. The key is the `order` of the row on the form
 * (`tt99-note-forms.ts`); a Cộng is the sum of the lines above it in its table, never listed here. A line that restates a line of B01-DN
 * or B02-DN takes that line's own reading, so the note and the statement cannot disagree; a line that is one account of the chart reads
 * that account. Every other figure is typed, with the reason the ledger cannot give it.
 */
const DETAIL =
  'The circular lists this line, but no account or statement line holds exactly it: the person who writes the note types the figure.';
const VALUE =
  'Fair value, recoverable amount and the provision of each item are the company’s valuation, not a figure of the ledger.';
const PROVISION =
  'The provision account is not split the way this table is, so the person who writes the note types the figure.';
const PARTY =
  'The form asks for the parties above 10% of the balance and the others together: the person who writes the note picks them and types the figures.';
const KIND =
  'The chart of accounts does not split the account by the kinds this table lists.';
const CAUSE =
  'The ledger records the amount, not why the asset, the capital or the provision moved.';
const CONTRACT =
  'Terms, due dates, rates and overdue amounts come from the contracts, which the ledger does not carry.';
const JUDGED =
  'Which debts are bad, what can still be recovered and who owes it is the company’s assessment.';
const TAX =
  'The figure comes from the tax computation (temporary differences, rates, adjustments), not from the ledger.';
const OUTSIDE =
  'Quantities, shares, commitments and restrictions are not amounts kept in the general ledger.';

/** Why a typed cell of a table is typed, by the number of the table on the form. */
const reasonOf = (table: string): string => {
  // The tables of the results (VI.* on one form, VII.* on the other) are told apart from those of the balance sheet (V.*).
  const id = table.replace(/^VII?\./u, 'P.');
  if (id.startsWith('P.11')) return TAX;
  if (id.startsWith('P.')) return KIND;
  if (/^V\.2\./u.test(id)) return VALUE;
  if (/^V\.(3|4)$/u.test(id)) return PARTY;
  if (/^V\.6$/u.test(id)) return JUDGED;
  // Cost is read from the ledger; the provision beside it is one account for every kind of stock.
  if (/^V\.7$/u.test(id)) return PROVISION;
  if (/^V\.(9|10|11|13|25|27\.a|27\.c)(\.|$)/u.test(id)) return CAUSE;
  if (/^V\.(16|23)/u.test(id)) return CONTRACT;
  if (/^V\.26/u.test(id)) return TAX;
  if (/^V\.(27\.d|30|31)/u.test(id)) return OUTSIDE;
  if (/^V\.(5|8|12|14|15|19|20|22)/u.test(id)) return KIND;
  return DETAIL;
};

const rowOfStatement = (key: 'B01' | 'B02', code: string): TemplateRowSeed => {
  const row = TT99_TEMPLATES.find((t) => t.key === key)?.rows.find(
    (r) => r.referenceCode === code,
  );
  if (!row) throw new Error(`no row ${code} in ${key}`);
  return row;
};
const bodyOf = (row: TemplateRowSeed): RowBody => ({
  dataSource: row.dataSource,
  ...(row.balanceType ? { balanceType: row.balanceType } : {}),
  reverseSign: row.reverseSign,
  ...(row.calculationFormula
    ? { calculationFormula: row.calculationFormula }
    : {}),
});

interface Reading {
  readonly body: RowBody;
  readonly helpers?: Readonly<Record<string, RowBody>>;
}
const plain = (body: RowBody): Reading => ({ body });
/** One line of B01-DN. */
const line = (code: string): Reading =>
  plain(bodyOf(rowOfStatement('B01', code)));
/** Lines of B01-DN or B02-DN added together (the form of a company not a going concern has one line for the short and the long term). */
const added = (key: 'B01' | 'B02', codes: readonly string[]): Reading => ({
  body: calc(codes.map((_, at) => `p${at}`).join(' + ')),
  helpers: Object.fromEntries(
    codes.map((code, at) => [`p${at}`, bodyOf(rowOfStatement(key, code))]),
  ),
});
/** Line 163 of B01-DN is a calculation over two hidden rows. */
const taxReceivable: Reading = {
  body: calc('ad + other'),
  helpers: {
    ad: bodyOf(rowOfStatement('B01', 'h163_ad')),
    other: bodyOf(rowOfStatement('B01', 'h163_s')),
  },
};
const result = (code: string): Reading =>
  plain(bodyOf(rowOfStatement('B02', code)));
/** Line 50 of B02-DN (profit before tax) from the lines it is made of. */
const profitBeforeTax: Reading = {
  body: calc('h01 - h02 - h11 + h21 + h22 - h23 - h25 - h26 + h31 - h32'),
  helpers: Object.fromEntries(
    ['01', '02', '11', '21', '22', '23', '25', '26', '31', '32'].map((code) => [
      `h${code}`,
      bodyOf(rowOfStatement('B02', `ms_${code}`)),
    ]),
  ),
};
/** What the parties marked "Bên liên quan" owe (`debit`) or are owed (`credit`) on the accounts of a category. */
const relatedBalance = (category: string, side: 'debit' | 'credit'): Reading =>
  plain({
    dataSource: 'customSource',
    reverseSign: false,
    calculationFormula: JSON.stringify({
      source: 'tt99.partyBalance',
      params: { categories: [category], side, term: 'all', related: true },
    }),
  });
const RECEIVABLE = 'TT99-131 Phải thu của khách hàng';
const PAYABLE = 'TT99-311 Phải trả người bán';
const account = (
  numbers: readonly string[],
  side: 'debit' | 'credit' = 'debit',
): Reading => plain(closing(numbers, side));

type Spec = (table: string, width: number) => RowSource;
const cell = (layout: Layout, column: 0 | 1, reading: Reading): AutoCell => ({
  kind: 'auto',
  layout,
  column,
  body: reading.body,
  ...(reading.helpers ? { helpers: reading.helpers } : {}),
});
/** A line with the figures of the ledger in the columns named, the other columns typed. */
const filled =
  (
    cells: Readonly<Record<number, AutoCell>>,
    extra: Partial<RowSource> = {},
  ): Spec =>
  (table, width) => ({
    cells: manual(reasonOf(table), width).map(
      (typed, at): Cell => cells[at] ?? typed,
    ),
    ...extra,
  });
/** A balance in two columns: the end of the year, then its opening. */
const balance = (
  reading: Reading,
  closingColumn = 0,
  openingColumn = 1,
  extra: Partial<RowSource> = {},
): Spec =>
  filled(
    {
      [closingColumn]: cell('asAt', 0, reading),
      [openingColumn]: cell('asAt', 1, reading),
    },
    extra,
  );
/** An amount of the year, then of the year before. */
const yearly =
  (reading: Reading): Spec =>
  () =>
    pair('period', reading.body, reading.helpers);
/** The cost of a kind of stock or investment: the columns "Giá gốc" of the end of the year and of its opening. */
const cost = (number: string, opening: number): Spec =>
  balance(account([number]), 0, opening);
/**
 * Fixed assets: the ledger gives the whole of cost, depreciation and book value ("Tổng cộng", the column `at`), not each kind of asset.
 * `column` 1 is the opening of the year, 0 its end.
 */
const total = (at: number, column: 0 | 1, reading: Reading): Spec =>
  filled({ [at]: cell('asAt', column, reading) });
const assets = (
  at: number,
  costAccount: string,
  wearAccount: string,
  rows: {
    readonly cost: readonly [number, number?];
    readonly wear: readonly [number, number?];
    readonly net: readonly [number, number?];
  },
): Record<number, Spec> => {
  const gross = account([costAccount]);
  const wear = account([wearAccount], 'credit');
  const net = account([costAccount, wearAccount]);
  const out: Record<number, Spec> = {};
  for (const [orders, reading] of [
    [rows.cost, gross],
    [rows.wear, wear],
    [rows.net, net],
  ] as const) {
    const [opening, end] = orders;
    out[opening] = total(at, 1, reading);
    if (end !== undefined) out[end] = total(at, 0, reading);
  }
  return out;
};
const STOCKS = ['151', '152', '153', '154', '155', '156', '157', '158'];
const stocks = (first: number): Record<number, Spec> =>
  Object.fromEntries(STOCKS.map((number, at) => [first + at, cost(number, 2)]));
/** Tài sản thừa, kinh phí công đoàn and the three insurances are each one account of 338. */
const PAYABLE_OTHER = ['3381', '3382', '3383', '3384', '3386'];
const otherPayables = (first: number): Record<number, Spec> =>
  Object.fromEntries(
    PAYABLE_OTHER.map((number, at) => [
      first + at,
      balance(account([number], 'credit')),
    ]),
  );
const loans =
  (reading: Reading): Spec =>
  (table, width) =>
    balance(reading, 0, 3)(table, width);

const READ_B09_DN: Readonly<Record<number, Spec>> = {
  // V.1 Tiền.
  80: balance(account(['111'])),
  81: balance(account(['112'])),
  82: balance(account(['113'])),
  83: balance(line('ms_112')),
  // V.2.c: the cost of the capital put into other entities.
  112: cost('221', 3),
  113: cost('222', 3),
  114: cost('2281', 3),
  // V.3 and V.4.
  122: balance(line('ms_131'), 0, 2),
  125: balance(line('ms_211'), 0, 2),
  126: balance(relatedBalance(RECEIVABLE, 'debit'), 0, 2),
  130: balance(line('ms_135'), 0, 2),
  137: balance(line('ms_215'), 0, 2),
  // V.7 Hàng tồn kho.
  ...stocks(159),
  // V.9 to V.11 Tài sản cố định.
  ...assets(5, '211', '2141', {
    cost: [182, 189],
    wear: [191, 197],
    net: [199, 200],
  }),
  ...assets(5, '213', '2143', {
    cost: [210, 217],
    wear: [219, 224],
    net: [226, 227],
  }),
  ...assets(4, '212', '2142', {
    cost: [235, 241],
    wear: [243, 249],
    net: [251, 252],
  }),
  // V.14, V.15.
  332: balance(line('ms_161')),
  333: balance(line('ms_271')),
  336: balance(line('ms_165')),
  337: balance(line('ms_274')),
  // V.16: the balances of the loans; the loans from related parties with their movement when every line names its lender.
  340: loans(line('ms_321')),
  341: loans(line('ms_339')),
  342: () => relatedLoan(['341']),
  // V.17, V.18.
  361: balance(line('ms_311')),
  364: balance(line('ms_331')),
  370: balance(relatedBalance(PAYABLE, 'credit')),
  372: balance(line('ms_313')),
  // V.19: "Đầu năm" is the first column, "Cuối năm" the last.
  377: balance(line('ms_314'), 3, 0),
  378: balance(line('ms_333'), 3, 0),
  381: balance(taxReceivable, 3, 0),
  // V.20 to V.22.
  386: balance(line('ms_316')),
  387: balance(line('ms_334')),
  ...otherPayables(391),
  404: balance(line('ms_319')),
  405: balance(line('ms_337')),
  // V.25: "Đầu năm" first, "Cuối năm" last.
  454: balance(line('ms_322'), 3, 0),
  456: balance(line('ms_343'), 3, 0),
  // The results.
  614: yearly(result('ms_24')),
  639: yearly(result('ms_26')),
  642: yearly(result('ms_25')),
  661: yearly(profitBeforeTax),
  669: yearly(result('ms_51')),
  670: yearly(result('ms_52')),
  671: yearly(added('B02', ['ms_51', 'ms_52'])),
};

const READ_B09_DNKLT: Readonly<Record<number, Spec>> = {
  78: balance(account(['111'])),
  79: balance(account(['112'])),
  80: balance(account(['113'])),
  81: balance(line('ms_112')),
  103: cost('221', 2),
  104: cost('222', 2),
  105: cost('2281', 2),
  111: balance(added('B01', ['ms_131', 'ms_211']), 0, 2),
  114: balance(relatedBalance(RECEIVABLE, 'debit'), 0, 2),
  ...stocks(143),
  // The opening figures only: the end of the year is at the revalued amount, which the company states.
  ...assets(5, '211', '2141', { cost: [162], wear: [170], net: [177] }),
  ...assets(5, '213', '2143', { cost: [188], wear: [196], net: [202] }),
  ...assets(4, '212', '2142', { cost: [211], wear: [218], net: [225] }),
  306: loans(added('B01', ['ms_321', 'ms_339'])),
  323: balance(added('B01', ['ms_311', 'ms_331'])),
  333: balance(line('ms_313')),
  ...otherPayables(351),
  360: balance(added('B01', ['ms_319', 'ms_337'])),
  561: yearly(result('ms_24')),
  583: yearly(result('ms_26')),
  586: yearly(result('ms_25')),
  605: yearly(profitBeforeTax),
  613: yearly(result('ms_51')),
  614: yearly(result('ms_52')),
  615: yearly(added('B02', ['ms_51', 'ms_52'])),
};

const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, at) => from + at);
/**
 * Lines that stay out of the Cộng: the parts of a line that is already counted ("+ …", "Trong đó", the parties under "a)"), a heading
 * whose lines are the ones counted, and a line that states a reason or another measure.
 */
const APART: Readonly<Record<'b09dn' | 'b09dnklt', ReadonlySet<number>>> = {
  b09dn: new Set([
    ...range(99, 102),
    ...range(104, 107),
    115,
    123,
    124,
    126,
    ...range(131, 136),
    138,
    155,
    174,
    342,
    348,
    353,
    358,
    362,
    363,
    367,
    368,
    376,
    380,
    390,
    406,
    410,
    574,
    578,
    579,
  ]),
  b09dnklt: new Set([139, 319, 324, 325, 328, 329, 366, 521, 525, 526]),
};

/** A line the circular leaves to the company to name ("- ...", "…", "1......"). */
const unnamed = (name: string): boolean => /^[-+\s\d.…]*$/u.test(name);

function sourcesOf(
  key: 'b09dn' | 'b09dnklt',
  read: Readonly<Record<number, Spec>>,
): Readonly<Record<number, RowSource>> {
  const form = TT99_NOTE_FORMS.find(
    (item) => item.key === (key satisfies NoteFormKey),
  )!;
  return Object.fromEntries(
    form.rows
      .filter((row) => row.type === 'tableRow')
      .map((row) => {
        const table = row.table!;
        const source =
          read[row.order]?.(table, row.cols) ??
          ({ cells: manual(reasonOf(table), row.cols) } satisfies RowSource);
        return [
          row.order,
          {
            ...source,
            ...(unnamed(row.name ?? '') ? { typedName: true } : {}),
            ...(APART[key].has(row.order) ? { outOfTotal: true } : {}),
          },
        ];
      }),
  );
}

export const B09_DN_SOURCES = sourcesOf('b09dn', READ_B09_DN);
export const B09_DNKLT_SOURCES = sourcesOf('b09dnklt', READ_B09_DNKLT);

/** The Cộng that must be a line of B01-DN or B02-DN: the screen says when what was typed does not add up to it. */
const check = (
  table: string,
  row: string,
  label: string,
  layout: Layout,
  code: string,
) => ({
  table,
  row,
  label,
  statement: pair(
    layout,
    bodyOf(rowOfStatement(layout === 'asAt' ? 'B01' : 'B02', code)),
  ),
});
export const B09_DN_CHECKS = [
  check('VII.2', '589', 'Các khoản giảm trừ doanh thu', 'period', 'ms_02'),
  check('VII.1', '582', 'Doanh thu', 'period', 'ms_01'),
  check('VII.3', '598', 'Giá vốn hàng bán', 'period', 'ms_11'),
  check('VII.5', '612', 'Doanh thu hoạt động tài chính', 'period', 'ms_22'),
  check('VII.6', '623', 'Chi phí tài chính', 'period', 'ms_23'),
  check('VII.7', '631', 'Thu nhập khác', 'period', 'ms_31'),
  check('VII.8', '637', 'Chi phí khác', 'period', 'ms_32'),
];
export const B09_DNKLT_CHECKS = [
  check('VI.2', '537', 'Các khoản giảm trừ doanh thu', 'period', 'ms_02'),
  check('VI.1', '529', 'Doanh thu', 'period', 'ms_01'),
  check('VI.3', '545', 'Giá vốn hàng bán', 'period', 'ms_11'),
  check('VI.5', '559', 'Doanh thu hoạt động tài chính', 'period', 'ms_22'),
  check('VI.6', '568', 'Chi phí tài chính', 'period', 'ms_23'),
  check('VI.7', '575', 'Thu nhập khác', 'period', 'ms_31'),
  check('VI.8', '581', 'Chi phí khác', 'period', 'ms_32'),
];
