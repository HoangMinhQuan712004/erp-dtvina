import { useTranslation } from '@nocobase/i18n/client';
import { CalendarX2 } from 'lucide-react';
import type { ReactElement } from 'react';

import type { RecordPageContextValue } from '#components/record-page/context';
import { dayText } from '#lib/day-text';

import { formatAmount, textOf } from '../../../pages/catalogs/form-model.js';
import { lateWords } from '../order/model.js';
import { MaterialsShort } from '../order/materials-short.js';
import { useWorkNext } from '../order/use-order-next.js';
import { IssueDrafts } from './drafts-note.js';
import { ShopLacks } from './shop.js';

/**
 * Over a confirmed work order (`client/pages/manufacturing/work-order/record-drawer.tsx`): that it cannot be done by its day, and
 * what material is missing, seen on opening it. It refuses nothing.
 */
export function WorkNextFrame({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const { id, status } = page.bundle.record;
  const orderId = textOf(id);
  const next = useWorkNext(orderId, status);
  if (!next) return null;
  return (
    // The padding of `view-main` under it (`short-view.css`): the pane has none of its own.
    <div
      data-slot='dtv-work-next'
      className='grid gap-2 px-3.5 pt-4 empty:hidden sm:px-[22px]'
    >
      {next.late ? (
        <p
          role='alert'
          className='flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm font-semibold text-destructive'
        >
          <CalendarX2 aria-hidden className='size-4 shrink-0' />
          {lateWords(
            next.late,
            t,
            (value) => formatAmount(String(value), i18n.language),
            dayText,
          )}
        </p>
      ) : null}
      {next.materials.length ? (
        <IssueDrafts orderId={orderId} none={next.issued?.none ?? false} />
      ) : null}
      <ShopLacks next={next} orderId={orderId} />
      <MaterialsShort
        materials={next.materials}
        enough={next.held ? undefined : t('dtvOrder.work.enough')}
        of={`dtv/workOrders/${encodeURIComponent(orderId)}`}
        ask={{}}
      />
    </div>
  );
}
