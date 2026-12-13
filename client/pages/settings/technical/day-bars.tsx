import type { ReactElement } from 'react';
import { cn } from 'cn';

/**
 * Seven thin bars, one per day, the oldest to the left and today at the right, as tall as the busiest day (a table cell
 * of "how much was it used this week"). `days` is today first, the way `GET /api/technicalFigures/apiKeys` answers.
 * A day with nothing is a short grey stub, so a key that was never used is a flat line, not an empty cell.
 */
export function DayBars({
  days,
  label,
  titleOf,
}: {
  readonly days: readonly number[];
  readonly label: string;
  /** The tooltip of one bar: the day and its count. `back` is 0 for today. */
  readonly titleOf: (back: number, count: number) => string;
}): ReactElement {
  const most = Math.max(1, ...days);
  return (
    <span role='img' aria-label={label} className='flex h-6 items-end gap-0.5'>
      {[...days]
        .map((count, back) => ({ count, back }))
        .reverse()
        .map(({ count, back }) => (
          <span
            key={back}
            aria-hidden
            title={titleOf(back, count)}
            style={{
              height: count ? `${Math.max(12, (count / most) * 100)}%` : '2px',
            }}
            className={cn(
              'w-1.5 shrink-0 rounded-[1px]',
              count ? 'bg-primary' : 'bg-muted',
            )}
          />
        ))}
    </span>
  );
}
