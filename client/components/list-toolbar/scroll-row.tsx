import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type Ref,
  type ReactElement,
} from 'react';
import { cn } from 'cn';
import { afterFonts } from '#lib/after-fonts';

import { useMeasureAfterLayout } from '#hooks/use-measure-after-layout';

/**
 * A row that scrolls sideways when its content is wider than the room, and says so: a soft fade at the edge that has
 * more behind it (docs/design/accounting-ui.md, "Làm lại 3"; owner's list at 390 had a tab cut at the edge with no hint
 * that it scrolls). The scrollbar is hidden; a finger or the wheel moves it. `className` styles the scrolling line.
 */
export function ScrollRow({
  className,
  children,
  ref: outerRef,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  readonly ref?: Ref<HTMLDivElement>;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft > 2;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdge((was) =>
      was.start === start && was.end === end ? was : { start, end },
    );
  }, []);
  // The content can change without the box changing (a chip added), so it is measured after every render.
  useMeasureAfterLayout(ref, measure);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(measure);
    observer?.observe(el);
    // The content widens without the box changing (a web font arrives, a label changes): the tabs are watched too, or an end that
    // hides a tab would show no fade (rule 35).
    for (const child of Array.from(el.children)) observer?.observe(child);
    afterFonts(measure);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);
  return (
    <div className='relative min-w-0' data-slot='scroll-row'>
      <div
        ref={(node) => {
          ref.current = node;
          if (typeof outerRef === 'function') outerRef(node);
          else if (outerRef) outerRef.current = node;
        }}
        onScroll={measure}
        className={cn(
          'flex min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          className,
        )}
        {...rest}
      >
        {children}
      </div>
      {edge.start ? (
        <span
          aria-hidden
          data-edge='start'
          className='pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-background to-transparent'
        />
      ) : null}
      {edge.end ? (
        <span
          aria-hidden
          data-edge='end'
          className='pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent'
        />
      ) : null}
    </div>
  );
}
