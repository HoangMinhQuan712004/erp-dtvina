import { createContext, useContext } from 'react';

import type {
  AllowOnSubmitField,
  AllowOnSubmitSpec,
} from './allow-on-submit-fields.js';

/**
 * Frappe's `allow_on_submit` (form.js `is_submittable` forms): on a submitted document the fields the doctype marks are
 * ordinary inputs, nothing else is, and the toolbar's primary button turns into "Update" once one changed. This holds the
 * typed values of one approved voucher, and `AllowHead`, `AllowCell` and `AllowUpdateBar` draw them where the view shows the
 * field. The server (`server/accounting/after-approval.ts`) decides what a change does to the ledgers.
 */
export interface AllowOnSubmit {
  /** The voucher type: the project and dimension pickers list through it. */
  readonly type: string;
  /** The person's role may change the document; `false`: the fields are read as text. */
  readonly canUpdate: boolean;
  readonly spec: AllowOnSubmitSpec;
  readonly label: (key: string) => string;
  /** The typed value of a head field, or the stored one. */
  readonly head: (field: AllowOnSubmitField) => string | boolean;
  readonly setHead: (key: string, value: string | boolean) => void;
  /** The typed value of one line cell, or the stored one. */
  readonly cell: (
    table: string,
    row: { readonly id: string; readonly values: Readonly<Record<string, string>> },
    column: string,
  ) => string;
  readonly setCell: (
    table: string,
    rowId: string,
    column: string,
    value: string,
  ) => void;
  /** Drops what was typed in one line's cells. */
  readonly discardRow: (table: string, rowId: string) => void;
  /** How many cells differ from what is stored. */
  readonly dirty: number;
  readonly saving: boolean;
  readonly problem: string;
  readonly save: () => Promise<void>;
  readonly discard: () => void;
}

export const AllowOnSubmitContext = createContext<AllowOnSubmit | null>(null);

/** What the voucher in view allows editing; `null` outside an approved voucher of a type that allows any. */
export function useAllowOnSubmit(): AllowOnSubmit | null {
  return useContext(AllowOnSubmitContext);
}

