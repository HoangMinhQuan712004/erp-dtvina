import { useTranslation } from '@nocobase/i18n/client';
import { CircleCheck, Hourglass } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { partPath, waitingWords, type Waiting } from '../order/model.js';
import { SCOPES } from '../order/use-order-next.js';

/** As many orders as are named; the rest are counted. */
const NAMED = 5;

/**
 * On a receipt slip just confirmed: which orders waited for these goods, what each still misses, and the way to it. The person at
 * the warehouse learns there and then whether the workshop can go on.
 */
export function WaitingOrders({
  slipId,
}: {
  readonly slipId: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const rows =
    useListData<{ data: readonly Waiting[] }>(
      `dtv/goodsReceipts/${encodeURIComponent(slipId)}/waiting`,
      { scopes: SCOPES },
    ).data?.data ?? [];
  if (!rows.length) return null;
  const more = rows.length - NAMED;
  return (
    <ul
      data-slot='dtv-waiting'
      role='status'
      className='mb-3 grid gap-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2.5 text-sm'
    >
      {rows.slice(0, NAMED).map((row, index) => {
        const to = partPath({ ...row, qty: 0 });
        const Icon = row.lacks.length ? Hourglass : CircleCheck;
        return (
          <li
            key={`${row.type}-${row.what}-${row.id ?? index}`}
            className='flex flex-wrap items-center gap-x-3 gap-y-1.5'
          >
            <Icon
              aria-hidden
              className={`size-4 shrink-0 ${row.lacks.length ? 'text-tone-amber-foreground' : 'text-tone-green-foreground'}`}
            />
            <span className='min-w-0 flex-1 basis-56 break-words'>
              {waitingWords(row, t, (value) =>
                formatAmount(String(value), i18n.language),
              )}
            </span>
            {to ? (
              <Button
                size='sm'
                variant='outline'
                className='pointer-coarse:min-h-11'
                nativeButton={false}
                render={<Link to={to} />}
              >
                {t(
                  row.type === 'workOrder'
                    ? 'dtvOrder.openWork'
                    : 'dtvOrder.openOrder',
                )}
              </Button>
            ) : null}
          </li>
        );
      })}
      {more > 0 ? (
        <li className='text-13 text-muted-foreground'>
          {t('dtvOrder.waiting.more', { count: more })}
        </li>
      ) : null}
    </ul>
  );
}
