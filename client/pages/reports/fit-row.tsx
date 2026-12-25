/** A toolbar that stays on one line: it asks its children to fold, a step at a time, until they fit. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';

const STEPS = 2;

export function FitRow({ signature, children }: { readonly signature: string; readonly children: (fold: number) => ReactNode }): ReactElement {
  const row = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const key = `${width}|${signature}`;
  const [state, setState] = useState({ key, fold: 0 });
  const fold = state.key === key ? state.fold : 0;

  useLayoutEffect(() => {
    const node = row.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  // Measured after each drawing, on the next frame: one step more while the row is wider than its place.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const node = row.current;
      if (node && fold < STEPS && node.scrollWidth > node.clientWidth + 1) setState({ key, fold: fold + 1 });
    });
    return () => cancelAnimationFrame(frame);
  });

  return (
    <div ref={row} className='flex w-full min-w-0 items-center gap-2 p-0.5'>
      {children(fold)}
    </div>
  );
}
