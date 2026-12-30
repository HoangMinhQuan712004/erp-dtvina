import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlert } from 'lucide-react';
import type { ReactElement } from 'react';

import { useListData } from '#hooks/use-list-data';
import { useFeatures } from '#lib/features';

import { MACHINE_SCOPES, type OrderWarning } from './model.js';
import { RepairLine } from './repair-line.js';

/**
 * Over a work order (`client/pages/manufacturing/work-order/record-drawer.tsx`): the broken machines it still needs, by operation.
 * It refuses nothing, and goes by itself once the repair is completed.
 */
export function OrderMachineWarnings({
  orderId,
}: {
  readonly orderId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  // The core's edition, and its tests, know nothing of the route.
  const ours = useFeatures().answer.disabled.includes('dtvPapers');
  const warnings =
    useListData<{ data: readonly OrderWarning[] }>(
      `dtv/workOrders/${encodeURIComponent(orderId)}/machineRepairs`,
      { active: ours && orderId !== '', scopes: MACHINE_SCOPES },
    ).data?.data ?? [];
  if (!warnings.length) return null;
  return (
    <div role='alert' data-slot='dtv-machine-warnings' className='grid gap-2'>
      {warnings.map(({ machine, operations, repair }, index) => (
        <div
          key={repair.id ?? index}
          className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm'
        >
          <TriangleAlert
            aria-hidden
            className='mt-0.5 size-4 text-destructive'
          />
          <div className='grid min-w-0 justify-items-start gap-0.5'>
            <b className='break-words text-destructive'>
              {t('dtvMachines.broken', { machine })}
            </b>
            <span className='break-words'>
              {t('dtvMachines.heldSteps', { steps: operations.join(', ') })}
            </span>
            <RepairLine repair={repair} />
          </div>
        </div>
      ))}
    </div>
  );
}
