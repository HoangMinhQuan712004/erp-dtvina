import { useCallback, useEffect, useRef, useState } from 'react';

/** How long after the last key the pictures stay still. */
export const TYPING_HOLD_MS = 4000;

/**
 * True for four seconds after the last key press inside the form, and again after each one. Focus alone is not typing:
 * the name box takes focus when the page opens, and the pictures must still turn then (owner round 3, loi-dot-1 item 8).
 */
export function useTypingHold(): { typing: boolean; onKey: () => void } {
  const [typing, setTyping] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
    },
    [],
  );
  const onKey = useCallback(() => {
    setTyping(true);
    if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = undefined;
      setTyping(false);
    }, TYPING_HOLD_MS);
  }, []);
  return { typing, onKey };
}
