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
 *   - when even that does not fit, whole items are dropped, a date first, then names after the first two, then from the END; a figure is
 *     never cut half way and the party and the amount stay longest.
 * A page needs no marker: it passes the plain strings. The items beyond the cut stay in the DOM, invisible and out of the flow, so
 * their width can still be measured when the room grows back.
 */
function isFigureItem(item: string): boolean {
  return /\d/u.test(item) && item.replace(/[\d.,/:\s%-]/gu, '').length <= 4;
}

/** The narrowest a shrinking item may be given before the items after it are dropped. */
const NAME_FLOOR = 112;
const GAP = 12;
const DATE_ITEM = /^(?:\p{L}+ )?\d{1,2}\/\d{1,2}\/\d{2,4}/u;

export function SummaryLine({
  items,
  onClick,
}: {
  readonly items: readonly string[];
  readonly onClick: () => void;
}): ReactElement {
  const boxRef = useRef<HTMLButtonElement | null>(null);
  const [shown, setShown] = useState<readonly boolean[]>(() =>
    items.map(() => true),
  );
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
      const need = cells.map((cell, at) => {
        // A name is cut inside its span, so the span's own width is the shrunk one: its child still reports the whole text.
        const natural = (cell.firstElementChild ?? cell).scrollWidth;
        return isFigureItem(list[at] ?? '')
          ? natural
          : Math.min(natural, NAME_FLOOR);
      });
      // What is dropped first when the room is short: a date, then a name after the first two items, then whatever stands last. The
      // party and the amount are the last to go (coordinator 2026-12-08).
      const order = [
        ...list.flatMap((item, at) => (DATE_ITEM.test(item) ? [at] : [])),
        ...list.flatMap((item, at) =>
          at >= 2 && !isFigureItem(item) ? [at] : [],
        ),
        ...list.map((_, at) => list.length - 1 - at),
      ];
      const keep = new Set(list.map((_, at) => at));
      const width = (): number => {
        let used = 0;
        let n = 0;
        for (const at of keep) {
          used += (n > 0 ? GAP : 0) + (need[at] ?? 0);
          n += 1;
        }
        return used;
      };
      for (const at of order) {
        if (keep.size <= 1 || width() <= room) break;
        keep.delete(at);
      }
      setShown((was) => {
        const next = list.map((_, at) => keep.has(at));
        return was.length === next.length && was.every((v, i) => v === next[i])
          ? was
          : next;
      });
    };
    // The observer reports once when it starts, after the layout, so nothing is read here.
    if (typeof ResizeObserver === 'undefined') return fit();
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
              shown[at] === false && 'invisible absolute',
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
