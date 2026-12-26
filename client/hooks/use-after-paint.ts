import { startTransition, useEffect, useState } from 'react';

/**
 * `false` for the first frame of a component, `true` once that frame is on screen. A drawer draws its frame first and
 * the heavy part after it, so a click is answered at once (owner, 2026-12-26; .agents/rules/performance.md). The second
 * render is a transition: it gives the browser the thread back between slices, so the drawer's entrance keeps moving.
 */
export function useAfterPaint(): boolean {
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    let timer: number | undefined;
    // A frame callback runs before the frame is drawn; a task queued from it runs after.
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => startTransition(() => setPainted(true)));
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, []);
  return painted;
}
