import { TT133_TEMPLATES } from '../financial/tt133-templates.js';
import type { TemplateRowSeed } from '../financial/template-types.js';

/**
 * How the figures of a Thuyết minh (B09) are made (docs/design/accounting-fields/bctc-bo-sung.md 2.2): every figure of a table is read from
 * the ledger by a row of the report engine (`auto`) or typed by the person who writes the note (`manual`, with the reason the ledger cannot
 * give it). A line that is a statement line of B01a-DNN or B02-DNN takes that statement's own row ({@link same}), so the note and the
 * statement cannot disagree; a line of its own names accounts by number.
 */
export type Layout = 'asAt' | 'period';

/** The body of an engine row: what it reads. */
export type RowBody = Pick<
  TemplateRowSeed,
  'dataSource' | 'balanceType' | 'reverseSign' | 'calculationFormula'
>;

export interface AutoCell {
  readonly kind: 'auto';
  /** `asAt`: balances at the end of the year and at its opening; `period`: the year and the year before. */
  readonly layout: Layout;
  /** 0 is the column of this year, 1 the comparison column. */
  readonly column: 0 | 1;
  readonly body: RowBody;
  /** Hidden rows the body's formula (a `calculatedAmount`) names, by their local name. */
  readonly helpers?: Readonly<Record<string, RowBody>>;
}
export interface ManualCell {
  readonly kind: 'manual';
  /** Why the ledger cannot give the figure (shown beside the cell and checked by the compare script). */
  readonly reason: string;
}
export type Cell = AutoCell | ManualCell;

export interface RowSource {
  readonly cells: readonly Cell[];
  /** A line for each leaf account under these numbers that has a figure, named by the account (a table the circular leaves to the company). */
  readonly perAccount?: {
    readonly accounts: readonly string[];
    readonly cells: (number: string) => readonly Cell[];
  };
  /** The line stays out of the Cộng of its table ("Trong đó" lines). */
  readonly outOfTotal?: boolean;
  /** The line has no name on the form: the person who writes the note names it. */
  readonly typedName?: boolean;
  /**
   * A typed line the ledger can give when every line of these accounts names its party: then `cells` replaces the typed ones, else the
   * screen says why they are typed.
   */
  readonly whenPartyKnown?: {
    readonly accounts: readonly string[];
    readonly cells: readonly Cell[];
  };
}

const templateRow = (key: string, code: string): TemplateRowSeed => {
  const template = TT133_TEMPLATES.find((t) => t.key === key);
  const row = template?.rows.find((r) => r.referenceCode === code);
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

/** The body of a statement line of B01a-DNN (`B01a`) or B02-DNN (`B02`), by its reference code. */
export const same = (key: 'B01a' | 'B02', code: string): RowBody =>
  bodyOf(templateRow(key, code));

/** The balance of accounts by number at the end of the year and at its opening; `credit` for a liability or equity account. */
export const closing = (
  numbers: readonly string[],
  side: 'debit' | 'credit' = 'debit',
): RowBody => ({
  dataSource: 'accountData',
  balanceType: 'closingBalance',
  reverseSign: side === 'credit',
  calculationFormula: JSON.stringify(['account_number', 'in', numbers]),
});

/** What `fs.noteMovement` reads: the movement of accounts by number over the year (and the year before). */
export const movement = (
  accounts: readonly string[],
  family: 'pl' | 'mv',
  side: 'debit' | 'credit' | 'debitMinusCredit' | 'creditMinusDebit',
): RowBody => ({
  dataSource: 'customSource',
  reverseSign: false,
  calculationFormula: JSON.stringify({
    source: 'fs.noteMovement',
    params: { accounts, family, side },
  }),
});

/**
 * The balance of the accounts of a category (as the statement lines read it, `fs.balanceBySide`) on one side only: a debit balance of a
 * liability account is a receivable and the other way round.
 */
export const bySide = (
  categories: readonly string[],
  side: 'debit' | 'credit' | 'net',
): RowBody => ({
  dataSource: 'customSource',
  reverseSign: false,
  calculationFormula: JSON.stringify({
    source: 'fs.balanceBySide',
    params: { categories, side },
  }),
});

/**
 * What the parties marked "Bên liên quan" owe or are owed on the accounts of a category (`fs.partyBalance`, one side, no term split): the
 * "Trong đó: … các bên liên quan" lines of the receivables and payables tables.
 */
export const related = (
  categories: readonly string[],
  side: 'debit' | 'credit',
): RowBody => ({
  dataSource: 'customSource',
  reverseSign: false,
  calculationFormula: JSON.stringify({
    source: 'fs.partyBalance',
    params: { categories, side, term: 'all', related: true },
  }),
});

/** A calculated line: `formula` over the names of `helpers` (and nothing else). */
export const calc = (formula: string): RowBody => ({
  dataSource: 'calculatedAmount',
  reverseSign: false,
  calculationFormula: formula,
});

/** Two figures (this year, the year before) of one reading. */
export const pair = (
  layout: Layout,
  body: RowBody,
  helpers?: Readonly<Record<string, RowBody>>,
): RowSource => ({
  cells: [0, 1].map((column): AutoCell => ({
    kind: 'auto',
    layout,
    column: column as 0 | 1,
    body,
    ...(helpers ? { helpers } : {}),
  })),
});

export const manual = (reason: string, count: number): Cell[] =>
  Array.from({ length: count }, () => ({ kind: 'manual', reason }));

export const manualRow = (
  reason: string,
  count: number,
  extra: Partial<RowSource> = {},
): RowSource => ({ cells: manual(reason, count), ...extra });

/** Why the loans from related parties are typed when the ledger does not name each lender. */
export const NO_LENDER =
  'A line of the loan account names no lender, so the part from related parties cannot be read from the ledger: the person who writes the note types the figure.';

/**
 * "Trong đó: … từ các bên liên quan" of the loans table, four figures (Cuối năm, Tăng trong năm, Giảm trong năm, Đầu năm): read from the
 * ledger by the lender on each line (`fs.noteRelatedLoan`) when every line of the accounts has one, typed when not. Outside the Cộng.
 */
export const relatedLoan = (
  accounts: readonly string[],
  category?: string,
): RowSource => {
  const cell = (
    layout: Layout,
    column: 0 | 1,
    measure: 'balance' | 'increase' | 'decrease',
  ): AutoCell => ({
    kind: 'auto',
    layout,
    column,
    body: {
      dataSource: 'customSource',
      reverseSign: false,
      calculationFormula: JSON.stringify({
        source: 'fs.noteRelatedLoan',
        params: { accounts, ...(category ? { category } : {}), measure },
      }),
    },
  });
  return {
    cells: manual(NO_LENDER, 4),
    outOfTotal: true,
    whenPartyKnown: {
      accounts,
      cells: [
        cell('asAt', 0, 'balance'),
        cell('period', 0, 'increase'),
        cell('period', 0, 'decrease'),
        cell('asAt', 1, 'balance'),
      ],
    },
  };
};
