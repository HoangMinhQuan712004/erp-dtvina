/**
 * The shape of a Bản thuyết minh Báo cáo tài chính (B09) of Circular 133 or 99 (docs/design/accounting-fields/bctc-bo-sung.md 2): the rows and
 * the tables of the form as the fixture has them. A row is a heading, a text part the accountant writes, or a line of a table whose
 * cells are figures from the ledger (auto) or typed (manual).
 */
export type NoteRowType =
  | 'section'
  | 'part'
  | 'text'
  | 'tableTitle'
  | 'tableLabel'
  | 'tableRow'
  | 'tableTotal'
  | 'tableGroup';

export interface NoteRow {
  /** The order of the row on the form: the key of its text or cells. */
  readonly order: number;
  readonly type: NoteRowType;
  readonly level: number;
  readonly number: string | null;
  readonly name: string | null;
  /** The table the row belongs to (`IV.1`), when it is a line of one. */
  readonly table: string | null;
  /** How many figures the row carries (0 for a heading or a text part). */
  readonly cols: number;
}

export interface NoteTable {
  readonly id: string;
  readonly title: string;
  readonly firstColumn: string | null;
  readonly columns: readonly string[];
  /** A heading over some of the columns ("Cuối năm"), by the indexes of those columns. */
  readonly columnGroups:
    | readonly {
        readonly label: string;
        readonly columns: readonly number[];
      }[]
    | null;
  readonly bordered: boolean;
  /** The columns that hold words, not figures ("Đối tượng nợ"). */
  readonly textColumns?: readonly number[];
}

export interface NoteForm {
  /** `b09dnn`, `b09dn` and the like: what the routes and the stored note call the form. */
  readonly key: NoteFormKey;
  /** `B09-DNN` and the like: the number the circular gives. */
  readonly form: string;
  readonly formLine: string;
  readonly issuedLine: string;
  readonly rows: readonly NoteRow[];
  readonly tables: readonly NoteTable[];
}

import type { AccountingFramework, StatementBasis } from '../framework.js';

/** The forms of the Thuyết minh, by the key stored on the note: three of Circular 133, two of Circular 99. */
export const NOTE_FORM_KEYS = [
  'b09dnn',
  'b09dnnklt',
  'b09dnsn',
  'b09dn',
  'b09dnklt',
  // B09a-DN, the selected notes of an interim report: one form, one note for each quarter of a year.
  'b09aq1',
  'b09aq2',
  'b09aq3',
  'b09aq4',
] as const;
export type NoteFormKey = (typeof NOTE_FORM_KEYS)[number];

/** The circular a form is of: what its print and export keys start with (`tt99.b09dn`, `tt99b09dn`). */
export function noteFrameworkOf(key: NoteFormKey): AccountingFramework {
  return key === 'b09dn' || key === 'b09dnklt' || interimNoteQuarter(key)
    ? 'tt99'
    : 'tt133';
}

/** The quarter of an interim note (B09a-DN), or null for the note of a year. */
export function interimNoteQuarter(key: unknown): number | null {
  const found = typeof key === 'string' ? /^b09aq([1-4])$/u.exec(key) : null;
  return found ? Number(found[1]) : null;
}

/** The form's name in print and export keys: the four quarters of B09a-DN share one (`tt99.b09a`). */
export function noteReportKey(key: NoteFormKey): string {
  return interimNoteQuarter(key) ? 'b09a' : key;
}

/**
 * The B09 a basis reports. Circular 99 (Điều 17): going concern B09-DN, not a going concern B09-DNKLT. Circular 133 (Điều 71): going
 * concern B09-DNN, not a going concern B09-DNNKLT, micro enterprise B09-DNSN.
 */
export function noteFormOfBasis(
  framework: AccountingFramework,
  basis: StatementBasis,
): {
  readonly key: NoteFormKey;
  readonly form: string;
} {
  if (framework === 'tt99')
    return basis === 'notGoingConcern'
      ? { key: 'b09dnklt', form: 'B09-DNKLT' }
      : { key: 'b09dn', form: 'B09-DN' };
  if (basis === 'micro') return { key: 'b09dnsn', form: 'B09-DNSN' };
  if (basis === 'notGoingConcern')
    return { key: 'b09dnnklt', form: 'B09-DNNKLT' };
  return { key: 'b09dnn', form: 'B09-DNN' };
}
