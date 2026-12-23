import { createContext } from 'react';

/** What a document's approval says about its lines; the short tables paint it (mocks dv-r5, dv-q6). */
export interface LineMarks {
  /** Line id → column key → what the cell said before; `text` is null where only the change itself can be told. */
  readonly changed: ReadonlyMap<
    string,
    ReadonlyMap<
      string,
      { readonly text: string | null; readonly derived: boolean }
    >
  >;
  /** The lines the approver asked to have fixed. */
  readonly returned: ReadonlySet<string>;
}

export const LineMarksContext = createContext<LineMarks | null>(null);
