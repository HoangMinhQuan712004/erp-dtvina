import { useTranslation } from '@nocobase/i18n/client';
import { CheckIcon } from 'lucide-react';
import type { CSSProperties, ReactElement } from 'react';
import { cn } from 'cn';

import { sliceFill } from './age-bar-fill.js';

/**
 * The age bar of the ageing reports (docs/design/accounting-ui.md 8.3): one horizontal bar split by how old the debts are,
 * with each slice's amount written under it, and the slices are the report's own filter: pressing one cuts the table to it,
 * pressing it again lets go.
 *
 * Colour: the chart palette from light to dark with age (a mix of `--chart-1` into the page), the slice "not yet due" in a
 * neutral grey; never the status colours, which mean other things on this screen. The amounts stand under the bar, not
 * inside the slices, so the text is always on the page's own background and reads in both themes.
 */

export interface AgeSliceView {
  readonly key: string;
  /** "Chưa đến hạn", "31–60 ngày". */
  readonly label: string;
  readonly amount: number;
  readonly text: string;
}

export function AgeBar({
  title,
  total,
  hint,
  slices,
  pressed,
  onPress,
  aged,
}: {
  readonly title: string;
  /** The whole amount, written beside the title. */
  readonly total: string;
  readonly hint: string;
  readonly slices: readonly (AgeSliceView & {
    readonly index: number | 'notDue';
  })[];
  /** The key of the pressed slice, or null. */
  readonly pressed: string | null;
  readonly onPress: (key: string | null) => void;
  /** How many slices are aged ones (not the "not yet due" one): the ramp's length. */
  readonly aged: number;
}): ReactElement {
  const { t } = useTranslation();
  const weight = slices.reduce((sum, slice) => sum + Math.abs(slice.amount), 0);
  return (
    <section
      data-slot='age-bar'
      aria-label={title}
      className='flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-3 sm:p-4'
    >
      <header className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
        <h2 className='text-sm font-medium'>{title}</h2>
        <span className='text-sm text-muted-foreground'>
          {t('accountingReports.aging.barTotal')}{' '}
          <strong className='font-semibold text-foreground tabular-nums'>
            {total}
          </strong>
        </span>
      </header>
      <div
        data-slot='age-bar-track'
        aria-hidden
        className='flex h-4 w-full gap-px overflow-hidden rounded-md bg-muted'
      >
        {weight > 0
          ? slices.map((slice) => {
              const share = Math.abs(slice.amount) / weight;
              if (share === 0) return null;
              const on = pressed === slice.key;
              const style: CSSProperties = {
                flexGrow: share,
                flexBasis: 0,
                // A slice too thin to see is still there: two pixels at least.
                minWidth: 2,
                background: sliceFill(slice.index, aged),
              };
              return (
                <button
                  key={slice.key}
                  type='button'
                  tabIndex={-1}
                  data-slice={slice.key}
                  style={style}
                  className={cn(
                    'h-full min-w-0 cursor-pointer transition-opacity',
                    pressed !== null && !on && 'opacity-40',
                  )}
                  onClick={() => onPress(on ? null : slice.key)}
                />
              );
            })
          : null}
      </div>
      <ul
        data-slot='age-bar-legend'
        className='grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6'
      >
        {slices.map((slice) => {
          const on = pressed === slice.key;
          return (
            <li key={slice.key} className='min-w-0'>
              <button
                type='button'
                aria-pressed={on}
                data-slice={slice.key}
                className={cn(
                  'flex min-h-11 w-full min-w-0 flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-left outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50',
                  on ? 'border-ring bg-accent ring-1 ring-ring' : 'border-border',
                  slice.amount === 0 && !on && 'text-muted-foreground',
                )}
                onClick={() => onPress(on ? null : slice.key)}
              >
                <span className='flex w-full items-center gap-1.5 text-xs text-muted-foreground'>
                  <span
                    aria-hidden
                    className='size-2.5 shrink-0 rounded-sm'
                    style={{ background: sliceFill(slice.index, aged) }}
                  />
                  <span className='min-w-0 flex-1 break-words'>
                    {slice.label}
                  </span>
                  {on ? (
                    <CheckIcon
                      aria-hidden
                      className='size-3.5 shrink-0 text-primary'
                    />
                  ) : null}
                </span>
                <span className='text-sm font-medium break-all tabular-nums'>
                  {slice.text}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className='text-xs text-muted-foreground'>{hint}</p>
    </section>
  );
}
