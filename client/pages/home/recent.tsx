import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { HomeBlock, ROW_LINK, Tile } from './block.js';
import type { RecentRow } from './recent-rows.js';

/**
 * "Mở gần đây": the records and pages opened lately. `strip` is one band across the page, the title on the left and the
 * rows in as many columns as fit; `list` is a block of its own in a column (under "Cần xử lý" when that is short, or beside
 * it for a person with no money block).
 */
export function HomeRecent({
  rows,
  layout,
}: {
  readonly rows: readonly RecentRow[];
  readonly layout: 'strip' | 'list';
}): ReactElement {
  const { t } = useTranslation();
  const title = t('homeDashboard.recent.title');
  if (layout === 'list')
    return (
      <HomeBlock title={title} slot='home-recent'>
        <ul className='divide-y border-t'>
          {rows.map((row) => (
            <li key={row.key}>
              <Link to={row.to} className={ROW_LINK}>
                <Tile icon={row.icon} />
                <span className='min-w-0 flex-1'>
                  <span className='block truncate font-medium'>{row.name}</span>
                  {row.note ? (
                    <span className='block truncate text-muted-foreground'>
                      {row.note}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </HomeBlock>
    );
  return (
    <section
      data-slot='home-recent'
      aria-label={title}
      className='flex min-w-0 flex-col gap-x-6 gap-y-2 rounded-xl border bg-card px-5 py-4 min-[1280px]:flex-row min-[1280px]:items-center'
    >
      <h2 className='shrink-0 font-heading text-16 font-semibold min-[1280px]:w-28'>
        {title}
      </h2>
      <ul
        className={cn(
          'grid min-w-0 flex-1 grid-cols-1 gap-x-6 min-[760px]:grid-cols-2 min-[1280px]:grid-cols-4',
        )}
      >
        {rows.map((row) => (
          <li key={row.key} className='min-w-0'>
            <Link
              to={row.to}
              title={row.note || undefined}
              className='flex min-h-8 pointer-coarse:min-h-11 min-w-0 items-center gap-3 rounded-md px-1 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
            >
              <Tile icon={row.icon} />
              <span className='min-w-0 flex-1 truncate'>{row.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
