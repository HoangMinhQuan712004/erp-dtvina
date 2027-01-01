import { useTranslation } from '@nocobase/i18n/client';
import { CalendarX2 } from 'lucide-react';
import type { ReactElement } from 'react';

import { dayText } from '#lib/day-text';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { MaterialsShort } from '../order/materials-short.js';
import { lateWords } from '../order/model.js';
import { useWorkNext } from '../order/use-order-next.js';
import { IssueDrafts } from '../work-order/drafts-note.js';
import { ShopLacks } from '../work-order/shop.js';

/**
 * Under the steps of a confirmed work order: that it cannot be done by its day, what material is missing and what the workshop
 * lacks, each with the way out of it. It refuses nothing.
 */
export function NextDetails({
  orderId,
  status,
  issuing,
}: {
  readonly orderId: string;
  readonly status: unknown;
  /** The step of the material has the button that issues it: not a second one here. */
  readonly issuing: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const next = useWorkNext(orderId, status);
  if (!next) return null;
  return (
    <div data-slot='dtv-work-next' className='grid gap-2 empty:hidden'>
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
      <ShopLacks next={next} orderId={orderId} issuing={issuing} />
      <MaterialsShort
        materials={next.materials}
        of={`dtv/workOrders/${encodeURIComponent(orderId)}`}
        ask={{}}
      />
    </div>
  );
}
