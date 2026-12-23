import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { ListFilter } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { DataTable, usePeriodPresets } from '#components/data-table';
import { DateRangeField } from '#components/date-range-panel';
import { PHONE_QUERY, useMediaQuery } from '#components/list-detail/layout';
import { PersonAvatar } from '#components/person-avatar';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';

import { ActivityContent } from './activity-content.js';
import { activityTag, upper } from './activity-tag.js';
import { stamp } from './comment-time.js';
import { FeedChips } from './feed-chips.js';
import {
  activityActor,
  recordPath,
  type ActivityPage,
  type RecordActivity,
} from './model.js';
import { useFillHeight } from './use-fill-height.js';
import {
  useFeedFirstPage,
  usePagedFeed,
  type FeedFirstPage,
} from './use-paged-feed.js';

/** The address keys of the Nhật ký filters, kept by a shared link. */
type LogParam = 'logFrom' | 'logTo' | 'logKind' | 'logActor';
/** The chips the server filters by (`ACTIVITY_KINDS`). */
const LOG_KINDS = ['edit', 'document', 'status'] as const;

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

function Actor({
  activity,
}: {
  readonly activity: RecordActivity;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='flex min-w-0 items-center gap-2 font-semibold'>
      {activity.actor.type === 'system' ? null : (
        <PersonAvatar
          id={activity.actor.id ?? activity.id}
          name={activity.actor.name ?? undefined}
          size={32}
          decorative
        />
      )}
      <span className='min-w-0 break-words'>{activityActor(activity, t)}</span>
    </span>
  );
}

function Tag({
  activity,
}: {
  readonly activity: RecordActivity;
}): ReactElement {
  const { t } = useTranslation();
  const tag = activityTag(activity);
  return (
    <ToneChip tone={tag.tone}>{t(`recordPage.log.tags.${tag.key}`)}</ToneChip>
  );
}

