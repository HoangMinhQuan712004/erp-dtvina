/**
 * A document being typed in a short form ends in an empty line ("Chọn mặt hàng", mocks of 23/12): as soon as the last
 * one is given its item, another follows. The save of each form already drops a line nothing was typed in.
 */
import { useEffect, useRef } from 'react';

export function useTrailingBlank(
  /** New document, lines typed here (not taken from another document). */
  active: boolean,
  /** The item of the last line, '' while it has none; `undefined` while there are no lines. */
  lastItem: string | undefined,
  count: number,
  add: () => void,
): void {
  const latest = useRef(add);
  const last = useRef(lastItem);
  useEffect(() => {
    latest.current = add;
    last.current = lastItem;
  });
  // One line a time: not again until the number of lines has changed.
  const asked = useRef(-1);
  const seen = useRef(false);
  useEffect(() => {
    if (lastItem === undefined) return;
    // A saved draft opens as it is: a line added on sight would read as an edit.
    if (!seen.current) {
      seen.current = true;
      if (lastItem) asked.current = count;
    }
    if (!active || !lastItem || asked.current === count) return;
    // The table adds the same line itself when an item is picked into the last one (`enterFlow`): one turn later
    // the last line is then already blank, and nothing is added twice.
    const turn = setTimeout(() => {
      if (!last.current) return;
      asked.current = count;
      latest.current();
    }, 0);
    return () => clearTimeout(turn);
  }, [active, lastItem, count]);
}

/** What a tab counts: the lines with an item, never the empty one waiting to be typed in. */
export function typedLines(
  rows: readonly { readonly values: object }[] | undefined,
): number | undefined {
  return rows?.filter((row) => {
    const values = row.values as Record<string, unknown>;
    return Boolean(values.itemCode || values.itemId || values.itemName);
  }).length;
}
