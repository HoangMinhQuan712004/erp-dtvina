import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { FormDrawer } from '#components/overlay';
import { Button } from '#components/ui/button';

/**
 * The detail of one row of a technical screen, in the common drawer frame (`FormDrawer`, docs/design/vong-2-tinh-trang-ky-thuat.md):
 * the title on one line with its status chip, a body that alone scrolls, and a foot with "Đóng" and the actions of the
 * row. The screen itself opens and closes it by a query string (`?key=`), because the plugins' routes are not ours and
 * have no child route; Esc and the close button still work. No explanation paragraph and no list of setting names: what
 * a person does with the row is in the body, nothing else.
 */
export function DetailSheet({
  open,
  onClose,
  title,
  badge,
  children,
  actions,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: ReactNode;
  readonly badge?: ReactNode;
  readonly children: ReactNode;
  /** Buttons at the right of the foot, after "Đóng". */
  readonly actions?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <FormDrawer
      open={open}
      onClose={onClose}
      title={
        <span className='flex min-w-0 items-center gap-2'>
          <span className='min-w-0 truncate'>{title}</span>
          {badge}
        </span>
      }
      footer={
        <div className='flex flex-wrap items-center justify-end gap-2'>
          <Button
            variant='ghost'
            className='pointer-coarse:min-h-11'
            onClick={onClose}
          >
            {t('actions.close')}
          </Button>
          {actions}
        </div>
      }
    >
      <div
        data-testid='technical-detail'
        className='flex flex-col gap-5 pt-1 text-sm'
      >
        {children}
      </div>
    </FormDrawer>
  );
}

/** One titled part of a drawer's body. */
export function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='flex flex-col gap-2'>
      <h3 className='font-semibold'>{title}</h3>
      {children}
    </section>
  );
}

/** A label and its value, one pair per row. The label never breaks; a long value wraps in its own column. */
export function Facts({
  items,
}: {
  readonly items: readonly (readonly [string, ReactNode])[];
}): ReactElement {
  return (
    <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2'>
      {items.map(([label, value]) => (
        <div key={label} className='contents'>
          <dt className='whitespace-nowrap text-muted-foreground'>{label}</dt>
          <dd className='min-w-0 break-words'>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
