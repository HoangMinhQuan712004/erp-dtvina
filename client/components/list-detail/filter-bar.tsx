import { useTranslation } from '@nocobase/i18n/client';
import { ListFilter } from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#components/ui/sheet';

import { PHONE_QUERY, useMediaQuery } from './layout.js';
import { TabToolbar } from './tab-parts.js';

/** One filter that folds behind "Lọc": its control on the line, and the same control in the panel under its name. */
export interface FoldingFilter {
  readonly key: string;
  readonly label: string;
  /** The control on the line, at its own width. */
  readonly inline: ReactNode;
  /** The control in the panel, the panel's full width. */
  readonly panel: ReactNode;
}

/**
 * A control that stays on the line beside "Lọc" while the bar has room for it and otherwise moves into the panel
 * (a unit's "Gồm các cấp dưới"). In the panel it counts as a filter on while `active` and the panel's "Xoá bộ lọc"
 * calls `reset`.
 */
export interface FoldingFilterExtra {
  readonly inline: ReactNode;
  readonly panel: ReactNode;
  readonly active: boolean;
  readonly reset: () => void;
}

/** The width under which the extra leaves the line: the time, "Lọc" and a switch with its label need about 30rem. */
const EXTRA_REM = 32;

/**
 * The filter bar of every Nhật ký tab (components.md, owner's review rule 2: the log's filters never push its first row
 * down). The time range always stands on the line. While the bar is wide enough for every filter on one line they stand
 * in it; narrower (a phone, a tablet, a pane or drawer), the rest fold behind one outline "Lọc" button that counts the
 * filters on, opening a bottom sheet on a phone and a popover elsewhere. The fold width is the bar's own (container
 * query `@container/log`: 50rem, or 66rem for a longer row), so a narrow pane on a wide screen folds too. The panel
 * mounts only while open, so the line's controls and the panel's never both exist for a screen reader.
 *
 * Shared by Vai trò › Nhật ký, Nhật ký chung, the profile's Nhật ký (`HistoryToolbar`) and a unit's Nhật ký (`UnitLog`).
 */
export function FoldingFilterBar({
  range,
  filters,
  active,
  filtered,
  onClearFolded,
  onClear,
  unfoldAt = 'md',
  extra,
}: {
  readonly range: ReactNode;
  readonly filters: readonly FoldingFilter[];
  /** How many of `filters` are on: the count on "Lọc". */
  readonly active: number;
  /** Whether anything at all is filtered, the time included: then "Xoá bộ lọc" stands at the end of the line. */
  readonly filtered: boolean;
  /** Clears `filters` (the panel's "Xoá bộ lọc"). */
  readonly onClearFolded: () => void;
  /** Clears every filter (the line's "Xoá bộ lọc"). */
  readonly onClear: () => void;
  /** The bar's width from which every filter stands on the line: `md` 50rem, `lg` 66rem. */
  readonly unfoldAt?: 'md' | 'lg';
  readonly extra?: FoldingFilterExtra;
}): ReactElement {
  const { t } = useTranslation();
  const phone = useMediaQuery(PHONE_QUERY);
  const [open, setOpen] = useState(false);
  // The extra's place is measured, not queried: the panel lives in a portal outside the bar's container.
  const lineRef = useRef<HTMLDivElement>(null);
  const [extraInline, setExtraInline] = useState(true);
  const hasExtra = Boolean(extra);
  useLayoutEffect(() => {
    // The bar itself, not the line: `TabToolbar` wraps its children in a box as wide as they are, so the line would
    // shrink with the extra gone and never let it back.
    const bar = lineRef.current?.closest<HTMLElement>(
      '[data-slot=tab-toolbar]',
    );
    if (!hasExtra || !bar || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      // Not laid out (hidden, or a test without layout): the extra keeps its place on the line.
      if (!bar.clientWidth) return;
      const style = getComputedStyle(bar);
      const inner =
        bar.clientWidth -
        (Number.parseFloat(style.paddingLeft) || 0) -
        (Number.parseFloat(style.paddingRight) || 0);
      const rem =
        Number.parseFloat(
          getComputedStyle(document.documentElement).fontSize,
        ) || 16;
      setExtraInline(inner >= EXTRA_REM * rem);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [hasExtra]);
  const extraInPanel = Boolean(extra) && !extraInline;
  const count = active + (extraInPanel && extra?.active ? 1 : 0);

  const panel = (
    <div className='flex flex-col gap-4'>
      {filters.map((filter) => (
        <div key={filter.key} className='flex flex-col gap-1.5'>
          <span className='text-sm font-medium'>{filter.label}</span>
          {filter.panel}
        </div>
      ))}
      {extraInPanel ? extra?.panel : null}
      <div className='flex justify-end gap-2'>
        {count ? (
          <Button
            variant='ghost'
            onClick={() => {
              onClearFolded();
              if (extraInPanel && extra?.active) extra.reset();
            }}
          >
            {t('filterBar.clear')}
          </Button>
        ) : null}
        <Button onClick={() => setOpen(false)}>{t('filterBar.done')}</Button>
      </div>
    </div>
  );
  const label = count
    ? t('filterBar.filterOn', { count })
    : t('filterBar.filter');
  const button = (
    <Button
      // `secondary`, not the blue-outlined button that looked like every other action (accounting-ui.md, "Làm lại 3").
      variant='secondary'
      aria-label={label}
      className={cn(count && 'text-primary')}
    />
  );
  const buttonContent = (
    <>
      <ListFilter aria-hidden />
      {t('filterBar.filter')}
      {count ? (
        <span className='rounded-sm bg-primary px-1.5 text-xs leading-5 text-primary-foreground tabular-nums'>
          {count}
        </span>
      ) : null}
    </>
  );
  return (
    <TabToolbar className='@container/log'>
      <div ref={lineRef} className='flex w-full flex-wrap items-center gap-2'>
        {range}
        {/* Wide enough: every filter on the line. The classes are literal for Tailwind to find them. */}
        <div
          className={cn(
            'hidden items-center gap-2',
            unfoldAt === 'lg'
              ? '@min-[66rem]/log:flex'
              : '@min-[50rem]/log:flex',
          )}
        >
          {filters.map((filter) => (
            <span key={filter.key} className='contents'>
              {filter.inline}
            </span>
          ))}
        </div>
        {/* Narrower: "Lọc" with the number on, the panel only while open. */}
        <div
          className={
            unfoldAt === 'lg'
              ? '@min-[66rem]/log:hidden'
              : '@min-[50rem]/log:hidden'
          }
        >
          {phone ? (
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger render={button}>{buttonContent}</SheetTrigger>
              <SheetContent
                side='bottom'
                className='max-h-[85dvh] gap-0 overflow-y-auto rounded-t-xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
              >
                <SheetHeader className='p-0 pb-4'>
                  <SheetTitle>{t('filterBar.filters')}</SheetTitle>
                </SheetHeader>
                {open ? panel : null}
              </SheetContent>
            </Sheet>
          ) : (
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger render={button}>{buttonContent}</PopoverTrigger>
              <PopoverContent
                align='start'
                aria-label={t('filterBar.filters')}
                // 30rem: Loại's buttons scroll rather than wrap off a phone, and a unit's five need this much.
                className='w-[min(30rem,calc(100vw-2rem))]'
              >
                {open ? panel : null}
              </PopoverContent>
            </Popover>
          )}
        </div>
        {extra && extraInline ? extra.inline : null}
        {filtered ? (
          <Button variant='ghost' onClick={onClear}>
            {t('filterBar.clear')}
          </Button>
        ) : null}
      </div>
    </TabToolbar>
  );
}
