import { useTranslation } from '@nocobase/i18n/client';
import { Bot, ChevronRight } from 'lucide-react';
import { useId, type ReactElement } from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { RecordLink } from '#components/record-link';
import { Button } from '#components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import { Skeleton } from '#components/ui/skeleton';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { useRecordPage } from './context.js';
import { usePagedFeed, type FeedFirstPage } from './use-paged-feed.js';
import {
  activityActor,
  activityCause,
  activityLines,
  foldSystemRuns,
  recordPath,
  type RecordActivity,
} from './model.js';

function ActivityRow({
  activity,
}: {
  readonly activity: RecordActivity;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { bundle, fieldLabel, linkTo } = useRecordPage();
  const actor = activityActor(activity, t);
  const lines = activityLines(activity, t, fieldLabel, bundle.refs);
  const cause = activityCause(activity);
  const system = activity.actor.type === 'system';
  return (
    <li className='flex min-w-0 gap-3' data-slot='record-activity-row'>
      {system ? (
        <span
          aria-hidden
          className='grid size-6 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground'
        >
          <Bot className='size-3.5' />
        </span>
      ) : (
        <PersonAvatar
          id={activity.actor.id ?? activity.id}
          name={activity.actor.name ?? undefined}
          size={24}
          decorative
        />
      )}
      <div className='grid min-w-0 flex-1 gap-0.5 text-sm'>
        {lines.map((line) => (
          <p key={line.key} className='break-words'>
            <span className='font-medium'>{actor}</span> {line.text}
          </p>
        ))}
        {activity.object &&
        !(
          activity.object.type === bundle.type.key &&
          activity.object.id === String(bundle.record.id)
        ) ? (
          <p className='text-muted-foreground'>
            {t('recordPage.activity.onObject')}{' '}
            {activity.object.forbidden || !activity.object.id ? (
              t('recordPage.related.forbidden')
            ) : (
              <RecordLink
                to={linkTo(
                  activity.object.type,
                  activity.object.id,
                  activity.object.number,
                )}
              >
                {activity.object.number ?? activity.object.id}
              </RecordLink>
            )}
          </p>
        ) : null}
        {cause ? (
          <p className='text-muted-foreground'>
            {t('recordPage.activity.causedBy')}{' '}
            {cause.forbidden || !cause.id ? (
              t('recordPage.related.forbidden')
            ) : (
              <RecordLink to={linkTo(cause.type, cause.id, cause.number)}>
                {cause.number ?? cause.id}
              </RecordLink>
            )}
          </p>
        ) : null}
        {activity.reason ? (
          <p className='text-muted-foreground break-words'>
            {t('recordPage.activity.reason', { reason: activity.reason })}
          </p>
        ) : null}
        <time
          dateTime={activity.occurredAt}
          title={new Date(activity.occurredAt).toLocaleString(i18n.language)}
          className='text-xs text-muted-foreground'
        >
          {relativeTime(activity.occurredAt, i18n.language)}
        </time>
      </div>
    </li>
  );
}

/** A run of automatic steps folded into one line; opened, its rows. */
function SystemRun({
  items,
}: {
  readonly items: readonly RecordActivity[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <li>
      <Collapsible>
        <CollapsibleTrigger className='flex min-h-8 items-center gap-2 rounded-md text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&[data-panel-open]>svg]:rotate-90'>
          <ChevronRight className='size-4 transition-transform' aria-hidden />
          {t('recordPage.activity.systemRun', { count: items.length })}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className='mt-3 grid gap-3'>
            {items.map((item) => (
              <ActivityRow key={item.id} activity={item} />
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

/**
 * "Hoạt động" under every tab (record-page.md): what happened to the record, newest first, read from the audit trail
 * twenty rows at a time. A field of an information group the viewer may not see reads "đã đổi …" without values;
 * three or more automatic steps in a row fold into one line.
 */
export function RecordActivityFeed({
  type,
  recordId,
  first,
  refreshKey,
}: {
  readonly type: string;
  readonly recordId: string;
  /** The first page, read by `RecordPage` beside its bundle (`useFeedFirstPage`). */
  readonly first: FeedFirstPage<RecordActivity>;
  /** Change it to read the first page again, such as after a save or a step. */
  readonly refreshKey?: unknown;
}): ReactElement {
  const { t } = useTranslation();
  const headingId = useId();
  const feed = usePagedFeed<RecordActivity>(
    `${recordPath(type, recordId)}/activity`,
    first,
    refreshKey,
  );
  const { items, next, loading } = feed;

  return (
    <section
      aria-labelledby={headingId}
      data-slot='record-activity'
      className='grid gap-4'
    >
      <h2 id={headingId} className='font-heading text-base font-semibold'>
        {t('recordPage.activity.title')}
      </h2>
      {items === null ? (
        feed.failed ? (
          <div
            role='alert'
            className='flex flex-wrap items-center gap-3 text-sm'
          >
            <span className='text-muted-foreground'>
              {t('recordPage.activity.loadFailed')}
            </span>
            <Button variant='outline' size='sm' onClick={feed.retry}>
              {t('recordPage.retry')}
            </Button>
          </div>
        ) : (
          <div className='grid gap-3' aria-busy='true'>
            <Skeleton className='h-8 w-full' />
            <Skeleton className='h-8 w-full' />
          </div>
        )
      ) : items.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('recordPage.activity.empty')}
        </p>
      ) : (
        <ul className='grid gap-3'>
          {foldSystemRuns(items).map((entry) =>
            entry.kind === 'row' ? (
              <ActivityRow key={entry.item.id} activity={entry.item} />
            ) : (
              <SystemRun key={entry.items[0].id} items={entry.items} />
            ),
          )}
        </ul>
      )}
      {next ? (
        <Button
          variant='outline'
          size='sm'
          className='justify-self-start'
          disabled={loading}
          onClick={() => void feed.loadMore()}
        >
          {t('recordPage.activity.more')}
        </Button>
      ) : null}
    </section>
  );
}
