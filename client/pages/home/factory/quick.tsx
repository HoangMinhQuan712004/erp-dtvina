import { useTranslation } from '@nocobase/i18n/client';
import { PlusIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { Skeleton } from '#components/ui/skeleton';

const BUTTON =
  'inline-flex h-8.5 items-center gap-1.25 rounded-[9px] pr-3 pl-2.25 text-14 font-semibold whitespace-nowrap outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11';

/** "Tạo nhanh" on the factory, over the picture beside the panel: a label and up to four buttons. */
export function QuickBar({
  items,
  loading,
  className,
}: {
  readonly items: readonly { type: string; title: string; path: string }[];
  readonly loading: boolean;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!loading && items.length === 0) return null;
  return (
    <nav
      aria-label={t('homeFactory.quick.title')}
      data-slot='home-quick'
      className={cn(
        'flex h-11.5 items-center gap-1 rounded-[13px] border border-border/60 bg-card pr-1.5 pl-4 shadow-lg',
        className,
      )}
    >
      <span className='mr-1.5 text-sm text-muted-foreground max-[1180px]:sr-only'>
        {t('homeFactory.quick.title')}
      </span>
      {loading ? (
        <Skeleton className='h-8.5 w-72' />
      ) : (
        items.map((item) => (
          <Link key={item.type} to={item.path} className={BUTTON}>
            <PlusIcon aria-hidden className='size-3.75 text-primary' />
            {t(item.title)}
          </Link>
        ))
      )}
    </nav>
  );
}

/** The phone's bar: stuck to the bottom of the screen, up to three buttons in thumb reach. */
export function QuickBottom({
  items,
  loading,
}: {
  readonly items: readonly { type: string; title: string; path: string }[];
  readonly loading: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!loading && items.length === 0) return null;
  return (
    <nav
      aria-label={t('homeFactory.quick.title')}
      data-slot='home-quick-bar'
      className='sticky bottom-0 z-20 grid auto-cols-fr grid-flow-col gap-2 border-t bg-card px-3.5 pt-2.5 pb-4'
    >
      {loading ? (
        <Skeleton className='h-11.5 w-full' />
      ) : (
        items.map((item) => (
          <Link
            key={item.type}
            to={item.path}
            className='flex min-h-12 items-center justify-center gap-1 rounded-[11px] border border-input px-1.5 text-13 leading-4 font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
          >
            <PlusIcon aria-hidden className='size-4 shrink-0 text-primary' />
            <span className='line-clamp-2 text-center'>{t(item.title)}</span>
          </Link>
        ))
      )}
    </nav>
  );
}
