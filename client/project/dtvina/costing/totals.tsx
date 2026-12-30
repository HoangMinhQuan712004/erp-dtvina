import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { useListData } from '#hooks/use-list-data';

import {
  formatAmount,
  type LineDraft,
} from '../../../pages/catalogs/form-model.js';
import { amountOf, FIGURES } from './model.js';

/** The card at the right: what a piece costs, what of, and the lot. It counts the lines on screen, saved or not. */
export function CostTotals({
  rows,
  lot,
}: {
  readonly rows: readonly LineDraft[];
  readonly lot: number;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), i18n.language);
  const share = new Intl.NumberFormat(i18n.language, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
  const cost = amountOf(rows);
  const figures = FIGURES.map((figure) => {
    const value = amountOf(rows, figure.groups);
    return { ...figure, value, part: cost ? value / cost : 0 };
  });
  return (
    <section
      data-slot='dtv-costing-totals'
      className='flex flex-col gap-4 rounded-xl border bg-card p-4'
    >
      <div>
        <h3 className='text-[13px] text-muted-foreground'>
          {t('dtvCosting.fields.unitCost')}
        </h3>
        <p className='text-2xl font-bold tabular-nums'>
          {money(cost)} {t('stockScreens.currency')}
        </p>
      </div>
      <div
        aria-hidden
        className='flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-muted'
      >
        {figures.map(({ key, part, colour }) =>
          part > 0 ? (
            <i
              key={key}
              className={cn('h-full rounded-full', colour)}
              style={{ width: `${part * 100}%` }}
            />
          ) : null,
        )}
      </div>
      <dl className='flex flex-col gap-2 text-sm tabular-nums'>
        {figures.map(({ key, value, part, colour }) => (
          <div key={key} className='flex items-baseline gap-2'>
            <dt className='flex flex-1 items-center gap-2'>
              <i aria-hidden className={cn('size-2 rounded-full', colour)} />
              {t(`dtvCosting.figures.${key}`)}
            </dt>
            <dd className='font-medium'>{money(value)}</dd>
            <dd className='w-12 text-right text-xs text-muted-foreground'>
              {share.format(part)}
            </dd>
          </div>
        ))}
        <div className='flex items-baseline gap-2 border-t pt-2'>
          <dt className='flex-1 text-muted-foreground'>
            {t('dtvCosting.lotOf', {
              lot: formatAmount(String(lot), i18n.language),
            })}
          </dt>
          <dd className='font-semibold'>{money(cost * lot)}</dd>
        </div>
      </dl>
    </section>
  );
}

/** The quotations made from the estimate, those the person may open. */
export function CostQuotations({
  costingId,
}: {
  readonly costingId: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const made =
    useListData<{
      data: readonly { id: string; number: string | null; margin: number }[];
    }>(`dtv/costing/${encodeURIComponent(costingId)}/quotations`, {
      scopes: ['documents/quotation'],
    }).data?.data ?? [];
  if (!made.length) return null;
  return (
    <section className='flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm'>
      <h3 className='text-[13px] text-muted-foreground'>
        {t('dtvCosting.quote.made')}
      </h3>
      <ul className='flex flex-col gap-1.5'>
        {made.map(({ id, number, margin }) => (
          <li key={id} className='flex justify-between gap-2'>
            <Link
              to={`/sales/quotations/${encodeURIComponent(id)}`}
              className='font-medium text-primary hover:underline'
            >
              {number ?? t('dtvCosting.quote.unnumbered')}
            </Link>
            <span className='text-muted-foreground tabular-nums'>
              +{formatAmount(String(margin), i18n.language)}%
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
