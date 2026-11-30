import { useTranslation } from '@nocobase/i18n/client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactElement } from 'react';

import { pageSlots } from '#components/data-table/pagination';
import { Button } from '#components/ui/button';

/**
 * The pages of a read-only list by number (`‹ 1 2 3 … 9 ›`): the owner's rule is that a list reads by page with the numbers shown,
 * never "Tải thêm". `hasNext` stands for a list whose total is not known (the runs): the last page is then not drawn.
 */
export function NumberPager({
  page,
  pages,
  onPage,
  hasNext,
  label,
}: {
  readonly page: number;
  /** The number of pages when the list knows it; left out, the list only knows whether a next page exists. */
  readonly pages?: number;
  readonly onPage: (page: number) => void;
  readonly hasNext?: boolean;
  readonly label: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const known = pages !== undefined;
  const next = known ? page < pages : Boolean(hasNext);
  if (page === 1 && !next) return null;
  const slots = pageSlots(page, pages ?? page + 1, known, next);
  return (
    <nav
      aria-label={label}
      data-slot='number-pager'
      className='flex flex-wrap items-center justify-center gap-1 pt-3'
    >
      <Button
        type='button'
        variant='outline'
        size='icon'
        className='pointer-coarse:size-11'
        aria-label={t('accounting.assetUi.pager.previous')}
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeft aria-hidden />
      </Button>
      {slots.map((slot) =>
        typeof slot === 'number' ? (
          <Button
            key={slot}
            type='button'
            variant={slot === page ? 'default' : 'outline'}
            size='icon'
            className='pointer-coarse:size-11 tabular-nums'
            aria-current={slot === page ? 'page' : undefined}
            aria-label={t('accounting.assetUi.pager.page', { page: slot })}
            onClick={() => onPage(slot)}
          >
            {slot}
          </Button>
        ) : (
          <span
            key={slot}
            aria-hidden
            className='flex size-9 items-center justify-center text-muted-foreground pointer-coarse:size-11'
          >
            …
          </span>
        ),
      )}
      <Button
        type='button'
        variant='outline'
        size='icon'
        className='pointer-coarse:size-11'
        aria-label={t('accounting.assetUi.pager.next')}
        disabled={!next}
        onClick={() => onPage(page + 1)}
      >
        <ChevronRight aria-hidden />
      </Button>
    </nav>
  );
}
