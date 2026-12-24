import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import type { DocumentStatus } from '#components/document-status';
import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

const RUNNING_CARDS = `documents/jobCard/records?limit=200&count=false&filter=${encodeURIComponent(
  JSON.stringify([
    { field: 'workStatus', op: 'in', value: ['inProgress', 'onHold'] },
  ]),
)}`;

/** The one chip of a work order: the approval part and the execution part in one word ("Chưa bắt đầu" is an approved order). */
export function WorkOrderChip({
  status: stored,
  id,
}: {
  readonly status: DocumentStatus;
  /** The order: with it, "Đang làm" is said as soon as one of its cards runs, in lists as on the order. */
  readonly id?: string;
}): ReactElement {
  const { t } = useTranslation();
  // One read for every chip on the screen: the cards running or paused now.
  const going = useListData<{
    data: { items: readonly { workOrderId?: unknown }[] };
  }>(RUNNING_CARDS, {
    active: Boolean(id) && stored === 'approved',
    scopes: ['documents/jobCard'],
  }).data?.data.items;
  const status: DocumentStatus =
    stored === 'approved' && going?.some((card) => card.workOrderId === id)
      ? 'active'
      : stored;
  const short = useFeatureOff('fullEntry');
  // The short screens colour it as its job cards: not started and in progress orange, paused grey, done green.
  const tone = !short
    ? undefined
    : status === 'approved' || status === 'active'
      ? ('warning' as const)
      : status === 'paused'
        ? ('neutral' as const)
        : status === 'completed'
          ? ('success' as const)
          : undefined;
  return (
    <StatusBadge size='sm' {...(tone ? { tone } : { status })}>
      {t(`manufacturingScreens.workOrder.status.${status}`)}
    </StatusBadge>
  );
}
