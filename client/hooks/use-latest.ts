import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * A reader of the value the last render had, for an async step that finishes after the screen changed (a fetch whose answer
 * is written on top of what the person typed meanwhile). The reader is stable; call it in the step, never while rendering.
 *
 * Kept in a layout effect: a child's ordinary effect runs before its parent's, so a table that adds the next blank line as
 * soon as an item is picked would otherwise add it to the draft before the pick and write the pick away.
 */
export function useLatest<T>(value: T): () => T {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return useCallback(() => ref.current, []);
}
