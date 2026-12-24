import { Info } from 'lucide-react';
import { useId, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { useSaveBarMarker } from '#lib/dom-markers';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '#components/ui/tooltip';

import { PHONE_QUERY, useMediaQuery } from './layout.js';
import { PaneSearchBox, type PaneSearch } from './list-pane.js';

/**
 * The tab's toolbar (mục 4, `TabToolbar`), 52px, never scrolling: the search (at most 240px, shrinking first),
 * filters as grouped buttons with counts, a gap, a view switch if any, and the tab's main button on the right. On a
 * phone the search and the end share the first line and the filters go under them. A main button that does not fit
 * beside the filters becomes an icon with a tooltip (the Recipients tab below 1280px) rather than wrap alone. A tab
 * with no search may name itself with `title`, which takes the search's place, so on a phone the title and the main
 * button share the first line instead of the title dropping under the button.
 */
export function TabToolbar({
  search,
  title,
  children,
  end,
  className,
}: {
  readonly search?: PaneSearch;
  /** The tab's heading where the search would be; ignored when there is a search. */
  readonly title?: ReactNode;
  /** Filters, after the search. */
  readonly children?: ReactNode;
  /** The view switch and the tab's main button, at the right end. */
  readonly end?: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <div
      data-slot='tab-toolbar'
      className={cn(
        'flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2.5 md:min-h-13',
        className,
      )}
    >
      {/* The search starts small and grows to 240px, so it gives way before the main button wraps. On a phone the
          search and the end share the first line and the filters take the next. */}
      {search ? (
        <PaneSearchBox
          search={search}
          className='grow basis-40 md:max-w-60 md:basis-32'
        />
      ) : title ? (
        <h3 className='min-w-0 flex-1 truncate text-sm font-semibold'>
          {title}
        </h3>
      ) : null}
      {children ? (
        <div className='flex max-w-full min-w-0 flex-wrap items-center gap-2 max-md:order-1 max-md:basis-full'>
          {children}
        </div>
      ) : null}
      {end ? (
        <div className='ml-auto flex shrink-0 items-center gap-2'>{end}</div>
      ) : null}
    </div>
  );
}

/** The tab's content: the one part of the detail that scrolls, 16px inside. */
export function TabBody({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <div data-slot='tab-body' className={cn('min-h-0 flex-1 p-4', className)}>
      {children}
    </div>
  );
}

/**
 * The save bar of an editing session (mục 4, `SaveBar`): the only bar at the foot of the tab, only while editing. It
 * floats: a card with a light shadow, inset by the toolbar's margin so its edge lines up with the search above (owner's
 * review rule 10). On a phone it sits at the foot of the screen with the safe area kept, the words and tools on the
 * first line and the two end buttons splitting the second. The caller passes the words and buttons: "Đang sửa …",
 * the state of the changes (a button that opens the review once something changed), the session's tools as ghost
 * icon buttons in `start`, then in `end` one secondary button (Bỏ thay đổi or Thoát) and Lưu, the bar's one primary
 * button.
 */
export function SaveBar({
  title,
  status,
  start,
  end,
  row = false,
}: {
  /** From `md` the status stands beside the title, one row (mock `mo-vt-3-rieng-luu`). */
  readonly row?: boolean;
  readonly title: ReactNode;
  /** Such as "3 module đã đổi", a button that opens the review. */
  readonly status?: ReactNode;
  /** Undo, redo and the session's own tools, ghost buttons. */
  readonly start?: ReactNode;
  /** Discard or exit (secondary), then save (the one primary button). */
  readonly end: ReactNode;
}): ReactElement {
  // styles.css lifts the toasts above the bar while this is on screen (`body[data-save-bar]`).
  useSaveBarMarker();
  return (
    <div
      data-slot='save-bar'
      role='region'
      aria-label={typeof title === 'string' ? title : undefined}
      className='z-10 mx-3 mb-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-popover py-2 pr-2 pl-3 text-popover-foreground shadow-md max-md:sticky max-md:bottom-[max(0.75rem,env(safe-area-inset-bottom))] md:mx-5'
    >
      <div
        className={cn(
          'flex min-w-0 flex-col items-start',
          row && 'md:flex-1 md:flex-row md:items-center md:gap-3',
        )}
      >
        <span className='truncate text-sm font-medium'>{title}</span>
        {status ? (
          <span className='text-xs text-muted-foreground tabular-nums'>
            {status}
          </span>
        ) : null}
      </div>
      {start ? (
        <div className='flex items-center gap-0.5 max-md:ml-auto'>{start}</div>
      ) : null}
      {/* On a phone the end takes a line of its own, its buttons sharing it, so the bar keeps the same two lines with
          and without changes instead of wrapping once "Bỏ thay đổi" replaces "Thoát". */}
      <div className='ml-auto flex items-center justify-end gap-2 max-md:basis-full max-md:*:flex-1'>
        {end}
      </div>
    </div>
  );
}

/** One line saying what is missing, with the one button that does it (mục 4, `EmptyLine`), instead of a big box. */
export function EmptyLine({
  children,
  action,
  tone = 'muted',
}: {
  readonly children: ReactNode;
  readonly action?: ReactNode;
  /** `error` for a failed load, whose action is "Thử lại". */
  readonly tone?: 'muted' | 'error';
}): ReactElement {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 py-2 text-sm',
        tone === 'error' ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      <span>{children}</span>
      {action}
    </div>
  );
}

