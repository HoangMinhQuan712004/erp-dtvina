import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { MaterialsShort } from '../order/materials-short.js';
import { useWorkNext } from '../order/use-order-next.js';

/**
 * Over a new issue of material (`client/pages/manufacturing/paper/create.tsx`): what the warehouse does not hold, as the work order
 * says it, so the form and the order never say two things: what comes, by which purchase and when, and what has to be bought.
 * What is there can go ahead (`first-picks.ts` fills it in).
 */
export function useIssueNote(
  /** Empty for any other paper. */
  orderId: string,
  status: unknown,
): ReactElement | undefined {
  const { t } = useTranslation();
  const materials = useWorkNext(orderId, status)?.materials ?? [];
  const short = materials.filter((row) => row.short > 0);
  if (!short.length) return undefined;
  return (
    <div className='grid gap-2'>
      <MaterialsShort
        materials={materials}
        of={`dtv/workOrders/${encodeURIComponent(orderId)}`}
        ask={{}}
      />
      {short.some((row) => row.onHand > 0) ? (
        <p className='text-13 text-pretty text-muted-foreground'>
          {t('dtvOrder.short.early')}
        </p>
      ) : null}
    </div>
  );
}
