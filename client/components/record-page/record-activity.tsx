import { useTranslation } from '@nocobase/i18n/client';
import { Bot, ChevronRight } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import { PersonAvatar } from '#components/person-avatar';
import { RecordLink } from '#components/record-link';
import { Button } from '#components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { useRecordPage } from './context.js';
import {
  useFeedFirstPage,
  usePagedFeed,
  type FeedFirstPage,
} from './use-paged-feed.js';
import {
  activityActor,
  activityActionSentence,
  activityCause,
  activityLines,
  foldActivity,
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
  const lines = activityLines(activity, t, fieldLabel, bundle.refs, i18n.language);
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
    <li data-slot='record-activity-run'>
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

/** One person repeating one action in a burst, folded into one line that opens to its rows. */
function RepeatRun({
  items,
}: {
  readonly items: readonly RecordActivity[];
}): ReactElement {
  const { t } = useTranslation();
  const first = items[0];
  const system = first.actor.type === 'system';
  return (
    <li data-slot='record-activity-repeat'>
      <Collapsible>
        <div className='flex min-w-0 gap-3'>
          {system ? null : (
            <PersonAvatar
              id={first.actor.id ?? first.id}
              name={first.actor.name ?? undefined}
              size={24}
              decorative
            />
          )}
          <CollapsibleTrigger className='flex min-h-6 min-w-0 items-start gap-1 rounded-md text-left text-sm outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 [&[data-panel-open]>svg]:rotate-90'>
            <ChevronRight
              className='mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform'
              aria-hidden
            />
            <span className='min-w-0 break-words'>
              <span className='font-medium'>{activityActor(first, t)}</span>{' '}
              {activityActionSentence(first.action, t)}{' '}
              <span className='text-muted-foreground'>
                {t('recordPage.log.repeated', { count: items.length })}
              </span>
            </span>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent>
          <ul className='mt-3 grid gap-3 pl-9'>
            {items.map((item) => (
              <ActivityRow key={item.id} activity={item} />
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

/** The address keys of the Nhật ký filters, kept by a shared link. */
type LogParam = 'logFrom' | 'logTo' | 'logKind' | 'logActor';
/** The kinds the server filters by: the first part of the audit action. */
const LOG_KINDS = ['record', 'approval', 'work'] as const;

/** The start (or, with `end`, the last millisecond) of a `yyyy-mm-dd` day in local time, as ISO. */
function dayBoundary(day: string, end: boolean): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(day)) return undefined;
  const [year, month, date] = day.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const value = end
    ? new Date(year, month - 1, date, 23, 59, 59, 999)
    : new Date(year, month - 1, date);
  return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
}

/**
 * "Nhật ký" (components.md, "A record's change log is its own Nhật ký tab"; record-page.md): the last tab of every
 * record page, which `RecordPage` adds itself. What happened to the record, newest first, read from the audit trail
 * twenty rows at a time, filtered by time, kind (the first part of the action) and the person who did it, all in the
 * address. A field of an information group the viewer may not see reads "đã đổi …" without values; three or more
 * automatic steps in a row, and one person repeating one action in a burst, fold into one line. Unfiltered, it shows the
 * first page `RecordPage` read beside its bundle; the people for the filter are read once the tab is opened.
 */
export function RecordLogTab({
  type,
  recordId,
  first,
  refreshKey,
  open,
}: {
  readonly type: string;
  readonly recordId: string;
  /** The first page, read by `RecordPage` beside its bundle (`useFeedFirstPage`). */
  readonly first: FeedFirstPage<RecordActivity>;
  /** Change it to read the first page again, such as after a save or a step. */
  readonly refreshKey?: unknown;
  /** The tab is the one shown: only then are the people of the filter read. */
  readonly open: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  const path = `${recordPath(type, recordId)}/activity`;
  const fromDay = params.get('logFrom') ?? '';
  const toDay = params.get('logTo') ?? '';
  const kindParam = params.get('logKind');
  const kind = LOG_KINDS.find((item) => item === kindParam);
  const actor = params.get('logActor') ?? '';
  const query = useMemo(
    () => ({
      from: dayBoundary(fromDay, false),
      to: dayBoundary(toDay, true),
      kind,
      actorId: actor || undefined,
    }),
    [fromDay, toDay, kind, actor],
  );
  const filtered = Object.values(query).some(Boolean);
  const own = useFeedFirstPage<RecordActivity>(path, query, filtered);
  const feed = usePagedFeed<RecordActivity>(
    path,
    filtered ? own : first,
    refreshKey,
    filtered ? query : undefined,
  );
  const people = useListData<{ data: { id: string; name: string | null }[] }>(
    `${path}/actors`,
    { active: open, keepPreviousData: true },
  );
  const { items, next, loading } = feed;
  const set = (values: Partial<Record<LogParam, string>>) =>
    setParams(
      (current) => {
        const result = new URLSearchParams(current);
        for (const [key, value] of Object.entries(values))
          if (value) result.set(key, value);
          else result.delete(key);
        return result;
      },
      { replace: true },
    );
  const actorItems = [
    { value: 'all', label: t('recordPage.log.anyActor') },
    ...(people.data?.data ?? []).map((person) => ({
      value: person.id,
      label: person.name ?? person.id,
    })),
    // A person in the address who is not among the choices (a shared link) still reads by id.
    ...(actor && !people.data?.data.some((person) => person.id === actor)
      ? [{ value: actor, label: actor }]
      : []),
  ];
  const kindItems = [
    { value: 'all', label: t('recordPage.log.anyKind') },
    ...LOG_KINDS.map((value) => ({
      value,
      label: t(`recordPage.log.kinds.${value}`),
    })),
  ];

  return (
    <section
      aria-label={t('recordPage.log.tab')}
      data-slot='record-activity'
      className='grid gap-4'
    >
      <div
        data-slot='record-log-filters'
        className='flex flex-wrap items-center gap-2'
      >
        <DateRangeField
          className='w-full @xl/record:w-56'
          label={t('recordPage.log.range')}
          from={fromDay}
          to={toDay}
          presets={presets}
          onChange={(start, end) => set({ logFrom: start, logTo: end })}
        />
        <Select
          items={kindItems}
          value={kind ?? 'all'}
          onValueChange={(value) =>
            set({ logKind: value && value !== 'all' ? String(value) : '' })
          }
        >
          <SelectTrigger
            aria-label={t('recordPage.log.kind')}
            className='min-w-0 flex-1 @xl/record:w-44 @xl/record:flex-none'
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {kindItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={actorItems}
          value={actor || 'all'}
          onValueChange={(value) =>
            set({ logActor: value && value !== 'all' ? String(value) : '' })
          }
        >
          <SelectTrigger
            aria-label={t('recordPage.log.actor')}
            className='min-w-0 flex-1 @xl/record:w-52 @xl/record:flex-none'
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {actorItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {filtered ? (
          <Button
            variant='ghost'
            onClick={() =>
              set({ logFrom: '', logTo: '', logKind: '', logActor: '' })
            }
          >
            {t('recordPage.log.clear')}
          </Button>
        ) : null}
      </div>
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
          {filtered
            ? t('recordPage.log.noMatch')
            : t('recordPage.activity.empty')}
        </p>
      ) : (
        <ul className='grid gap-3'>
          {foldActivity(items).map((entry) =>
            entry.kind === 'row' ? (
              <ActivityRow key={entry.item.id} activity={entry.item} />
            ) : entry.kind === 'run' ? (
              <SystemRun key={entry.items[0].id} items={entry.items} />
            ) : (
              <RepeatRun key={entry.items[0].id} items={entry.items} />
            ),
          )}
        </ul>
      )}
      {next ? (
        <Button
          variant='outline'
          className='w-full'
          disabled={loading}
          onClick={() => void feed.loadMore()}
        >
          {t('recordPage.activity.more')}
        </Button>
      ) : null}
    </section>
  );
}
