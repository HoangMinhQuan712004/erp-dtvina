import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, type ReactElement } from 'react';
import { cn } from 'cn';

import { useEdgeFade } from '#extensions/nocobase-inbox/use-edge-fade';

/**
 * The aging ranges of the ageing reports as tabs (docs/design/accounting-ui.md, "Làm lại 3"): "Tất cả" then "Chưa đến hạn" and
 * each range of days, each with its amount and how many rows it holds. A tab is the report's own filter (the server cuts the
 * rows to the range), so the figures are those of the whole report and do not move when one is chosen. One row, scrolling
 * sideways inside itself when the room is short (the edge that still hides tabs fades over 48px and the chosen tab is scrolled
 * into view: record-layout rule 35; the fade is a mask on the inner scroller, so the frame's own line does not fade); a tab is at
 * least 44px high under touch.
 */

export interface AgeTab {
  readonly key: string;
  /** "Chưa đến hạn", "31–60 ngày". */
  readonly label: string;
  readonly amount: number;
  /** The amount written. */
  readonly text: string;
  /** How many rows hold something in this range. */
  readonly rows: number;
}

export function AgeTabs({
  title,
  allLabel,
  allText,
  allRows,
  tabs,
  pressed,
  onPress,
}: {
  readonly title: string;
  readonly allLabel: string;
  readonly allText: string;
  readonly allRows: number;
  readonly tabs: readonly AgeTab[];
  /** The key of the chosen range, or null for all. */
  readonly pressed: string | null;
  readonly onPress: (key: string | null) => void;
}): ReactElement {
  const { i18n } = useTranslation();
  const count = new Intl.NumberFormat(i18n.language);
  const [attach, fade] = useEdgeFade<HTMLDivElement>();
  const strip = useRef<HTMLDivElement | null>(null);
  const chosen = pressed ?? '';
  useEffect(() => {
    // The chosen tab ends up inside the strip and clear of the 48px fade.
    const scroller = strip.current;
    const tab = scroller?.querySelector<HTMLElement>('[aria-selected=true]');
    if (!scroller || !tab) return;
    const left = tab.offsetLeft - 48;
    const right = tab.offsetLeft + tab.offsetWidth + 48 - scroller.clientWidth;
    if (left < scroller.scrollLeft) scroller.scrollLeft = Math.max(0, left);
    else if (right > scroller.scrollLeft) scroller.scrollLeft = right;
  }, [chosen]);
  const all: AgeTab = {
    key: '',
    label: allLabel,
    amount: 0,
    text: allText,
    rows: allRows,
  };
  return (
    <div className='min-w-0 rounded-lg border bg-card'>
      <div
        ref={(node) => {
          strip.current = node;
          attach(node);
        }}
        role='tablist'
        aria-label={title}
        data-slot='age-tabs'
        className='flex min-w-0 gap-1 overflow-x-auto p-1'
        {...fade}
      >
        {[all, ...tabs].map((tab) => {
          const on = (pressed ?? '') === tab.key;
          return (
            <button
              key={tab.key || 'all'}
              type='button'
              role='tab'
              aria-selected={on}
              data-slice={tab.key || 'all'}
              className={cn(
                'flex min-h-11 shrink-0 flex-col items-start justify-center gap-0 rounded-md px-3 py-1 text-left outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-10 pointer-coarse:min-h-11',
                on ? 'bg-accent ring-1 ring-ring' : 'text-muted-foreground',
                !on && tab.key !== '' && tab.rows === 0 && 'opacity-60',
              )}
              onClick={() => onPress(tab.key === '' || on ? null : tab.key)}
            >
              <span className='whitespace-nowrap text-xs'>
                {tab.label}
                <span className='ml-1.5 tabular-nums'>
                  {count.format(tab.rows)}
                </span>
              </span>
              <span
                className={cn(
                  'whitespace-nowrap text-sm font-medium tabular-nums',
                  on && 'text-foreground',
                )}
              >
                {tab.text}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
