import { useTranslation } from '@nocobase/i18n/client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Button } from '#components/ui/button';
import { TabsList, TabsTrigger } from '#components/ui/tabs';

export interface ScrollTab {
  readonly value: string;
  readonly label: ReactNode;
  readonly icon?: ComponentType<{ readonly className?: string }>;
  /** A count after the label, such as the number of assignees. */
  readonly count?: number;
}

/**
 * The line tab strip of a module or a record page, for use inside shadcn `Tabs` (UX review F26, 2026-11-21). On a
 * narrow screen the strip scrolls sideways; a chevron button appears at the side that has more tabs, so a tab that
 * does not fit is visibly there, and the active tab is scrolled into view. The edge that still hides tabs also fades over 48px
 * (record-layout.md rule 35, wave 6b: a label is never half visible without the fade); the fade is a mask on the scroller, so it
 * follows any background and the line under the strip does not fade.
 */
export function ScrollTabs({
  tabs,
  value,
  label,
}: {
  readonly tabs: readonly ScrollTab[];
  readonly value: string;
  /** Accessible name of the tab list. */
  readonly label: string;
}): ReactElement {
  const { t } = useTranslation();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const node = scrollerRef.current;
    if (!node) return;
    const left = node.scrollLeft > 1;
    const right = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
    setMore((old) =>
      old.left === left && old.right === right ? old : { left, right },
    );
  }, []);
  useLayoutEffect(() => {
    measure();
  }, [measure, tabs.length]);
  // The strip itself and the tabs inside it: the tabs widen after the first measure without the strip changing (a
  // count that arrives later, the web font replacing the fallback), and watching only the strip left a cut-off last
  // tab with no chevron (user profile at 390, 2026-11-24).
  useEffect(() => {
    const node = scrollerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [measure]);
  useEffect(() => {
    const active =
      scrollerRef.current?.querySelector<HTMLElement>('[data-active]');
    active?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [value]);
  const step = (direction: 1 | -1) => {
    const node = scrollerRef.current;
    if (!node) return;
    node.scrollBy({
      left: direction * node.clientWidth * 0.7,
      behavior: 'smooth',
    });
  };
  const mask = `linear-gradient(to right, ${
    more.left ? 'transparent, #000 48px' : '#000, #000'
  }, ${more.right ? '#000 calc(100% - 48px), transparent' : '#000, #000'})`;
  return (
    <div className='flex min-w-0 items-center gap-1 border-b'>
      {more.left ? (
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          tabIndex={-1}
          aria-label={t('identity.scrollTabsBack')}
          onClick={() => step(-1)}
        >
          <ChevronLeft />
        </Button>
      ) : null}
      <div
        ref={scrollerRef}
        onScroll={measure}
        // A deliberate sideways scroller: the chevrons show when more tabs sit off screen.
        data-scroll-affordance=''
        // The marker the responsive checks read for a deliberate horizontal scroller (components.md).
        data-scroll-x='true'
        style={{ maskImage: mask, WebkitMaskImage: mask }}
        className='min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
      >
        <TabsList variant='line' aria-label={label}>
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <TabsTrigger
                key={tab.value}
                value={tab.value}
                className='pointer-coarse:min-w-11'
              >
                {Icon ? <Icon /> : null}
                {tab.label}
                {tab.count !== undefined ? (
                  <span className='rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground'>
                    {tab.count}
                  </span>
                ) : null}
              </TabsTrigger>
            );
          })}
        </TabsList>
      </div>
      {more.right ? (
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          tabIndex={-1}
          aria-label={t('identity.scrollTabsForward')}
          onClick={() => step(1)}
        >
          <ChevronRight />
        </Button>
      ) : null}
    </div>
  );
}
