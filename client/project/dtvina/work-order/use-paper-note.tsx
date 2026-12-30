import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import type { PaperKind } from '../../../pages/manufacturing/paper/model.js';
import { MaterialsShort } from '../order/materials-short.js';
import { useWorkNext } from '../order/use-order-next.js';
import { ShopLacks } from './shop.js';

/**
 * Over a new paper of a work order (`client/pages/manufacturing/paper/create.tsx`), what the order itself says, so the form and the
 * order never say two things. An issue of material: what the warehouse does not hold, what comes, by which purchase and when, and
 * what has to be bought; what is there can go ahead (`first-picks.ts` fills it in). Finished goods: what the workshop lacks for the
 * pieces already made; the part it has material for can come in.
 */
export function usePaperNote(
  /** Left out for a paper we say nothing of. */
  kind: PaperKind | undefined,
  orderId: string,
  status: unknown,
): ReactElement | undefined {
  const { t } = useTranslation();
  const issue = kind === 'transfer' || kind === 'additional';
  const next = useWorkNext(issue || kind === 'entry' ? orderId : '', status);
  if (!next) return undefined;
  if (!issue)
    return next.held ? <ShopLacks next={next} orderId={orderId} /> : undefined;
  // Enough for this order but not for all is said too: the issue passes, and somebody else then waits.
  if (!next.materials.some((row) => row.unserved > 0)) return undefined;
  const short = next.materials.filter((row) => row.short > 0);
  return (
    <div className='grid gap-2'>
      <MaterialsShort
        materials={next.materials}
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
