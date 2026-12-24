/**
 * Under a phone the rows of a record's own boxes are one row, "Thông tin", opened by a touch, as the views of documents
 * fold their facts (`ShortMore`). From `sm` up they stand as they are.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

export function FoldRows({
  summary,
  children,
}: {
  /** What the closed row says: the values, not the labels. */
  readonly summary: readonly string[];
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <div className='col-span-full'>
      <button
        type='button'
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className='flex min-h-12 w-full items-center gap-3 rounded-xl border bg-card px-3.5 text-left text-14 sm:hidden'
      >
        <span className='shrink-0 text-muted-foreground'>
          {t('shortForms.view.info')}
        </span>
        <span className='line-clamp-2 min-w-0 flex-1 text-right'>
          {summary.filter(Boolean).join(', ')}
        </span>
        <ChevronDown
          aria-hidden
          className={cn('size-4 shrink-0', open && 'rotate-180')}
        />
      </button>
      <div className={cn('catalog-rows', !open && 'max-sm:hidden')}>
        {children}
      </div>
    </div>
  );
}
