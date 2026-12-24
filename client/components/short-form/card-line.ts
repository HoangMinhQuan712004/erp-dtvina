/**
 * What a closed line card of a phone says (mau dien thoai): one useful line under the name in place of the description
 * box ("tồn 180, còn 80", "Lô …", "Lý do: …"), and, on a form with no price, a quiet figure left of the quantity box.
 * `DocLines` provides it to the name cell; the description is typed once the card is opened.
 */
import { createContext, type ReactNode } from 'react';

export interface CardSub {
  readonly text: ReactNode;
  readonly tone?: 'warn' | 'danger';
}

export const ShortCardContext = createContext<{
  readonly open: boolean;
  readonly sub?: CardSub | null;
  /** In the line's sheet: the row the item cell draws the line's description in. */
  readonly descriptionSlot?: HTMLElement | null;
} | null>(null);
