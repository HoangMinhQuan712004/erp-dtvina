import { createContext } from 'react';

/**
 * The one foot of a saved draft in the short edition (ban-cuoi R1–R5). The record page holds it at the bottom of the
 * drawer; the `DocBar` of the type's form is drawn into it, so every kind of draft ends the same way: "Bỏ thay đổi"
 * once something changed, "Lưu nháp", and the one bold button that sends the document on.
 */
export interface DraftFoot {
  /** The record page's element: a bar in a dialog opened over the draft is not part of it. */
  readonly root: HTMLElement | null;
  readonly node: HTMLElement | null;
  readonly dirty: boolean;
  readonly send?: {
    readonly label: string;
    readonly onSelect: () => void;
    readonly disabled?: boolean;
  };
  /** A bar of the form stands in the foot, so the page draws none of its own. */
  readonly register: () => () => void;
}

export const DraftFootContext = createContext<DraftFoot | null>(null);
