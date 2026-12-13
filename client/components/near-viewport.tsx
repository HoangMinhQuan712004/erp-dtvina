import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

/** The nearest ancestor that scrolls, so the margin below reaches beyond its edge (null: the page). */
function scrollParent(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return node;
  }
  return null;
}

/**
 * A long list built in chunks (performance.md, 17): a chunk builds its rows once it is within a screen of the scroll
 * window and keeps them; until then it is one empty `<li>` as tall as the rows will be, so the scroll length holds.
 * `eager` builds at once (the rows on screen when the list opens). Without IntersectionObserver (tests) every chunk
 * builds at once. Use it inside a `<ul>`.
 */
export function NearViewport({
  rows,
  rowHeight,
  eager = false,
  children,
}: {
  readonly rows: number;
  /** Pixels of one row, for the placeholder. */
  readonly rowHeight: number;
  readonly eager?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const [near, setNear] = useState(
    eager || typeof IntersectionObserver === 'undefined',
  );
  const spacerRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const element = spacerRef.current;
    if (near || !element) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setNear(true);
        watcher.disconnect();
      },
      { root: scrollParent(element), rootMargin: '600px 0px' },
    );
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [near]);
  return near ? (
    <>{children}</>
  ) : (
    <li
      ref={spacerRef}
      aria-hidden
      data-spacer=''
      className='break-inside-avoid'
      style={{ height: rows * rowHeight }}
    />
  );
}
