import { useTranslation } from '@nocobase/i18n/client';
import { ListFilter } from 'lucide-react';
import {
  Children,
  Fragment,
  isValidElement,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Button } from '#components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#components/ui/sheet';

/** The filters as a flat list: a report passes them in a fragment or an array. */
const listed = (node: ReactNode): ReactElement[] =>
  Children.toArray(node).flatMap((child) => {
    if (!isValidElement(child)) return [];
    return child.type === Fragment
      ? listed((child.props as { children?: ReactNode }).children)
      : [child];
  });

/** Whether a folded control holds something the person chose (a choice's first option is its rest state). */
const chosen = (element: ReactElement): boolean => {
  const props = element.props as {
    value?: unknown;
    pressed?: boolean;
    options?: readonly { readonly value: string }[];
  };
  if (props.pressed) return true;
  if (props.options) return props.value !== props.options[0]?.value;
  return Boolean(props.value);
};

/**
 * The filter row of a report on a phone (bug #151): the first filter (the period) and one "Lọc" button with the number
 * chosen, the others in a sheet from the bottom, and a place at the end for the table's sort button. No filter is
 * dropped.
 */
export function PhoneReportFilters({
  filters,
  more,
  moreCount = 0,
  inline,
  sortSlot,
}: {
  readonly filters: ReactNode;
  readonly more?: ReactNode;
  readonly moreCount?: number;
  readonly inline?: ReactNode;
  readonly sortSlot: (node: HTMLDivElement | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [first, ...rest] = listed(filters);
  const toggles = listed(inline);
  const folded = rest.length > 0 || toggles.length > 0 || Boolean(more);
  const count = [...rest, ...toggles].filter(chosen).length + moreCount;
  return (
    <div className='flex items-center gap-2'>
      <div className='min-w-0 flex-1'>{first}</div>
      {folded ? (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger
            render={
              <Button
                type='button'
                variant='secondary'
                className='min-h-11 shrink-0'
                data-slot='report-filters-open'
                aria-label={
                  count
                    ? t('filterBar.filterOn', { count })
                    : t('filterBar.filter')
                }
              />
            }
          >
            <ListFilter aria-hidden />
            {t('filterBar.filter')}
            {count ? (
              <span className='rounded-sm bg-primary px-1.5 text-xs leading-5 text-primary-foreground tabular-nums'>
                {count}
              </span>
            ) : null}
          </SheetTrigger>
          <SheetContent
            side='bottom'
            className='max-h-[85dvh] gap-0 overflow-y-auto rounded-t-xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
          >
            <SheetHeader className='p-0 pb-4'>
              <SheetTitle>{t('filterBar.filters')}</SheetTitle>
            </SheetHeader>
            <div className='flex flex-col gap-3'>
              {rest}
              {more}
              {toggles.length ? (
                <div className='flex flex-wrap gap-2'>{toggles}</div>
              ) : null}
              <div className='flex justify-end'>
                <Button className='min-h-11' onClick={() => setOpen(false)}>
                  {t('filterBar.done')}
                </Button>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
      <div ref={sortSlot} className='contents' />
    </div>
  );
}
