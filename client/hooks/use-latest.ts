import { useCallback, useEffect, useRef } from 'react';

/**
 * A reader of the value the last render had, for an async step that finishes after the screen changed (a fetch whose answer
 * is written on top of what the person typed meanwhile). The reader is stable; call it in the step, never while rendering.
 */
export function useLatest<T>(value: T): () => T {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return useCallback(() => ref.current, []);
}
