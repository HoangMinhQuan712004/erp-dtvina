/** What the price cells read of the board and what they ask of it. */
import { createContext, useContext } from 'react';

import type { BoardRow, Drafts, Levels, MoreUnit, Side } from './model';

export interface RowActions {
  readonly onType: (row: BoardRow, side: Side, value: number | string) => void;
  readonly onAddUnit: (row: BoardRow, unit: MoreUnit) => void;
  readonly onClear: (row: BoardRow) => void;
}

export interface Board extends RowActions {
  /** The rows of the page, so a unit finds its item's stock unit. */
  readonly rows: readonly BoardRow[];
  readonly levels: Levels;
  readonly drafts: Drafts;
}

export const BoardContext = createContext<Board | null>(null);

export function useBoard(): Board {
  const board = useContext(BoardContext);
  if (!board) throw new Error('A price cell stands inside the price board.');
  return board;
}
