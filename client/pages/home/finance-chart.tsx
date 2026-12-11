import { useTranslation } from '@nocobase/i18n/client';
import { memo, useMemo, type ReactElement } from 'react';
import { cn } from 'cn';

export interface FinanceMonth {
  readonly from: string;
  readonly to: string;
  readonly revenue: number;
  readonly expense: number;
}

/** A step of 1, 2, 2.5, 5 or 10 times a power of ten that is at least `raw`. */
function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  const step =
    unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10;
  return step * power;
}

const SERIES = [
  { key: 'revenue', colour: 'bg-(--chart-1)' },
  { key: 'expense', colour: 'bg-(--chart-2)' },
] as const;

/**
 * Revenue and expense by month, two bars a month (no chart library: twelve pairs of boxes sized in percent, so the labels
 * keep their size at every width). A month's figures show over it on hover, focus or touch with CSS alone, and each month
 * names them for a screen reader.
 */
export const FinanceChart = memo(function FinanceChart({
  months,
  year,
  currency,
}: {
  readonly months: readonly FinanceMonth[];
  readonly year: string;
  readonly currency: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const most = Math.max(
    0,
    ...months.flatMap((month) => [month.revenue, month.expense]),
  );
  const millions = currency === 'VND' && most >= 1_000_000;
  const scale = millions ? 1_000_000 : 1;
  const step = most > 0 ? niceStep(most / scale / 3) : 1;
  const top = Math.max(1, Math.ceil(most / scale / step)) * step;
  const ticks = Array.from(
    { length: Math.round(top / step) + 1 },
    (_, at) => at * step,
  );
  const { axis, money } = useMemo(
    () => ({
      axis: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }),
      money: new Intl.NumberFormat(i18n.language, {
        style: 'currency',
        currency,
      }),
    }),
    [i18n.language, currency],
  );
  const unit = millions
    ? t('homeDashboard.finance.millions')
    : currency === 'VND'
      ? t('homeDashboard.finance.dong')
      : currency;
  const title = t('homeDashboard.finance.chart', { year, unit });
  const height = (value: number) =>
    `${(Math.max(value, 0) / scale / top) * 100}%`;

  return (
    <figure data-slot='home-chart' className='m-0 px-4 py-3'>
      <figcaption className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1'>
        <span className='text-sm font-medium'>{title}</span>
        <span className='flex gap-4 text-sm text-muted-foreground'>
          {SERIES.map((series) => (
            <span key={series.key} className='flex items-center gap-1.5'>
              <span
                aria-hidden
                className={cn('size-2.5 rounded-xs', series.colour)}
              />
              {t(`homeDashboard.finance.${series.key}`)}
            </span>
          ))}
        </span>
      </figcaption>
      <div className='mt-5 flex gap-2'>
        <div aria-hidden className='relative h-36 w-10 shrink-0'>
          {ticks.map((tick) => (
            <span
              key={tick}
              className='absolute right-0 translate-y-1/2 text-xs text-muted-foreground tabular-nums'
              style={{ bottom: `${(tick / top) * 100}%` }}
            >
              {axis.format(tick)}
            </span>
          ))}
        </div>
        <div className='min-w-0 flex-1'>
          <div className='relative h-36'>
            {ticks.map((tick) => (
              <span
                key={tick}
                aria-hidden
                className='absolute inset-x-0 border-t border-border/70'
                style={{ bottom: `${(tick / top) * 100}%` }}
              />
            ))}
            <ul aria-label={title} className='absolute inset-0 flex'>
              {months.map((month, at) => {
                const name = t('homeDashboard.finance.monthName', {
                  month: Number(month.from.slice(5, 7)),
                  year: month.from.slice(0, 4),
                });
                return (
                  <li key={month.from} className='min-w-0 flex-1'>
                    <div
                      role='img'
                      tabIndex={0}
                      aria-label={t('homeDashboard.finance.monthLabel', {
                        month: name,
                        revenue: money.format(month.revenue),
                        expense: money.format(month.expense),
                      })}
                      className='group relative flex h-full items-end justify-center gap-px rounded-sm outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring sm:gap-0.5'
                    >
                      {SERIES.map((series) => (
                        <span
                          key={series.key}
                          data-bar={series.key}
                          className={cn(
                            'relative w-2/5 max-w-3.5 rounded-t-xs',
                            series.colour,
                          )}
                          style={{ height: height(month[series.key]) }}
                        />
                      ))}
                      <span
                        aria-hidden
                        className={cn(
                          'pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-md border bg-popover px-2.5 py-1.5 text-left text-xs whitespace-nowrap text-popover-foreground shadow-md group-hover:block group-focus:block',
                          at < 3
                            ? 'left-0'
                            : at >= months.length - 3
                              ? 'right-0'
                              : 'left-1/2 -translate-x-1/2',
                        )}
                      >
                        <span className='block font-medium'>{name}</span>
                        {SERIES.map((series) => (
                          <span key={series.key} className='flex gap-3'>
                            <span className='flex-1 text-muted-foreground'>
                              {t(`homeDashboard.finance.${series.key}`)}
                            </span>
                            <span className='tabular-nums'>
                              {money.format(month[series.key])}
                            </span>
                          </span>
                        ))}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <div aria-hidden className='mt-1 flex'>
            {months.map((month) => {
              const number = Number(month.from.slice(5, 7));
              return (
                <span
                  key={month.from}
                  className='min-w-0 flex-1 text-center text-xs text-muted-foreground'
                >
                  {/* A narrow block has no room for the letter before each number. */}
                  <span className='hidden @md:inline'>
                    {t('homeDashboard.finance.monthShort', { month: number })}
                  </span>
                  <span className='@md:hidden'>{number}</span>
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </figure>
  );
});
