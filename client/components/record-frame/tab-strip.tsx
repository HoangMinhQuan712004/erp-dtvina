import { cssZoom } from '#lib/css-zoom';
import { afterFonts } from '#lib/after-fonts';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { TabsList, TabsTrigger } from '#components/ui/tabs';

export interface RecordStripTab {
  readonly value: string;
  readonly label: ReactNode;
  /** The tab's number ("Dòng hàng 2"). 0 mutes the tab; undefined draws no number (rule 5). */
  readonly count?: number;
}

/**
 * The tab strip of every record screen (record-layout.md rules 5, 25, 33, 35). A tab says its count and a count of 0 is
 * muted but reachable. A strip that does not fit scrolls sideways and never cuts a label: the edge that still hides tabs
 * fades over 48px from transparent to the background (the left edge only once scrolled), the selected tab is scrolled
 * into view when the screen opens, and the line under the strip does not fade (the fade sits on the scroller, the line
 * on the wrapper). Used inside shadcn `Tabs`. The shared `ScrollTabs` keeps its chevrons for the modules that use it.
 */
export function RecordTabStrip({
  tabs,
  value,
  label,
}: {
  readonly tabs: readonly RecordStripTab[];
  readonly value: string;
  /** The accessible name of the tab list. */
  readonly label: string;
}): ReactElement {
  const { t } = useTranslation();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const node = scrollerRef.current;
    if (!node) return;
    const left = node.scrollLeft > 1;
    const right = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
    setFade((old) =>
      old.left === left && old.right === right ? old : { left, right },
    );
  }, []);
  // The selected tab ends up wholly inside the strip and clear of the 48px fades (rule 35). `scrollIntoView` with
  // `nearest` stopped at the edge itself, under the fade, and could nudge the page as well, so the strip's own scroll is
  // set here.
  const show = useCallback(() => {
    const scroller = scrollerRef.current;
    const active = scroller?.querySelector<HTMLElement>('[data-active]');
    if (!scroller || !active) return;
    const FADE = 48;
    const box = scroller.getBoundingClientRect();
    const tab = active.getBoundingClientRect();
    const zoom = cssZoom(scroller);
    const start = (tab.left - box.left) / zoom + scroller.scrollLeft;
    const end = start + tab.width / zoom;
    const width = box.width / zoom;
    if (start <= FADE) scroller.scrollLeft = 0;
    else if (start - scroller.scrollLeft < FADE)
      scroller.scrollLeft = start - FADE;
    else if (end - scroller.scrollLeft > width - FADE)
      scroller.scrollLeft = end - width + FADE;
  }, []);
  useEffect(() => {
    const node = scrollerRef.current;
    if (!node) return;
    if (typeof ResizeObserver === 'undefined') {
      show();
      measure();
      return;
    }
    // The observer also reports once when it starts, after the layout: the strip is read there and never in an effect,
    // where each reading laid the whole record out (owner, 2026-12-26; .agents/rules/performance.md). Started again for
    // another tab or a tab that shows late (permission answer), which moves the selected one.
    // A strip that changes size (a turned phone, a drawer still opening, a count that widens a tab) shows it again.
    const settle = () => {
      show();
      measure();
    };
    const observer = new ResizeObserver(settle);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    afterFonts(settle);
    return () => observer.disconnect();
  }, [measure, show, value, tabs.length]);
  // The fade is a mask on the scroller itself, so it follows the background whatever it is (no painted gradient).
  const mask = `linear-gradient(to right, ${
    fade.left ? 'transparent, #000 48px' : '#000, #000'
  }, ${fade.right ? '#000 calc(100% - 48px), transparent' : '#000, #000'})`;
  return (
    <div
      data-slot='record-tab-strip'
      data-fade-left={fade.left || undefined}
      data-fade-right={fade.right || undefined}
      className='flex min-w-0 items-center border-b'
    >
      <div
        ref={scrollerRef}
        onScroll={measure}
        data-scroll-affordance=''
        data-scroll-x='true'
        style={{ maskImage: mask, WebkitMaskImage: mask }}
        className='min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
      >
        {/* `w-max`: the list is as wide as its tabs, so the scroller can scroll (a list as wide as the pane shrank every tab, `flex-1`,
            and cut the last label at the edge: wave 2, staging at 480px). A tab never shrinks. */}
        <TabsList
          variant='line'
          aria-label={label}
          className='w-max min-w-full justify-start'
        >
          {tabs.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              data-count={tab.count}
              className={cn(
                'shrink-0 flex-none pointer-coarse:min-w-11',
                tab.count === 0 && 'text-muted-foreground/70',
              )}
            >
              {tab.label}
              {tab.count !== undefined ? (
                <span
                  className='rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground'
                  aria-label={t('doc.frame.tabCount', { count: tab.count })}
                >
                  {tab.count}
                </span>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </div>
  );
}
