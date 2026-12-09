/**
 * The shape of a Bản thuyết minh Báo cáo tài chính (B09) of Circular 133 (docs/design/accounting-fields/bctc-bo-sung.md 2): the rows and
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
  readonly columnGroups:
    | readonly {
        readonly label: string;
        readonly columns: readonly string[];
      }[]
    | null;
  readonly bordered: boolean;
}

export interface NoteForm {
  /** `b09dnn`, `b09dnnklt`, `b09dnsn`: what the routes and the stored note call the form. */
  readonly key: 'b09dnn' | 'b09dnnklt' | 'b09dnsn';
  /** `B09-DNN` and the like: the number the circular gives. */
  readonly form: string;
  readonly formLine: string;
  readonly issuedLine: string;
  readonly rows: readonly NoteRow[];
  readonly tables: readonly NoteTable[];
}

import type { StatementBasis } from '../framework.js';

/** The forms of the Thuyết minh, by the key stored on the note. */
export const NOTE_FORM_KEYS = ['b09dnn', 'b09dnnklt', 'b09dnsn'] as const;
export type NoteFormKey = (typeof NOTE_FORM_KEYS)[number];

/** The B09 a basis reports (TT133 Điều 71): going concern B09-DNN, not a going concern B09-DNNKLT, micro enterprise B09-DNSN. */
export function noteFormOfBasis(basis: StatementBasis): {
  readonly key: NoteFormKey;
  readonly form: string;
} {
  if (basis === 'micro') return { key: 'b09dnsn', form: 'B09-DNSN' };
  if (basis === 'notGoingConcern')
    return { key: 'b09dnnklt', form: 'B09-DNNKLT' };
  return { key: 'b09dnn', form: 'B09-DNN' };
}
