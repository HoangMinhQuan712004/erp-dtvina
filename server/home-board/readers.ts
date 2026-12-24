/**
 * The readers of the boards of the modules (`<module>/home/board`), so a page that puts several of them together (the home
 * page: `server/home-board/home-work.ts`) runs exactly the code of each module's own route, with the same permissions,
 * data scopes, hidden prices and closed features, instead of a second copy of their rules.
 *
 * Each route file registers its reader while its routes are defined and its handler answers with it. A reader is given the
 * request context of the person reading (its authorization is the one the route's middleware set) and the step to open; it
 * throws what the route throws when the person may not see the board. `options` says how many rows of the opened step it reads and whether to read none when nothing is late.
 */
import type { Context } from 'hono';

import type { BoardOptions } from './board.js';

export type BoardModule =
  'purchasing' | 'sales' | 'stock' | 'manufacturing' | 'assets';

export type BoardReader = (
  context: Context,
  step: string | undefined,
  options?: BoardOptions,
) => Promise<object>;

const readers = new Map<BoardModule, BoardReader>();

export function registerBoardReader(
  module: BoardModule,
  reader: BoardReader,
): void {
  readers.set(module, reader);
}

export const boardReader = (module: BoardModule): BoardReader | undefined =>
  readers.get(module);
