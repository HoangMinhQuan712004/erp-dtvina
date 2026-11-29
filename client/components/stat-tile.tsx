import type { ComponentType, ReactElement, ReactNode } from 'react';
import { useTranslation } from '@nocobase/i18n/client';
import { CheckIcon } from 'lucide-react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';

export interface StatTileProps {
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly tone: Tone;
  /** What is counted, short: "Without a unit". */
  readonly label: ReactNode;
  /** The figure; a number is formatted in the viewer's language. A node stands in while it loads or has failed. */
  readonly value: ReactNode;
  /** One secondary line, such as "3 new this week". */
  readonly hint?: ReactNode;
  /**
   * Whether the list below is filtered by this tile. With `onPressedChange` the tile is a toggle button: pressing it
   * filters the list to exactly what it counts, pressing it again clears that filter.
   */
  readonly pressed?: boolean;
  readonly onPressedChange?: (pressed: boolean) => void;
  /**
   * `compact`: about 64px tall for figures that support a page rather than lead it (a record's Overview): a 24px icon
   * that steps aside when the tile is narrower than 11rem, the label in small text and the hint beside the number.
   */
  readonly size?: 'default' | 'compact';
  readonly className?: string;
}

/**
 * A figure at the top of a page (visual-language.md, "Ô số liệu"): a 32px icon tile in the tone of what it counts,
 * the label, a large tabular number and one secondary line. As a filter it is a native toggle button (`aria-pressed`,
 * Space and Enter); the pressed tile has the `--ring` frame on all four sides and a check beside its label, so the
 * state never rests on colour alone. Only on a summary page such as Home, three or four in a `StatStrip`: a working
 * page (settings, a list to work through) has no figures; its counts are states on the rows and presets of the
 * "Filter" menu (docs/design/table.md, "Số liệu trên trang danh sách", 2026-11-22).
 */
export function StatTile({
  icon,
  tone,
  label,
  value,
  hint,
  pressed = false,
  onPressedChange,
  size = 'default',
  className,
}: StatTileProps): ReactElement {
  const { i18n } = useTranslation();
  const figure =
    typeof value === 'number'
      ? new Intl.NumberFormat(i18n.language).format(value)
      : value;
  const body =
    size === 'compact' ? (
      <>
        <IconTile
          icon={icon}
          tone={tone}
          size={24}
          className='hidden @min-[11rem]/stat:flex'
        />
        <span className='flex min-w-0 flex-1 flex-col'>
          <span className='flex items-center gap-1 text-xs leading-4 text-muted-foreground'>
            <span className='min-w-0 text-pretty break-words'>{label}</span>
            {pressed ? (
              <CheckIcon className='size-3 shrink-0 text-primary' aria-hidden />
            ) : null}
          </span>
          <span className='flex flex-wrap items-baseline gap-x-1.5'>
            <span className='font-heading text-xl leading-7 font-semibold tracking-tight text-foreground tabular-nums'>
              {figure}
            </span>
            {hint ? (
              <span className='text-xs text-pretty break-words text-muted-foreground'>
                {hint}
              </span>
            ) : null}
          </span>
        </span>
      </>
    ) : (
      <>
        {/* A tile narrower than 12rem (two to a row on a phone) drops its icon, and under 14rem the figure is 20px, so a
            10-digit figure ("1.023.944.000") is never cut: the figure and its label are the tile, the icon decorates. */}
        <IconTile
          icon={icon}
          tone={tone}
          size={32}
          className='hidden @min-[12rem]/stat:flex'
        />
        <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
          <span className='flex items-center gap-1 text-sm text-muted-foreground'>
            <span className='min-w-0 text-pretty break-words'>{label}</span>
            {pressed ? (
              <CheckIcon
                className='size-3.5 shrink-0 text-primary'
                aria-hidden
              />
            ) : null}
          </span>
          <span className='font-heading text-xl leading-7 font-semibold tracking-tight text-foreground tabular-nums @min-[14rem]/stat:text-2xl @min-[14rem]/stat:leading-8'>
            {figure}
          </span>
          {hint ? (
            <span className='text-xs text-pretty break-words text-muted-foreground'>
              {hint}
            </span>
          ) : null}
        </span>
      </>
    );
  const frame =
    size === 'compact'
      ? '@container/stat flex min-w-0 items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5 text-left'
      : '@container/stat flex min-w-0 items-start gap-2 rounded-xl border border-border bg-card p-3 text-left sm:flex-1 sm:gap-3';
  if (!onPressedChange)
    return (
      <div data-slot='stat-tile' className={cn(frame, className)}>
        {body}
      </div>
    );
  return (
    <button
      type='button'
      data-slot='stat-tile'
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        frame,
        'cursor-pointer transition-colors outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50',
        // The pressed frame: --ring on all four sides, two pixels wide; the padding gives back the extra pixel so the
        // content does not move.
        'aria-pressed:border-2 aria-pressed:border-ring aria-pressed:p-[calc(var(--spacing)*3-1px)]',
        className,
      )}
    >
      {body}
    </button>
  );
}

export interface StatStripProps {
  readonly children: ReactNode;
  /** The name of the group of figures; defaults to "Summary". */
  readonly label?: string;
  readonly className?: string;
}

/**
 * The row of stat tiles on a summary page. Below 56rem of its own width (a phone, a portrait tablet, a landscape
 * tablet beside the sidebar) the tiles form a two-column grid, an odd last tile taking the whole row; from 56rem
 * they share one row. Every figure stays on screen and labels wrap instead of being cut (a sideways strip clipped the
 * third and fourth tile, four squeezed columns on a tablet broke titles over two lines and hints over three;
 * responsive review 2026-11-21).
 */
export function StatStrip({
  children,
  label,
  className,
}: StatStripProps): ReactElement {
  const { t } = useTranslation();
  return (
    // The strip measures its own width (a container query), not the window's: the sidebar takes a varying share.
    <div className={cn('@container', className)}>
      <div
        role='group'
        aria-label={label ?? t('identity.statStrip')}
        data-slot='stat-strip'
        className='grid grid-cols-2 gap-3 @max-[56rem]:[&>*:last-child:nth-child(odd)]:col-span-2 @[56rem]:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]'
      >
        {children}
      </div>
    </div>
  );
}
