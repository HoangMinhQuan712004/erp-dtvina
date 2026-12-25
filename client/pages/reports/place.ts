/**
 * Where a report was left: its scroll and its folded groups, kept for the history entry, so closing what was opened from a
 * row (or the browser's Back) puts the person where they were (#237). In memory only: a reload starts at the top.
 */
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type UIEvent,
} from 'react';
import { useLocation } from 'react-router';

interface Place {
  top: number;
  left: number;
  collapsed: ReadonlySet<string>;
}

const places = new Map<string, Place>();
const NONE: ReadonlySet<string> = new Set();
const SCROLLER = '[data-slot=table-container]';
/** How many frames a table may take to draw its rows again. */
const FRAMES = 90;

export function usePlace(ready: boolean): {
  readonly root: React.RefObject<HTMLDivElement | null>;
  readonly collapsed: ReadonlySet<string>;
  readonly setCollapsed: Dispatch<SetStateAction<ReadonlySet<string>>>;
  readonly onScrollCapture: (event: UIEvent) => void;
} {
  const { key } = useLocation();
  const root = useRef<HTMLDivElement>(null);
  // Read once, on the way in: what this entry was left at.
  // eslint-disable-next-line react/hook-use-state
  const [left] = useState(() => places.get(key));
  const [collapsed, setCollapsed] = useState(left?.collapsed ?? NONE);
  const restored = useRef(!left);

  const at = (): Place =>
    places.get(key) ?? { top: 0, left: 0, collapsed: NONE };
  useEffect(() => {
    // A change of filters is a new entry: it takes the folds with it, not the scroll of the one before.
    places.set(key, { ...(places.get(key) ?? { top: 0, left: 0 }), collapsed });
  }, [key, collapsed]);

  useEffect(() => {
    if (!ready || restored.current || !left) return;
    let frame = 0;
    let tries = 0;
    const put = () => {
      const scroller = root.current?.querySelector<HTMLElement>(SCROLLER);
      if (
        scroller &&
        scroller.scrollHeight - scroller.clientHeight >= left.top
      ) {
        scroller.scrollTo(left.left, left.top);
        restored.current = true;
      } else if (++tries < FRAMES) frame = window.requestAnimationFrame(put);
    };
    frame = window.requestAnimationFrame(put);
    return () => window.cancelAnimationFrame(frame);
  }, [ready, left]);

  const onScrollCapture = (event: UIEvent) => {
    const element = event.target as HTMLElement;
    if (element.matches(SCROLLER))
      places.set(key, {
        ...at(),
        top: element.scrollTop,
        left: element.scrollLeft,
      });
  };
  return { root, collapsed, setCollapsed, onScrollCapture };
}
