import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Skeleton } from '#components/ui/skeleton';

import type { useShortcuts } from './use-shortcuts.js';

const GRID =
  'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]';

export function Shortcuts({
  items,
  pending,
}: ReturnType<typeof useShortcuts>): ReactElement | null {
  const { t } = useTranslation();
  // All at once: one tile after another would move the ones already there.
  if (pending)
    return (
      <div aria-hidden className={GRID}>
        <Skeleton className='h-14 rounded-xl sm:h-24' />
        <Skeleton className='h-14 rounded-xl sm:h-24' />
      </div>
    );
  return items.length ? (
    <nav aria-label={t('dtvHome.shortcuts')} className={GRID}>
      {items.map(({ key, path, icon: Icon }) => (
        <Link
          key={key}
          to={path}
          className='flex min-h-14 items-center gap-3 rounded-xl border bg-card px-3 py-2 font-medium sm:min-h-24 sm:flex-col sm:items-start sm:justify-between sm:p-4 outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
        >
          <Icon aria-hidden className='size-6 shrink-0 text-primary' />
          {t(`dtvHome.actions.${key}`)}
        </Link>
      ))}
    </nav>
  ) : null;
}
