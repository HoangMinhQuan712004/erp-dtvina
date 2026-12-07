import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { CutText } from '#components/cut-text';

/**
 * The head row's one-line summary of the band (rule 38; docs/design/tall-body.md item 8). Rule 22 forbids cutting a date or an
 * amount, so the items are told apart by what they hold:
 *   - an item that is a number, a date or an amount (it has a digit and at most four letters, such as "800.000 VND" or
 *     "07/12/2026") never shrinks: `shrink-0`, tabular figures;
 *   - any other item (a party, an account, a word) shrinks first and is cut by CutText, whose tooltip holds the whole text;
 *   - when even that does not fit, whole items are dropped from the END; a figure is never cut half way.
 * A page needs no marker: it passes the plain strings. The items beyond the cut stay in the DOM, invisible and out of the flow, so
 * their width can still be measured when the room grows back.
 */
function isFigureItem(item: string): boolean {
  return /\d/u.test(item) && item.replace(/[\d.,/:\s%-]/gu, '').length <= 4;
}

/** The narrowest a shrinking item may be given before the items after it are dropped. */
const NAME_FLOOR = 112;
const GAP = 12;

export function SummaryLine({
  items,
  onClick,
}: {
  readonly items: readonly string[];
  readonly onClick: () => void;
}): ReactElement {
  const boxRef = useRef<HTMLButtonElement | null>(null);
  const [shown, setShown] = useState(items.length);
  // The pages pass a new array on every render: the text itself is the dependency.
  const key = items.join('\u0000');
  const list = useMemo(() => key.split('\u0000'), [key]);
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const fit = (): void => {
      const cells = Array.from(
        box.querySelectorAll<HTMLElement>('[data-summary-item]'),
      );
      const room = box.clientWidth;
      let used = 0;
      let count = 0;
      cells.forEach((cell, at) => {
        // A name is cut inside its span, so the span's own width is the shrunk one: its child still reports the whole text.
        const natural = (cell.firstElementChild ?? cell).scrollWidth;
        const need = isFigureItem(list[at] ?? '')
          ? natural
          : Math.min(natural, NAME_FLOOR);
        const next = used + (at > 0 ? GAP : 0) + need;
        if (count === at && (at === 0 || next <= room)) {
          used = next;
          count = at + 1;
        }
      });
      setShown(Math.max(1, count));
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [list]);
  return (
    <button
      ref={boxRef}
      type='button'
      data-slot='record-summary-line'
      onClick={onClick}
      className='hidden min-w-0 flex-1 cursor-pointer items-center gap-3 overflow-hidden text-start text-xs whitespace-nowrap text-muted-foreground @min-[48rem]/record:flex'
    >
      {list.map((item, at) => {
        const figure = isFigureItem(item);
        return (
          <span
            key={`${at}:${item}`}
            data-summary-item=''
            className={cn(
              figure ? 'shrink-0 tabular-nums' : 'min-w-0 shrink',
              at >= shown && 'invisible absolute',
            )}
          >
            {figure ? (
              item
            ) : (
              <CutText text={item} lines={1} className='block truncate'>
                {item}
              </CutText>
            )}
          </span>
        );
      })}
    </button>
  );
}
