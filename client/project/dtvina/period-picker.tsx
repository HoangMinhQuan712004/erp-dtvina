import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import { dayText } from '#lib/day-text';

import { PERIODS, type Period, type Span } from './overview/model.js';

/** The days a page of figures is about: this month, some months up to today, this year, or two days of one's own. */
export function PeriodPicker({
  period,
  from,
  to,
  span,
  onChange,
}: {
  readonly period: Period;
  readonly from: string;
  readonly to: string;
  /** The days of the period (`spanOf`); nothing while the two days chosen are none. */
  readonly span: Span | undefined;
  readonly onChange: (next: {
    readonly period: Period;
    readonly from?: string;
    readonly to?: string;
  }) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='flex flex-wrap items-center gap-2'>
      <div
        role='group'
        aria-label={t('dtvOverview.period.label')}
        className='flex max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-0.5'
      >
        {PERIODS.map((one) => (
          <button
            key={one}
            type='button'
            aria-pressed={period === one}
            className={cn(
              'h-8 rounded-md px-3 text-sm whitespace-nowrap pointer-coarse:min-h-11',
              period === one
                ? 'bg-card font-medium shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() =>
              onChange(
                one === 'range' ? { period: one, ...span } : { period: one },
              )
            }
          >
            {t(`dtvOverview.period.${one}`)}
          </button>
        ))}
      </div>
      {period === 'range' ? (
        <>
          <DatePicker
            className='w-48'
            value={from}
            onChange={(value) => onChange({ period, from: value, to })}
            label={t('dtvOverview.period.from')}
            prefix={t('dtvOverview.period.from')}
          />
          <DatePicker
            className='w-48'
            value={to}
            onChange={(value) => onChange({ period, from, to: value })}
            label={t('dtvOverview.period.to')}
            prefix={t('dtvOverview.period.to')}
          />
        </>
      ) : null}
      {span ? (
        <span className='text-sm text-muted-foreground'>
          {t('dtvOverview.span', {
            from: dayText(span.from),
            to: dayText(span.to),
          })}
        </span>
      ) : null}
    </div>
  );
}
