import { useTranslation } from '@nocobase/i18n/client';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { PageContainer } from '#components/page-container';
import { useListData } from '#hooks/use-list-data';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { PaperLine } from './awaited.js';
import { partPath, type Shortage } from './model.js';
import { SCOPES } from './use-order-next.js';

/** How many papers a row names before it says how many more there are. */
const NAMED = 3;

/**
 * "Đang thiếu" over the list of requests to buy: by item, what every open order and work order misses, for whom, how much of it
 * somebody already asked for or bought, and what is still to be asked for.
 */
export function ShortagePanel(): ReactElement {
  return (
    <PageContainer className='pb-0 sm:pb-0 md:pb-0'>
      <Shortages />
    </PageContainer>
  );
}

function Shortages(): ReactElement | null {
  const { t, i18n } = useTranslation();
  const read = useListData<{ data: readonly Shortage[] }>('dtv/shortages', {
    keepPreviousData: true,
    scopes: SCOPES,
  });
  const rows = read.data?.data;
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`dtvOrder.shortages.${key}`, values);
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  if (!rows)
    return read.error ? (
      <p role='alert' className='text-sm text-destructive'>
        {words('failed')}
      </p>
    ) : null;
  if (!rows.length)
    return (
      <p className='flex items-center gap-1.5 text-sm text-tone-green-foreground'>
        <CircleCheck aria-hidden className='size-4 shrink-0' />
        {words('none')}
      </p>
    );
  const open = rows.filter((row) => row.missing > 0).length;
  return (
    <section
      data-slot='dtv-shortages'
      aria-labelledby='dtv-shortages'
      className='rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3'
    >
      <h2
        id='dtv-shortages'
        className='flex flex-wrap items-center gap-x-1.5 text-sm font-semibold text-destructive'
      >
        <TriangleAlert aria-hidden className='size-4 shrink-0' />
        {words('title', { count: rows.length })}
        <span className='font-normal'>
          {open ? words('open', { count: open }) : words('allAsked')}
        </span>
      </h2>
      <ul className='mt-2 grid max-h-72 gap-2 overflow-y-auto text-sm'>
        {rows.map((row) => {
          const uom = row.uom.toLocaleLowerCase();
          const more = row.wanted.length - NAMED;
          return (
            <li
              key={row.itemId}
              className='grid gap-x-4 gap-y-0.5 border-t border-destructive/15 pt-2 first:border-0 first:pt-0 sm:grid-cols-[minmax(0,1fr)_auto]'
            >
              <span className='min-w-0 break-words'>
                <b>{row.itemName}</b>{' '}
                {words('short', { qty: figure(row.short), uom })}
                <span className='text-muted-foreground'>
                  {' '}
                  {words('for')}{' '}
                  {row.wanted.slice(0, NAMED).map((part, index) => {
                    const to = partPath(part);
                    const name = `${part.number ?? t(`dtvOrder.materials.${part.type}`)} (${figure(part.qty)})`;
                    return (
                      <span key={part.id ?? index}>
                        {index ? ', ' : ''}
                        {to ? (
                          <Link
                            to={to}
                            className='text-primary underline-offset-4 hover:underline'
                          >
                            {name}
                          </Link>
                        ) : (
                          name
                        )}
                      </span>
                    );
                  })}
                  {more > 0 ? ` ${words('more', { count: more })}` : ''}
                </span>
              </span>
              <span className='text-13 sm:text-right'>
                <b className={row.missing > 0 ? 'text-destructive' : undefined}>
                  {row.missing > 0
                    ? words('missing', { qty: figure(row.missing) })
                    : words('asked')}
                </b>
                {row.papers.map((paper, index) => (
                  <span key={paper.id ?? index} className='block'>
                    <PaperLine paper={paper} />
                  </span>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
