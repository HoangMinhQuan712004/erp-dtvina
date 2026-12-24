import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { PersonAvatar } from '#components/person-avatar';
import type { RecordPageContextValue } from '#components/record-page/context';
import {
  activityActor,
  activityLines,
  recordPath,
  type Paged,
  type RecordActivity,
} from '#components/record-page/model';
import { Button } from '#components/ui/button';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { useListData } from '#hooks/use-list-data';

import { textOf } from '../../catalogs/form-model.js';

/** An Overview shows at most the three latest changes (components.md, "Nhật ký riêng một tab"). */
const SHOWN = 3;
/** The value of the Nhật ký tab of a record page. */
const LOG_TAB = 'log';

/**
 * "Thay đổi gần nhất" of a work order's Tổng quan (mock lenh-sx-tong-quan): the three latest changes of the record and a link that
 * opens its Nhật ký tab, where the whole history is. It is hidden for a person who may not read the record's audit (no row comes
 * back), as the tab is.
 */
export function WorkOrderRecentChanges({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const id = textOf(page.bundle.record.id);
  const read = useListData<{ data: Paged<RecordActivity> }>(
    `${recordPath(page.bundle.type.key, id)}/activity?limit=${SHOWN}&v=${encodeURIComponent(
      String(page.refreshKey),
    )}`,
    { active: id !== '' },
  );
  const rows = (read.data?.data.items ?? []).slice(0, SHOWN);
  if (rows.length === 0) return null;
  return (
    <section className='grid gap-2' data-slot='work-order-recent'>
      <div className='flex min-w-0 items-center justify-between gap-3'>
        <h3 className='text-sm font-semibold'>
          {t('manufacturingScreens.workOrder.overview.recent')}
        </h3>
        <Button
          type='button'
          variant='link'
          size='sm'
          className='pointer-coarse:min-h-11'
          onClick={() => {
            const next = new URLSearchParams(params);
            next.set('detailTab', LOG_TAB);
            setParams(next);
          }}
        >
          {t('manufacturingScreens.workOrder.overview.recentAll')}
        </Button>
      </div>
      <ul className='grid gap-2'>
        {rows.map((activity) => (
          <li key={activity.id} className='flex min-w-0 gap-3'>
            <PersonAvatar
              id={activity.actor.id ?? activity.id}
              name={activity.actor.name ?? undefined}
              size={24}
              decorative
            />
            <div className='grid min-w-0 flex-1 gap-0.5 text-sm'>
              {activityLines(
                activity,
                t,
                page.fieldLabel,
                page.bundle.refs,
              ).map((line) => (
                <p key={line.key} className='break-words'>
                  <span className='font-medium'>
                    {activityActor(activity, t)}
                  </span>{' '}
                  {line.text}
                </p>
              ))}
              <p className='text-13 text-muted-foreground'>
                {relativeTime(activity.occurredAt, i18n.language)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
