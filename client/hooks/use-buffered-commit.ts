import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import { flushSync } from 'react-dom';

/** How long typing may pause before the form is told. Short enough that a total never looks stale, long enough to skip keys. */
export const BUFFERED_COMMIT_MS = 120;

export interface BufferedCommit<Value> {
  /** Holds `value` and tells the form once typing pauses; a later call replaces the held value. */
  readonly schedule: (value: Value) => void;
  /** Tells the form now, when a value is held: on leaving the box, so the next box starts from an up-to-date form. */
  readonly flush: () => void;
  /** As `flush`, and the form has drawn it before this returns: for a key (Ctrl S) read by a listener outside the box. */
  readonly flushNow: () => void;
}

/**
 * Lets a box that keeps its own text tell a heavy form about each change once typing pauses, not on every key.
 *
 * A form of twenty lines redraws every line on each change (120 ms a key on a built app, 320 ms on the dev server), which makes
 * typing in an amount stutter. The box shows what is typed at once from its own state; the form hears the last value 120 ms after
 * the last key, on leaving the box, and before Ctrl S. It always calls the newest `onChange`, never the one of the key's render,
 * so a change made elsewhere in between (a rate filled in, a name arriving) is not written over. A value still held when the box
 * goes away is dropped: that is a line removed or a form closed.
 */
export function useBufferedCommit<Value>(
  onChange: (value: Value) => void,
): BufferedCommit<Value> {
  const latestRef = useRef(onChange);
  /** The value told in a transition the form has not drawn yet. */
  const drawingRef = useRef<{ value: Value } | null>(null);
  // After each draw, so the timer calls the handler of the newest render and a render never writes a ref.
  useLayoutEffect(() => {
    latestRef.current = onChange;
    drawingRef.current = null;
  });
  const heldRef = useRef<{ value: Value } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timerRef.current);
    const pending = heldRef.current;
    heldRef.current = null;
    // Told again at once when the form has not finished drawing it, so whoever reads the form next (Save) has it.
    const told = pending ?? drawingRef.current;
    drawingRef.current = null;
    if (told) latestRef.current(told.value);
  }, []);
  // The pause after typing: the form draws in a transition, a slice at a time, so no key waits for it.
  const later = useCallback(() => {
    const pending = heldRef.current;
    heldRef.current = null;
    if (!pending) return;
    drawingRef.current = pending;
    startTransition(() => latestRef.current(pending.value));
  }, []);
  const flushNow = useCallback(() => {
    // The one place a synchronous draw is wanted: Ctrl S is read by a listener outside the box, which must see the new form.
    // eslint-disable-next-line @eslint-react/dom-no-flush-sync
    flushSync(flush);
  }, [flush]);
  const schedule = useCallback(
    (value: Value) => {
      heldRef.current = { value };
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(later, BUFFERED_COMMIT_MS);
    },
    [later],
  );
  useEffect(
    () => () => {
      clearTimeout(timerRef.current);
      heldRef.current = null;
      drawingRef.current = null;
    },
    [],
  );
  return { schedule, flush, flushNow };
}
