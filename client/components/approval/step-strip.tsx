import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import type { StepState } from './step-state.js';

export interface StripCell {
  readonly key: string;
  readonly label: ReactNode;
  readonly word?: ReactNode;
  readonly lead: ReactNode;
  readonly name: ReactNode;
  /** The last cell ("Duyệt xong thì") says what follows instead of drawing a bar. */
  readonly note?: ReactNode;
  readonly state: StepState;
}

/** Four boxes across: who made it, who passed it, who it waits on, and where it goes then (mockup hop-thu). */
export function StepStrip({
  cells,
}: {
  readonly cells: readonly StripCell[];
}): ReactElement {
  return (
    <ol
      data-slot='step-strip'
      // A phone reads it downwards, one person a row with the word at its end (mockup dv-13).
      className='grid overflow-hidden rounded-xl border bg-card max-sm:grid-cols-1 sm:auto-cols-fr sm:grid-flow-col'
    >
      {cells.map((cell) => (
        <li
          key={cell.key}
          className={cn(
            'flex min-w-0 flex-col gap-1.5 border-r px-3.5 py-3 last:border-r-0 max-sm:flex-row max-sm:items-center max-sm:border-r-0 max-sm:border-b max-sm:last:border-b-0',
            cell.state === 'current' && 'bg-tone-blue-surface/30',
          )}
        >
          {/* Where a box is narrow the step keeps its own line and the word with its time goes under it. */}
          <span className='flex flex-wrap items-baseline justify-between gap-x-2 text-[0.8125rem] leading-4 max-sm:order-last max-sm:ml-auto max-sm:shrink-0'>
            <span
              className={cn(
                // `truncate` clips at the line box: 16px cut the tails of "y" and "g" on a phone.
                'truncate leading-5 text-muted-foreground',
                // Where the work goes next has no word of its own: its label stands for it.
                !cell.note && 'max-sm:hidden',
              )}
            >
              {cell.label}
            </span>
            {cell.word ? (
              <span
                className={cn(
                  'shrink-0 font-semibold tabular-nums',
                  cell.state === 'done' && 'text-tone-green-foreground',
                  cell.state === 'current' && 'text-tone-amber-foreground',
                  cell.state === 'rejected' && 'text-tone-rose-foreground',
                )}
              >
                {cell.word}
              </span>
            ) : null}
          </span>
          <span className='flex min-w-0 items-center gap-2'>
            {cell.lead}
            <span className='truncate text-15 font-semibold max-sm:whitespace-normal'>
              {cell.name}
            </span>
          </span>
          {cell.note ? (
            <span className='truncate text-[0.8125rem] leading-5 text-muted-foreground max-sm:hidden'>
              {cell.note}
            </span>
          ) : (
            <span
              aria-hidden
              className='mt-auto h-1.5 rounded-full bg-muted max-sm:hidden'
            >
              <span
                className={cn(
                  'block h-full rounded-full',
                  cell.state === 'done' && 'w-full bg-tone-green',
                  cell.state === 'current' && 'w-1/2 bg-tone-amber',
                  cell.state === 'rejected' && 'w-full bg-tone-rose',
                  cell.state === 'later' && 'w-0',
                )}
              />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