/**
 * "Nhật ký" (components.md, "A record's change log is its own Nhật ký tab"; de-bai-binh-luan-nhat-ky.md, owner
 * 2026-12-22): the last tab of every record page. A table of when, who, what kind and what happened, newest first, more
 * read on scrolling down; chips with the server's counts, the person and the dates, all kept in the address. Unfiltered,
 * it shows the first page `RecordPage` read beside its bundle.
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
  const { t, i18n } = useTranslation();
  const [moreFilters, setMoreFilters] = useState(false);
  // A phone shows three chips; "Trạng thái" goes with the person and the dates behind the filter button.
  const phone = useMediaQuery(PHONE_QUERY);
  const rootRef = useRef<HTMLElement>(null);
  const height = useFillHeight(rootRef, open);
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
  const panel =
    moreFilters || Boolean(actor || fromDay || toDay) || kind === 'status';
  const own = useFeedFirstPage<RecordActivity>(path, query, filtered);
  const shown = filtered ? own : first;
  const feed = usePagedFeed<RecordActivity>(
    path,
    shown,
    refreshKey,
    filtered ? query : undefined,
  );
  const people = useListData<{ data: { id: string; name: string | null }[] }>(
    `${path}/actors`,
    { active: open, keepPreviousData: true },
  );
  const { items, next, loading, loadMore } = feed;
  const page: ActivityPage | undefined = shown.data?.data;
  const titles = page?.titles;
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
      label: person.name ?? t('recordPage.activity.someone'),
    })),
    // A person in the address who is not among the choices (a shared link).
    ...(actor && !people.data?.data.some((person) => person.id === actor)
      ? [{ value: actor, label: t('recordPage.activity.someone') }]
      : []),
  ];

  // Scrolling to the end reads the next rows; the button stays for the keyboard and where there is no observer.
  const endRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef(loadMore);
  useEffect(() => {
    moreRef.current = loadMore;
  });
  useEffect(() => {
    const end = endRef.current;
    if (
      !open ||
      !next ||
      loading ||
      !end ||
      feed.moreFailed ||
      typeof IntersectionObserver === 'undefined'
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        observer.disconnect();
        void moreRef.current();
      },
      { rootMargin: '0px 0px 200px 0px' },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [open, next, loading, feed.moreFailed]);

  const columns: ColumnDef<RecordActivity>[] = [
    {
      id: 'when',
      header: t('recordPage.log.columns.when'),
      enableSorting: false,
      meta: {
        label: t('recordPage.log.columns.when'),
        plain: true,
        minWidth: 120,
      },
      cell: ({ row }) => (
        <time
          dateTime={row.original.occurredAt}
          title={new Date(row.original.occurredAt).toLocaleString(
            i18n.language,
          )}
          className='whitespace-nowrap'
        >
          {upper(stamp(row.original.occurredAt, t, i18n.language))}
        </time>
      ),
    },
    {
      id: 'actor',
      header: t('recordPage.log.columns.actor'),
      enableSorting: false,
      meta: { label: t('recordPage.log.columns.actor'), minWidth: 144 },
      cell: ({ row }) => <Actor activity={row.original} />,
    },
    {
      id: 'work',
      header: t('recordPage.log.columns.work'),
      enableSorting: false,
      meta: { label: t('recordPage.log.columns.work'), minWidth: 96 },
      cell: ({ row }) => <Tag activity={row.original} />,
    },
    {
      id: 'content',
      header: t('recordPage.log.columns.content'),
      enableSorting: false,
      meta: {
        label: t('recordPage.log.columns.content'),
        wrap: true,
        minWidth: 200,
      },
      cell: ({ row }) => (
        <div className='min-w-0 break-words whitespace-normal'>
          <ActivityContent activity={row.original} titles={titles} />
        </div>
      ),
    },
  ];

  return (
    <section
      ref={rootRef}
      aria-label={t('recordPage.log.tab')}
      data-slot='record-activity'
      className='flex min-w-0 flex-col gap-3'
      style={!phone && height ? { height } : undefined}
    >
      <div
        data-slot='record-log-filters'
        className='flex flex-wrap items-center justify-between gap-2'
      >
        <div className='flex w-full min-w-0 items-center gap-2 sm:w-auto'>
          <FeedChips
            label={t('recordPage.log.kind')}
            value={kind ?? 'all'}
            chips={(['all', ...LOG_KINDS] as const)
              .filter((key) => !phone || key !== 'status')
              .map((key) => ({
                key,
                label: t(`recordPage.log.kinds.${key}`),
                count: page?.counts?.[key],
              }))}
            onChange={(key) => set({ logKind: key === 'all' ? '' : key })}
          />
          {/* A phone keeps person and dates behind one button (mock xem-binh-luan-dt); a chosen one stays in sight. */}
          <Button
            variant='outline'
            size='icon'
            className='size-11 shrink-0 md:hidden'
            aria-label={t('recordPage.log.more')}
            aria-expanded={moreFilters}
            onClick={() => setMoreFilters(!moreFilters)}
          >
            <ListFilter aria-hidden />
          </Button>
        </div>
        <div
          className={cn(
            'w-full min-w-0 flex-wrap items-center gap-2 md:flex md:w-auto',
            panel ? 'flex' : 'hidden',
          )}
        >
          {phone ? (
            <Button
              variant={kind === 'status' ? 'secondary' : 'outline'}
              className='min-h-11'
              aria-pressed={kind === 'status'}
              onClick={() =>
                set({ logKind: kind === 'status' ? '' : 'status' })
              }
            >
              {t('recordPage.log.kinds.status')}
            </Button>
          ) : null}
          <Select
            items={actorItems}
            value={actor || 'all'}
            onValueChange={(value) =>
              set({ logActor: value && value !== 'all' ? String(value) : '' })
            }
          >
            <SelectTrigger
              aria-label={t('recordPage.log.actor')}
              className='min-w-0 flex-1 sm:w-48 sm:flex-none pointer-coarse:min-h-11'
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
          <DateRangeField
            className='min-w-0 flex-1 sm:w-52 sm:flex-none'
            label={t('recordPage.log.range')}
            from={fromDay}
            to={toDay}
            presets={presets}
            onChange={(start, end) => set({ logFrom: start, logTo: end })}
          />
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
      </div>
      {items === null && feed.failed ? (
        <div role='alert' className='flex flex-wrap items-center gap-3 text-sm'>
          <span className='text-muted-foreground'>
            {t('recordPage.activity.loadFailed')}
          </span>
          <Button variant='outline' size='sm' onClick={feed.retry}>
            {t('recordPage.retry')}
          </Button>
        </div>
      ) : (
        // The table is the box that fills the pane (mock xem-nhat-ky): a 40px head that stays and rows of 48px or
        // more. A finger's 44px column gear gets a 44px head to stand in.
        <div
          data-slot='record-log-box'
          className={cn(
            'min-w-0 md:min-h-0 md:flex-1 md:overflow-auto md:rounded-xl md:border',
            'md:[&_[data-slot=table-container]]:overflow-visible md:[&_[data-slot=table-container]]:border-0!',
            'md:[&_[data-slot=table-header]]:sticky md:[&_[data-slot=table-header]]:top-0 md:[&_[data-slot=table-header]]:z-10',
            'md:[&_[data-slot=table-head]]:h-[40px]! md:[&_[data-slot=data-table-filler]]:h-[40px]!',
            'md:pointer-coarse:[&_[data-slot=table-head]]:h-[44px]! md:pointer-coarse:[&_[data-slot=data-table-filler]]:h-[44px]!',
            'md:[&_[data-slot=table-body]_[data-slot=table-row]]:h-[48px]!',
          )}
        >
          <DataTable
            tableId='record.log'
            tableLabel={t('recordPage.log.tab')}
            columns={columns}
            data={items ?? []}
            getRowId={(row) => row.id}
            pagination={false}
            loading={items === null}
            emptyMessage={
              filtered
                ? t('recordPage.log.noMatch')
                : t('recordPage.activity.empty')
            }
            renderCard={(row) => (
              <div
                className='grid min-w-0 gap-2 rounded-xl border p-3'
                data-slot='record-activity-row'
              >
                <div className='flex min-w-0 flex-wrap items-center gap-2'>
                  <Tag activity={row.original} />
                  <Actor activity={row.original} />
                  <time
                    dateTime={row.original.occurredAt}
                    className='ml-auto text-xs text-muted-foreground'
                  >
                    {upper(stamp(row.original.occurredAt, t, i18n.language))}
                  </time>
                </div>
                <div className='text-sm'>
                  <ActivityContent activity={row.original} titles={titles} />
                </div>
              </div>
            )}
          />
          <div ref={endRef} />
          {next ? (
            <Button
              variant='outline'
              className='w-full pointer-coarse:min-h-11 max-md:mt-3 md:rounded-none md:border-x-0 md:border-b-0'
              disabled={loading}
              onClick={() => void loadMore()}
            >
              {t('recordPage.activity.more')}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
