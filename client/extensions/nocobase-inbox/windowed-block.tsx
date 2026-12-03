import {
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';

/** From this many rows the list draws only the blocks near the screen (docs/design/inbox-redo.md, section 5). */
export const WINDOW_FROM = 200;

/** Rows in one block; a day with more is split so one block never holds the whole inbox. */
export const BLOCK_ROWS = 40;

/** How far beyond the screen a block keeps its rows drawn, in pixels. */
const MARGIN = 900;

/**
 * One block of a long list. While it is near the visible part of `root` its children are drawn; far above or below it
 * is an empty box of the height it last had, so the scrollbar stays true and the page draws about two screens of rows
 * whatever the list's length. Row heights vary (a title takes one or two lines), so the height is measured, not
 * assumed: `estimate` only stands in until the block has been drawn once. `force` keeps a block drawn, such as the one
 * holding the open or keyboard-selected row. `eager` draws it from the start (the first screens, so there is no blank
 * flash).
 */
export function WindowedBlock({
  root,
  estimate,
  force = false,
  eager = false,
  children,
}: {
  readonly root: RefObject<HTMLElement | null>;
  readonly estimate: number;
  readonly force?: boolean;
  readonly eager?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const boxRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(estimate);
  const [near, setNear] = useState(eager);
  const drawn = near || force;
  useEffect(() => {
    const node = boxRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries.at(-1);
        if (last) setNear(last.isIntersecting);
      },
      { root: root.current, rootMargin: `${MARGIN}px 0px` },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [root]);
  useEffect(() => {
    const node = boxRef.current;
    if (!drawn || !node || typeof ResizeObserver === 'undefined') return;
    const measure = (): void => {
      if (node.offsetHeight > 0) setHeight(node.offsetHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [drawn]);
  return (
    <div
      ref={boxRef}
      data-windowed={drawn ? 'drawn' : 'empty'}
      style={drawn ? undefined : { height }}
    >
      {drawn ? children : null}
    </div>
  );
}
