/**
 * A long table keeps only the rows near the window (.agents/rules/performance.md). The rows above and below are two empty
 * rows as tall as they would be: the height each drawn row had, the average for one never drawn. One screen more is drawn
 * on each side, and the window moves only when less than half a screen is left, so a scroll draws rows now and then
 * rather than on every frame. Printing, whoever reads the rows from the page (`FILL_ROWS_EVENT`) and the browser's find
 * (Ctrl+F, Cmd+F, F3) get every row.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';

import { cssZoom } from '#lib/css-zoom';

/** Dispatched on anything inside a table to have all of its rows drawn at once, such as to copy a block of cells. */
export const FILL_ROWS_EVENT = 'data-table-fill';

/** From this many rows on a table keeps only those near the window. */
export const WINDOW_AFTER_ROWS = 60;
/** A row never drawn, before any row of the table was. */
const ROW_HEIGHT = 37;

export interface RowWindow {
  readonly from: number;
  readonly to: number;
  /** The room of the rows before and after, in px. */
  readonly above: number;
  readonly below: number;
}

/** The height of a row that was never drawn: the average of those that were. */
export function averageHeight(heights: ReadonlyMap<string, number>): number {
  if (heights.size === 0) return ROW_HEIGHT;
  let sum = 0;
  for (const value of heights.values()) sum += value;
  return sum / heights.size;
}

/** The rows that cover `[top, bottom]`, in px from the first row. */
export function rowsBetween(
  keys: readonly string[],
  heights: ReadonlyMap<string, number>,
  top: number,
  bottom: number,
): RowWindow {
  const guess = averageHeight(heights);
  let from = 0;
  let above = 0;
  while (from < keys.length) {
    const next = above + (heights.get(keys[from]) ?? guess);
    if (next > top) break;
    above = next;
    from += 1;
  }
  let to = from;
  let end = above;
  while (to < keys.length && end < bottom) {
    end += heights.get(keys[to]) ?? guess;
    to += 1;
  }
  let below = 0;
  for (let at = to; at < keys.length; at += 1)
    below += heights.get(keys[at]) ?? guess;
  return { from, to, above, below };
}

/**
 * `keys` names every row in the order drawn, the same array while the rows are the same, or `undefined` for a table drawn
 * whole.
 */
export function useRowWindow(
  keys: readonly string[] | undefined,
  body: RefObject<HTMLTableSectionElement | null>,
  wrapper: RefObject<HTMLDivElement | null>,
  heights: Map<string, number>,
): RowWindow | undefined {
  // Everything is drawn for the printer and for whoever asked (until the rows change).
  const [printing, setPrinting] = useState(false);
  const [filled, setFilled] = useState<string>();
  const signature =
    keys === undefined
      ? ''
      : `${keys.length}\u0000${keys[0]}\u0000${keys[keys.length - 1]}`;
  const [range, setRange] = useState<readonly [number, number]>([0, 0]);
  const on = keys !== undefined && !printing && filled !== signature;

  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  useEffect(() => {
    const node = wrapper.current;
    if (!node || keys === undefined) return;
    const fill = () => flushSync(() => setFilled(signature));
    node.addEventListener(FILL_ROWS_EVENT, fill);
    return () => node.removeEventListener(FILL_ROWS_EVENT, fill);
  }, [wrapper, keys, signature]);

  // The browser's find sees only what is in the page: every row is drawn while the key is still down. A kept screen that
  // is hidden has no effects (`<Activity>`), so its tables stay as they are.
  useEffect(() => {
    if (keys === undefined) return;
    const find = (event: KeyboardEvent) => {
      const asked =
        event.key === 'F3' ||
        ((event.ctrlKey || event.metaKey) &&
          !event.altKey &&
          event.key.toLowerCase() === 'f');
      if (!asked || !(wrapper.current?.checkVisibility?.() ?? true)) return;
      flushSync(() => setFilled(signature));
    };
    window.addEventListener('keydown', find, true);
    return () => window.removeEventListener('keydown', find, true);
  }, [wrapper, keys, signature]);

  // How many reads in a row moved the window before the browser painted.
  const moves = useRef(0);
  const read = useCallback(
    (settling?: boolean) => {
      const node = body.current;
      if (!node || keys === undefined) return;
      // The heights of the rows now drawn, then the rows the window needs.
      const drawn = node.querySelectorAll<HTMLTableRowElement>(
        ':scope > tr[data-window-row]',
      );
      for (const row of drawn) {
        const height = row.offsetHeight;
        if (height > 0) heights.set(row.dataset.windowRow!, height);
      }
      const zoom = cssZoom(node);
      const screen = window.innerHeight / zoom;
      // The room before the first row drawn starts where the first row of all would.
      const start =
        node.querySelector(':scope > tr[data-window-space="above"]') ?? node;
      const top = -start.getBoundingClientRect().top / zoom;
      const near = rowsBetween(
        keys,
        heights,
        top - screen / 2,
        top + screen * 1.5,
      );
      setRange((old) => {
        // Still covered by what is drawn: nothing to do.
        if (old[0] <= near.from && old[1] >= near.to) {
          moves.current = 0;
          return old;
        }
        const next = rowsBetween(keys, heights, top - screen, top + screen * 2);
        // Rooms that do not add up could move the window to and fro for ever: from the fifth move on it only grows.
        if (settling && (moves.current += 1) > 4)
          return [Math.min(old[0], next.from), Math.max(old[1], next.to)];
        return [next.from, next.to];
      });
    },
    [body, keys, heights],
  );

  // Before the browser paints: a table shown again deep in its page draws the rows there, not the first ones.
  useLayoutEffect(() => {
    if (on) read(true);
  }, [on, read, range]);
  useEffect(() => {
    if (!on) return;
    let frame = 0;
    const later = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        moves.current = 0;
        read();
      });
    };
    document.addEventListener('scroll', later, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', later, { capture: true });
      window.removeEventListener('resize', later);
    };
  }, [on, read]);

  if (!on || keys === undefined) return undefined;
  const guess = averageHeight(heights);
  // Before anything was read: the first screens.
  const first =
    typeof window === 'undefined'
      ? 60
      : Math.ceil((window.innerHeight * 2) / guess);
  const from = Math.min(range[0], Math.max(0, keys.length - 1));
  const to = Math.min(keys.length, range[1] > from ? range[1] : from + first);
  let above = 0;
  for (let at = 0; at < from; at += 1) above += heights.get(keys[at]) ?? guess;
  let below = 0;
  for (let at = to; at < keys.length; at += 1)
    below += heights.get(keys[at]) ?? guess;
  return { from, to, above, below };
}
