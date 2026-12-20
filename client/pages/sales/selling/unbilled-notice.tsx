import { useListData } from '#hooks/use-list-data';
import { recordPath, type RecordActivity } from '#components/record-page/model';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleX, Clock } from 'lucide-react';
import type { ReactElement } from 'react';

import { dayText } from '#lib/day-text';

import { daysSince } from './days.js';

/**
 * The notice over the lines of a delivery note that waits for its invoice (mock phieu-giao-chi-tiet-kt): the day of delivery,
 * how many days the invoice is late, and the rule: Nghị định 254/2026 Điều 9 khoản 1 and 3 (storage/legal-sources/mua-hang/
 * nd254-2026.txt:182,184) say the invoice of goods is made when the goods pass to the buyer, and again for every delivery.
 */
export function UnbilledNotice({
  date,
  today,
}: {
  readonly date: string;
  readonly today: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-slot='unbilled-notice'
      className='mb-3 flex items-start gap-2 rounded-lg border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2.5 text-13'
    >
      <Clock aria-hidden className='mt-0.5 size-4 shrink-0 text-(--status-warning)' />
      <p className='min-w-0'>
        <strong className='font-semibold'>
          {t(
            daysSince(date, today) > 0
              ? 'sales.screens.delivery.unbilled.head'
              : 'sales.screens.delivery.unbilled.headToday',
            { date: dayText(date), days: daysSince(date, today) },
          )}
        </strong>{' '}
        {t('sales.screens.delivery.unbilled.rule')}
      </p>
    </div>
  );
}

/** The red notice over the lines of a cancelled note (mock phieu-giao-da-huy-kt): the day it was cancelled and that the stock was written back. */
export function CancelledNotice({
  date,
  stock,
  type,
  recordId,
}: {
  readonly date: string;
  readonly stock: boolean;
  /** The note's type and id: who cancelled it and why are read from its change log (the Nhật ký tab). */
  readonly type: string;
  readonly recordId: string;
}): ReactElement {
  const { t } = useTranslation();
  const feed = useListData<{ data: { items: readonly RecordActivity[] } }>(
    `${recordPath(type, recordId)}/activity?limit=20`,
  );
  const step = feed.data?.data.items.find((item) => item.action === 'record.cancel');
  const who = step?.actor.name?.trim() ?? '';
  const reason = step?.reason?.trim() ?? '';
  return (
    <div
      data-slot='cancelled-notice'
      className='mb-3 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-13'
    >
      <CircleX aria-hidden className='mt-0.5 size-4 shrink-0 text-destructive' />
      <p className='min-w-0'>
        <strong className='font-semibold'>
          {who
            ? t('sales.screens.delivery.cancelledNotice.headBy', { date: dayText(date), who })
            : t('sales.screens.delivery.cancelledNotice.head', { date: dayText(date) })}
        </strong>
        {reason ? ` ${reason}.` : ''}
        {stock ? ` ${t('sales.screens.delivery.cancelledNotice.stock')}` : ''}
      </p>
    </div>
  );
}
