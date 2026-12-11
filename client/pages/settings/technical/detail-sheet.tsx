import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';

/**
 * The detail of one row of a technical screen, in a drawer on the right that the screen itself opens and closes
 * (docs/design/lam-lai-ky-thuat.md, mục 4, đường a: the plugins' routes are not ours, so there is no child route).
 * The row's id lives in the query string (`?key=`), so a link opens it and Back closes it. What only a technician needs
 * (setting names, where a value comes from, paths) goes under `technical`: a section of its own at the end, open like the rest (owner rule: nothing folds).
 */
export function DetailSheet({
  open,
  onClose,
  title,
  badge,
  description,
  children,
  technical,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: ReactNode;
  readonly badge?: ReactNode;
  readonly description?: ReactNode;
  readonly children: ReactNode;
  readonly technical?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side='right'
        className='w-full gap-0 sm:max-w-lg'
        data-testid='technical-detail'
      >
        <SheetHeader className='border-b'>
          <SheetTitle className='flex flex-wrap items-center gap-2 pr-8 text-lg'>
            {title}
            {badge}
          </SheetTitle>
          {description ? (
            <SheetDescription>{description}</SheetDescription>
          ) : null}
        </SheetHeader>
        <div className='flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 text-sm'>
          {children}
          {technical ? (
            <section className='space-y-2 border-t pt-4'>
              <h3 className='font-medium text-muted-foreground'>
                {t('technical.common.technical')}
              </h3>
              {technical}
            </section>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** A label and its value, one pair per row, for the drawers. */
export function Facts({
  items,
}: {
  readonly items: readonly (readonly [string, ReactNode])[];
}): ReactElement {
  return (
    <dl className='grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-2'>
      {items.map(([label, value]) => (
        <div key={label} className='contents'>
          <dt className='text-muted-foreground'>{label}</dt>
          <dd className='min-w-0 break-words'>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
