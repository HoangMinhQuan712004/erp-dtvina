import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import type { AgentUsage } from './model.js';

/** "30 ngày của bạn": questions, money only when a run had a price, and a bar a day. */
export function UsageCard({
  usage,
}: {
  readonly usage: AgentUsage;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const cost = usage.days.reduce((sum, day) => sum + day.cost, 0);
  const peak = Math.max(1, ...usage.days.map((day) => day.runs));
  // The đồng is written as the app writes it everywhere, "đ"; the currency style would draw the underlined sign.
  const money =
    usage.currency === 'VND'
      ? `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }).format(cost)} đ`
      : new Intl.NumberFormat(i18n.language, {
          style: 'currency',
          currency: usage.currency ?? 'USD',
          maximumFractionDigits: 2,
        }).format(cost);
  const first = usage.days[0]?.day;
  const shortDay = (day: string): string =>
    `${day.slice(8, 10)}/${day.slice(5, 7)}`;
  return (
    <div className='bg-card flex flex-col gap-3 rounded-[14px] border px-4 py-4'>
      <p className='flex flex-wrap items-baseline gap-x-8 gap-y-1'>
        <span>
          <b className='text-[20px] font-bold tabular-nums'>
            {new Intl.NumberFormat(i18n.language).format(usage.totalRuns)}
          </b>{' '}
          <small className='text-muted-foreground text-13'>
            {t('personal.me.agent.runsUnit')}
          </small>
        </span>
        {cost > 0 ? (
          <span>
            <b className='text-[20px] font-bold tabular-nums'>{money}</b>{' '}
            <small className='text-muted-foreground text-13'>
              {t('personal.me.agent.costUnit')}
            </small>
          </span>
        ) : null}
      </p>
      <div
        role='img'
        aria-label={t('personal.me.agent.chartLabel', {
          runs: usage.totalRuns,
        })}
        className='flex h-24 items-end gap-1'
      >
        {usage.days.map((day) => (
          <span
            key={day.day}
            title={`${shortDay(day.day)}: ${day.runs}`}
            className={
              day.runs > 0
                ? 'bg-primary min-w-0 flex-1 rounded-t-sm'
                : 'bg-border min-w-0 flex-1'
            }
            style={{
              height:
                day.runs > 0 ? `${Math.max(8, (day.runs / peak) * 100)}%` : 3,
            }}
          />
        ))}
      </div>
      <p className='text-muted-foreground text-13 flex justify-between'>
        <span>{first ? shortDay(first) : ''}</span>
        <span>{t('personal.me.agent.today')}</span>
      </p>
    </div>
  );
}
