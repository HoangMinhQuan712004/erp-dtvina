import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ElementType,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';

/**
 * Text on up to two lines (record layout, wave 1a: a name or a description wraps, it is not cut while there is room),
 * then cut with `…` and whole in a tooltip: on hover with a mouse, on a press held for half a second with a finger (a
 * `title` never shows under a finger). `lines={1}` keeps the old single line for a cell that must stay one row. The
 * tooltip opens only while the text is really cut, so a cell that fits shows nothing. Used by the ledgers.
 *
 * `children` is what is drawn (it may carry small marks); `text` is the whole text the tooltip and the accessible name say.
 */

/** How long a finger holds before the whole text shows, and how long it then stays. */
export const LONG_PRESS_MS = 450;
const STAYS_MS = 3000;
/** A finger that moves farther than this is scrolling, not holding. */
const MOVE_SLOP = 8;

export function CutText({
  text,
  children,
  className,
  as: Tag = 'span',
  lines = 2,
}: {
  readonly text: string;
  readonly children?: ReactNode;
  readonly className?: string;
  readonly as?: ElementType;
  /** How many lines the text may take before it is cut; default 2. */
  readonly lines?: 1 | 2;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stay = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const isCut = useCallback((): boolean => {
    const element = ref.current;
    return (
      element !== null &&
      (element.scrollWidth > element.clientWidth + 1 ||
        element.scrollHeight > element.clientHeight + 1)
    );
  }, []);
  const release = useCallback(() => {
    clearTimeout(hold.current);
    start.current = null;
  }, []);
  useEffect(
    () => () => {
      clearTimeout(hold.current);
      clearTimeout(stay.current);
    },
    [],
  );
  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => {
        // A mouse asks to open it on hover; a cell that is not cut has nothing more to say.
        if (next && !isCut()) return;
        setOpen(next);
      }}
    >
      <TooltipTrigger
        render={
          <Tag
            ref={ref}
            data-slot='cut-text'
            data-cut-text={text}
            className={cn(
              'min-w-0 [-webkit-touch-callout:none]',
              lines === 1
                ? 'block truncate'
                : 'line-clamp-2 break-words whitespace-normal',
              className,
            )}
            onPointerDown={(event: ReactPointerEvent) => {
              if (event.pointerType === 'mouse') return;
              start.current = { x: event.clientX, y: event.clientY };
              clearTimeout(hold.current);
              hold.current = setTimeout(() => {
                if (!isCut()) return;
                setOpen(true);
                clearTimeout(stay.current);
                stay.current = setTimeout(() => setOpen(false), STAYS_MS);
              }, LONG_PRESS_MS);
            }}
            onPointerMove={(event: ReactPointerEvent) => {
              const from = start.current;
              if (
                from &&
                Math.hypot(event.clientX - from.x, event.clientY - from.y) >
                  MOVE_SLOP
              )
                release();
            }}
            onPointerUp={release}
            onPointerCancel={release}
            onContextMenu={(event: ReactMouseEvent) => {
              // The long press of a finger would open the phone's own menu over the tooltip.
              if (start.current !== null || open) event.preventDefault();
            }}
          />
        }
      >
        {children ?? text}
      </TooltipTrigger>
      <TooltipContent side='top' className='max-w-80 break-words'>
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