export interface SegmentOption<V extends string> {
  readonly value: V;
  readonly label: string;
  readonly count?: number;
}

/**
 * Grouped buttons, one pressed (mục 4, filters with counts such as "Tất cả 13 | Trực tiếp 1"): a filter of the
 * tab or a view switch. The pressed one has the `--accent` tint.
 */
export function SegmentedFilter<V extends string>({
  value,
  options,
  label,
  onChange,
}: {
  readonly value: V;
  readonly options: readonly SegmentOption<V>[];
  readonly label: string;
  readonly onChange: (value: V) => void;
}): ReactElement {
  // On a phone the buttons stand apart and wrap onto a second line rather than scroll out of sight; wider, they join
  // into one segmented strip.
  const phone = useMediaQuery(PHONE_QUERY);
  return (
    <ToggleGroup
      aria-label={label}
      spacing={phone ? 1 : 0}
      variant='outline'
      value={[value]}
      onValueChange={(next) => {
        const picked = next[0] as V | undefined;
        if (picked !== undefined) onChange(picked);
      }}
      className={cn(
        'max-w-full',
        phone ? 'flex-wrap' : 'shrink-0 overflow-x-auto [scrollbar-width:none]',
      )}
      data-scroll-x={phone ? undefined : 'true'}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className={cn(
            'h-8 gap-1.5 px-2.5 font-normal data-pressed:bg-accent data-pressed:text-accent-foreground',
            !phone && 'rounded-none',
          )}
        >
          {option.label}
          {option.count !== undefined ? (
            <span className='text-xs text-muted-foreground tabular-nums group-data-pressed/toggle:text-accent-foreground'>
              {option.count}
            </span>
          ) : null}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/**
 * ⓘ: an explanation on demand (mục 3, nguyên tắc 4), shown on hover and on a tap, never as a fixed paragraph.
 */
export function InfoTip({
  label,
  children,
  className,
}: {
  /** The button's accessible name. */
  readonly label: string;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <TooltipProvider>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger
          closeOnClick={false}
          render={
            <Button
              type='button'
              variant='ghost'
              size='icon-xs'
              className={cn('shrink-0 text-muted-foreground', className)}
              aria-label={label}
              aria-describedby={open ? id : undefined}
              onClick={() => setOpen(true)}
            />
          }
        >
          <Info />
        </TooltipTrigger>
        <TooltipContent id={id} className='max-w-72'>
          {children}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** The bones of the layout while it loads (mục 4, `DetailSkeleton`): no spinner in the middle of the page. */
export function DetailSkeleton({
  rows = 8,
  header = true,
}: {
  readonly rows?: number;
  /** False inside a tab, under a header already shown. */
  readonly header?: boolean;
}): ReactElement {
  return (
    <div
      data-slot='detail-skeleton'
      aria-busy='true'
      className='flex min-h-0 flex-1 flex-col'
    >
      {header ? (
        <div className='flex flex-col gap-3 border-b px-4 pt-4 pb-3'>
          <div className='flex items-center gap-3'>
            <Skeleton className='size-8' />
            <Skeleton className='h-4 w-48' />
          </div>
          <Skeleton className='h-3 w-80 max-w-full' />
          <Skeleton className='h-3 w-56' />
        </div>
      ) : null}
      <div className='flex flex-col gap-3 p-4'>
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className='flex items-center gap-3'>
            <Skeleton className='size-6 rounded-full' />
            <Skeleton className='h-3 flex-1' />
            <Skeleton className='h-3 w-24' />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The bones of the list while it loads. */
export function ListSkeleton({
  rows = 7,
}: {
  readonly rows?: number;
}): ReactElement {
  return (
    <ul aria-busy='true' className='flex flex-col gap-0.5'>
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className='flex h-10 items-center gap-2.5 px-2'>
          <Skeleton className='size-6' />
          <Skeleton className='h-3 flex-1' />
        </li>
      ))}
    </ul>
  );
}
