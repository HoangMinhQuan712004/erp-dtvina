import { cssZoom } from '#lib/css-zoom';
import { afterFonts } from '#lib/after-fonts';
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
  readonly count?: number | string;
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
  // The selected tab is brought to the middle of the strip BEFORE the first paint (a layout effect, and setting
  // `scrollLeft` never animates), so a screen opened on a tab far to the right is never drawn with that tab half hidden
  // (UI audit 2026-12-13, rule 35 at 390). It is centred by hand on the scroller's own box, because `scrollIntoView`
  // measured the strip before the chevron this very scroll makes appear had narrowed it. It runs again when the chevrons
  // appear (`more`) and after the fonts have settled, and only moves when the tab is not wholly inside.
  const settlingRef = useRef(false);
  const bring = useCallback(() => {
    const scroller = scrollerRef.current;
    const tab = scroller?.querySelector<HTMLElement>(
      '[role="tab"][aria-selected="true"], [data-active]',
    );
    if (!scroller || !tab) return;
    const room = scroller.getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    const edge = 48; // the fade at a side that still hides tabs
    const zoom = cssZoom(scroller);
    const inside =
      box.left >= room.left + (scroller.scrollLeft > 1 ? edge * zoom : 0) &&
      box.right <=
        room.right -
          (scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1
            ? edge * zoom
            : 0);
    if (inside) return;
    const target =
      scroller.scrollLeft +
      (box.left - room.left) / zoom -
      (scroller.clientWidth - box.width / zoom) / 2;
    scroller.scrollLeft = Math.max(0, target);
  }, []);
  // The strip itself and the tabs inside it: the tabs widen after the first measure without the strip changing (a
  // count that arrives later, the web font replacing the fallback), and watching only the strip left a cut-off last
  // tab with no chevron (user profile at 390, 2026-11-24). A change of the strip's WIDTH (the window narrowed to a
  // phone, the phone turned) brings the selected tab back into view too: the settling window above has long closed by
  // then, and the UI audit opens a screen wide and narrows it to 390, which left the selected tab outside the strip
  // (rule 35, 2026-12-13). Tabs that only widen are followed until the person scrolls the strip by hand.
  const touchedRef = useRef(false);
  const lastWidthRef = useRef(0);
  useEffect(() => {
    const node = scrollerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    // A resize re-opens a short settling window: the chevrons that appear narrow the strip once more, and the
    // audit measures a moment after the window changed (rule 35 at 390 stayed open for API key, Cơ sở dữ liệu,
    // Lưu trữ tệp and Plugin in the common strip of Tình trạng hệ thống, 2026-12-13). The selected tab is brought
    // in on several frames, not one, until the person touches the strip.
    let frames: number[] = [];
    let closing: number | undefined;
    const follow = () => {
      for (const frame of frames) window.clearTimeout(frame);
      frames = [];
      settlingRef.current = true;
      bring();
      for (let i = 0; i < 6; i += 1) {
        const id = window.setTimeout(bring, 40 * (i + 1));
        frames.push(id);
      }
      window.clearTimeout(closing);
      closing = window.setTimeout(() => {
        settlingRef.current = false;
      }, 300);
    };
    const observer = new ResizeObserver(() => {
      measure();
      const resized = node.clientWidth !== lastWidthRef.current;
      lastWidthRef.current = node.clientWidth;
      if (resized) follow();
      else if (!touchedRef.current) bring();
    });
    observer.observe(node);
    if (node.firstElementChild) observer.observe(node.firstElementChild);
    window.addEventListener('resize', follow);
    afterFonts(measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', follow);
      for (const frame of frames) window.clearTimeout(frame);
      window.clearTimeout(closing);
    };
  }, [measure, bring]);
  useLayoutEffect(() => {
    // Measure first so the chevrons (which narrow the strip) are in place, then centre, in the same frame.
    settlingRef.current = true;
    touchedRef.current = false;
    measure();
    bring();
    const frame = requestAnimationFrame(() => requestAnimationFrame(bring));
    const later = window.setTimeout(() => {
      bring();
      settlingRef.current = false;
    }, 150);
    afterFonts(bring);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(later);
    };
  }, [value, bring, measure]);
  // The chevrons appearing or going narrows or widens the strip; while the page is settlingRef the tab follows, afterwards
  // the person's own scrolling is left alone.
  useLayoutEffect(() => {
    if (settlingRef.current) bring();
  }, [more.left, more.right, bring]);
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
        // A hand on the strip ends the automatic following of the selected tab.
        onPointerDown={() => {
          touchedRef.current = true;
        }}
        onWheel={() => {
          touchedRef.current = true;
        }}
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
