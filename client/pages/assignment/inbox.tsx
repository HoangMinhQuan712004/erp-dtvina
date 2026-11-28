import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeftIcon,
  ArrowRightLeft,
  ChevronDown,
  ClipboardList,
  Hand,
  RotateCcw,
  Scissors,
  UserRoundCheck,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { SplitDialog, WorkPanel } from '#components/assignment/work-panel';
import { DispatchDialog } from '#components/assignment/dispatch-dialog';
import {
  hoursLeft,
  itemPath,
  workRefusal,
  workTitleParts,
  WORK_VIEWS,
  type WorkDetail,
  type WorkItem,
  type WorkQueueUnit,
  type WorkView,
  useRefreshWork,
} from '#components/assignment/model';
import { documentTypeTone } from '#components/command-palette-model';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Skeleton } from '#components/ui/skeleton';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import type { InboxCollectionInput } from '#extensions/nocobase-inbox/model';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  useSubmissions,
} from '#hooks/use-submissions';
import { cn } from '#lib/utils';

function cardClass(selected: boolean): string {
  return cn(
    'relative flex w-full min-w-0 items-start gap-3 rounded-lg border p-3 text-left transition-colors',
    'hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring',
    selected ? 'border-primary bg-hover' : 'border-transparent',
  );
}

/** The deadline in words: "còn 3 giờ", "quá 2 giờ"; late in the destructive colour with the word, never colour alone. */
function Due({ item }: { readonly item: WorkItem }): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (!item.dueAt || (item.status !== 'queued' && item.status !== 'assigned'))
    return null;
  const hours = hoursLeft(item.dueAt);
  return (
    <time
      dateTime={item.dueAt}
      title={new Date(item.dueAt).toLocaleString(i18n.language)}
      className={cn(
        'tabular-nums',
        item.overdue ? 'font-medium text-destructive' : 'text-muted-foreground',
      )}
    >
      {item.overdue
        ? t('assignment.dueLate', { count: Math.max(1, -hours) })
        : t('assignment.dueIn', { count: Math.max(1, hours) })}
    </time>
  );
}

/** One work item as a card: "Lập B từ A-001", the unit that gave it, the lines when split, the deadline. */
export function WorkCard({
  item,
  selected,
  onSelect,
}: {
  readonly item: WorkItem;
  readonly selected: boolean;
  readonly onSelect: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { target, source } = workTitleParts(item, t);
  const open = item.status === 'assigned' || item.status === 'queued';
  return (
    <button
      type='button'
      className={cardClass(selected)}
      aria-current={selected ? 'true' : undefined}
      onClick={onSelect}
    >
      <IconTile
        icon={ClipboardList}
        tone={documentTypeTone(item.target.type, item.target.tone)}
        size={32}
      />
      <span className='grid min-w-0 flex-1 gap-1'>
        <span className='flex min-w-0 items-baseline gap-2'>
          <span
            className={cn(
              'min-w-0 flex-1 text-sm break-words',
              open ? 'font-semibold' : 'font-medium',
            )}
          >
            {t('assignment.make', { target, source })}
          </span>
          <time
            className='shrink-0 text-xs text-muted-foreground tabular-nums'
            dateTime={item.doneAt ?? item.assignedAt ?? item.arrivedAt}
          >
            {relativeTime(
              item.doneAt ??
                item.cancelledAt ??
                item.assignedAt ??
                item.arrivedAt,
              i18n.language,
            )}
          </time>
        </span>
        <span className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground'>
          {item.unit ? (
            <span className='min-w-0 break-words'>
              {t('assignment.inbox.fromUnit', { unit: item.unit.title })}
            </span>
          ) : null}
          {item.lineIds ? (
            <span>
              {t('assignment.linesCount', { count: item.lineIds.length })}
            </span>
          ) : null}
          <Due item={item} />
        </span>
        {!open ? (
          <span>
            <StatusBadge tone='neutral' size='sm'>
              {t(`assignment.status.${item.status}`)}
            </StatusBadge>
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** The work assigned to me, at the top of the Inbox beside the approvals, counted as what waits. */
export function WorkFeedList({
  items,
  selectedId,
  onSelect,
}: {
  readonly items: readonly WorkItem[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section aria-labelledby='work-feed-heading' className='space-y-1'>
      <h2
        id='work-feed-heading'
        className='flex items-center gap-2 text-xs font-medium tracking-wider text-muted-foreground uppercase'
      >
        {t('assignment.inbox.mineTitle')}
        <span className='tabular-nums'>{items.length}</span>
      </h2>
      <ul
        aria-label={t('assignment.inbox.mineTitle')}
        className='-mx-[calc(--spacing(3)+1px)] space-y-0.5'
      >
        {items.map((item) => (
          <li key={item.id}>
            <WorkCard
              item={item}
              selected={item.id === selectedId}
              onSelect={() => onSelect(item.id)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function BackHeader({ onBack }: { readonly onBack: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='flex items-center gap-2 lg:hidden'>
      <Button
        variant='ghost'
        size='icon'
        className='-ml-1.5 size-11'
        aria-label={t('assignment.inbox.back')}
        onClick={onBack}
      >
        <ArrowLeftIcon />
      </Button>
      <span className='text-sm text-muted-foreground'>
        {t('assignment.inbox.kind')}
      </span>
    </div>
  );
}

export function WorkDetailPane({
  id,
  onBack,
}: {
  readonly id: string | null;
  readonly onBack: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const refresh = useRefreshWork();
  if (!id)
    return (
      <div className='grid h-full place-items-center p-6'>
        <EmptyState
          icon={ClipboardList}
          tone='teal'
          title={t('assignment.inbox.pickTitle')}
          description={t('assignment.inbox.pickDescription')}
        />
      </div>
    );
  return (
    <WorkPanel
      key={id}
      itemId={id}
      header={<BackHeader onBack={onBack} />}
      onChanged={refresh}
    />
  );
}

/** The Phân việc view's list: three ways to look; Hàng chờ is a table with a unit filter and actions on the rows picked. */
export function WorkViewList({
  input,
  view,
  items,
  units,
  loaded,
  failed,
  onRetry,
  more,
  onMore,
}: {
  readonly input: InboxCollectionInput;
  readonly view: WorkView;
  readonly items: readonly WorkItem[];
  readonly units: readonly WorkQueueUnit[];
  readonly loaded: boolean;
  readonly failed: boolean;
  readonly onRetry: () => void;
  readonly more: boolean;
  readonly onMore: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { params, onParams } = input;
  const selected = params.get('workEntry');
  // Hàng chờ only for whoever has a queue: a dispatcher, or a member of a shared queue (assignment.md).
  const views = WORK_VIEWS.filter((name) => name !== 'queue' || units.length);
  return (
    <div className='grid gap-3'>
      <div
        role='tablist'
        aria-label={t('assignment.inbox.views')}
        className={cn(
          'grid gap-1 rounded-lg bg-muted p-1',
          views.length === 3 ? 'grid-cols-3' : 'grid-cols-2',
        )}
      >
        {views.map((name) => (
          <button
            key={name}
            type='button'
            role='tab'
            aria-selected={view === name}
            className={cn(
              'min-h-9 rounded-md px-2 text-sm font-medium break-words transition-colors pointer-coarse:min-h-11',
              view === name
                ? 'bg-background'
                : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() => {
              const next = new URLSearchParams(params);
              if (name === 'mine') next.delete('workView');
              else next.set('workView', name);
              next.delete('workUnit');
              onParams(next);
            }}
          >
            {t(`assignment.inbox.view.${name}`)}
          </button>
        ))}
      </div>
      {failed && !items.length ? (
        <div
          role='alert'
          className='flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm'
        >
          <span className='min-w-0 flex-1'>{t('assignment.inbox.failed')}</span>
          <Button
            variant='outline'
            size='sm'
            className='pointer-coarse:min-h-11'
            onClick={onRetry}
          >
            <RotateCcw aria-hidden />
            {t('assignment.retry')}
          </Button>
        </div>
      ) : view === 'queue' ? (
        <QueueTable input={input} items={items} units={units} loaded={loaded} />
      ) : !loaded ? (
        <div className='grid gap-2' aria-busy='true'>
          <Skeleton className='h-20 w-full' />
          <Skeleton className='h-20 w-full' />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          tone='teal'
          title={t(`assignment.inbox.empty.${view}.title`)}
          description={t(`assignment.inbox.empty.${view}.description`)}
        />
      ) : (
        <ul
          className='-mx-[calc(--spacing(3)+1px)] space-y-0.5'
          aria-label={t(`assignment.inbox.view.${view}`)}
        >
          {items.map((item) => (
            <li key={item.id}>
              <WorkCard
                item={item}
                selected={selected === item.id}
                onSelect={() => input.onSelect(item.id)}
              />
            </li>
          ))}
        </ul>
      )}
      {more ? (
        <Button
          variant='outline'
          className='pointer-coarse:min-h-11'
          onClick={onMore}
        >
          {t('assignment.inbox.more')}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Hàng chờ (assignment.md, "Tab Hàng chờ"): the work waiting in the queues I dispatch or share, newest first. The
 * Inbox's list column is 26rem wide, so the five columns of the design (source, work, unit, arrived, dispatch
 * deadline) sit in three: the pick, the work with its source and unit, and when it came with its deadline. Picking
 * rows opens the actions bar ("Chia cho…", "Tự làm"); a shared queue's row has its own "Nhận".
 */
function QueueTable({
  input,
  items,
  units,
  loaded,
}: {
  readonly input: InboxCollectionInput;
  readonly items: readonly WorkItem[];
  readonly units: readonly WorkQueueUnit[];
  readonly loaded: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const refresh = useRefreshWork();
  const { params, onParams } = input;
  const unit = params.get('workUnit');
  const selectedEntry = params.get('workEntry');
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [dispatching, setDispatching] = useState(false);
  // "Tách dòng" reads the item's lines first, then opens the dialog with them.
  const [splitting, setSplitting] = useState<WorkDetail | null>(null);
  const [busy, setBusy] = useState(false);
  // One operation key per click, reused by its retries: a retried work action runs once (submission.md; assignment.md).
  // Kept per set of rows and their `updatedAt`: a lost answer on one row never holds back another, and once a row
  // changed (the list reloads), the outcome of the earlier action on it is known.
  const submissions = useSubmissions();
  const dispatchUnits = new Set(
    units.filter((entry) => entry.role === 'dispatch').map((entry) => entry.id),
  );
  const present = picked.filter((id) => items.some((item) => item.id === id));
  const pickedItems = items.filter((item) => present.includes(item.id));
  // One "Chia cho…" gives to one unit's people, so the picked rows must wait in the same unit, which I dispatch.
  const pickedUnits = [
    ...new Set(pickedItems.map((item) => item.unit?.id ?? '')),
  ];
  const sameUnit =
    pickedUnits.length === 1 && dispatchUnits.has(pickedUnits[0] ?? '');
  const changed = () => {
    setPicked([]);
    refresh();
  };
  async function post(
    ids: readonly string[],
    path: string,
    json: Record<string, unknown>,
    done: string,
  ): Promise<boolean> {
    setBusy(true);
    const target = [...ids].sort().join(',');
    const stamp = [...ids]
      .sort()
      .map((id) => items.find((item) => item.id === id)?.updatedAt ?? '')
      .join(',');
    try {
      const sent = await submissions.run(
        target,
        stamp,
        { path, json },
        (key, signal) =>
          api
            .request({
              path,
              method: 'POST',
              json,
              headers: { 'Idempotency-Key': key },
              signal,
            })
            .then(() => true),
      );
      if (!sent) return false;
      toaster.show({ type: 'success', title: t(done) });
      changed();
      return true;
    } catch (error) {
      const refusal = workRefusal(error);
      toaster.show({
        type: 'error',
        title: t(
          isPendingSubmission(error) ? PENDING_SUBMISSION_MESSAGE : refusal.key,
        ),
      });
      if (refusal.reason === 'ITEM_TAKEN' || refusal.reason === 'ITEM_NOT_OPEN')
        changed();
      return false;
    } finally {
      setBusy(false);
    }
  }
  // One row picked, of a step the module lets split, in a queue I dispatch.
  const splittable =
    pickedItems.length === 1 &&
    pickedItems[0].splitLines &&
    (pickedItems[0].lineIds?.length ?? 2) > 1 &&
    dispatchUnits.has(pickedItems[0].unit?.id ?? '');
  async function openSplit(item: WorkItem) {
    setBusy(true);
    try {
      const reply = await api.request<{ data: WorkDetail }>({
        path: itemPath(item.id),
      });
      if (reply.data.actions.split) setSplitting(reply.data);
      else
        toaster.show({
          type: 'error',
          title: t('assignment.errors.LINES_INVALID'),
        });
    } catch (error) {
      toaster.show({ type: 'error', title: t(workRefusal(error).key) });
    } finally {
      setBusy(false);
    }
  }
  const all = items.length > 0 && present.length === items.length;
  return (
    <div className='grid gap-2'>
      {units.length > 1 ? (
        <Select
          value={unit ?? 'all'}
          onValueChange={(value) => {
            const next = new URLSearchParams(params);
            if (!value || value === 'all') next.delete('workUnit');
            else next.set('workUnit', String(value));
            setPicked([]);
            onParams(next);
          }}
        >
          <SelectTrigger
            className='w-full pointer-coarse:min-h-11'
            aria-label={t('assignment.queue.unitFilter')}
          >
            <SelectValue>
              {(value: string) =>
                value === 'all'
                  ? t('assignment.queue.allUnits')
                  : (units.find((entry) => entry.id === value)?.title ?? value)
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value='all'>
              {t('assignment.queue.allUnits')}
            </SelectItem>
            {units.map((entry) => (
              <SelectItem key={entry.id} value={entry.id}>
                {entry.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
      {present.length ? (
        <div
          role='toolbar'
          aria-label={t('assignment.queue.selection')}
          className='flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2'
        >
          <span className='min-w-0 flex-1 text-sm tabular-nums'>
            {t('assignment.queue.picked', { count: present.length })}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size='sm'
                  className='pointer-coarse:min-h-11'
                  disabled={busy}
                />
              }
            >
              {t('assignment.queue.actions')}
              <ChevronDown aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuItem
                disabled={!sameUnit}
                className='pointer-coarse:min-h-11'
                onClick={() => setDispatching(true)}
              >
                <ArrowRightLeft aria-hidden />
                {t('assignment.actions.dispatch')}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={
                  !pickedItems.every((item) =>
                    dispatchUnits.has(item.unit?.id ?? ''),
                  )
                }
                className='pointer-coarse:min-h-11'
                onClick={() =>
                  void post(
                    present,
                    'work/items/selfAssign',
                    { itemIds: present },
                    'assignment.done.selfAssign',
                  )
                }
              >
                <UserRoundCheck aria-hidden />
                {t('assignment.actions.selfAssign')}
              </DropdownMenuItem>
              {pickedItems.some((item) => item.splitLines) ? (
                <DropdownMenuItem
                  disabled={!splittable}
                  className='pointer-coarse:min-h-11'
                  onClick={() => void openSplit(pickedItems[0])}
                >
                  <Scissors aria-hidden />
                  {t('assignment.actions.split')}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
          {!sameUnit && present.length > 1 ? (
            <p className='basis-full text-xs text-muted-foreground'>
              {t('assignment.queue.oneUnit')}
            </p>
          ) : null}
        </div>
      ) : null}
      {!loaded ? (
        <div className='grid gap-2' aria-busy='true'>
          <Skeleton className='h-14 w-full' />
          <Skeleton className='h-14 w-full' />
          <Skeleton className='h-14 w-full' />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          tone='teal'
          title={t('assignment.inbox.empty.queue.title')}
          description={t('assignment.inbox.empty.queue.description')}
        />
      ) : (
        <table
          data-column-lines
          className='w-full table-fixed border-separate border-spacing-0 text-sm'
        >
          <caption className='sr-only'>
            {t('assignment.inbox.view.queue')}
          </caption>
          <thead>
            <tr className='text-left text-xs text-muted-foreground'>
              <th scope='col' className='w-11 border-b py-1.5 ps-1 font-medium'>
                <Checkbox
                  checked={all}
                  indeterminate={!all && present.length > 0}
                  aria-label={t('assignment.queue.pickAll')}
                  onCheckedChange={(next) =>
                    setPicked(next ? items.map((item) => item.id) : [])
                  }
                />
              </th>
              <th scope='col' className='border-b px-2 py-1.5 font-medium'>
                {t('assignment.queue.columns.work')}
              </th>
              <th
                scope='col'
                className='w-28 border-b py-1.5 ps-2 pe-1 text-right font-medium'
              >
                {t('assignment.queue.columns.due')}
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const { target, source } = workTitleParts(item, t);
              const checked = present.includes(item.id);
              const pool = item.queueKind === 'pool';
              return (
                <tr
                  key={item.id}
                  aria-selected={selectedEntry === item.id}
                  className={cn(
                    'align-top',
                    selectedEntry === item.id ? 'bg-hover' : 'hover:bg-hover',
                  )}
                >
                  <td className='border-b py-2 ps-1'>
                    {/* A row of a shared queue is claimed, not dispatched, unless I also dispatch the unit. */}
                    {!pool || dispatchUnits.has(item.unit?.id ?? '') ? (
                      <Checkbox
                        checked={checked}
                        className='pointer-coarse:size-6'
                        aria-label={t('assignment.queue.pick', {
                          target,
                          source,
                        })}
                        onCheckedChange={(next) =>
                          setPicked((current) =>
                            next
                              ? [...current, item.id]
                              : current.filter((value) => value !== item.id),
                          )
                        }
                      />
                    ) : null}
                  </td>
                  <td className='min-w-0 border-b px-2 py-2'>
                    <button
                      type='button'
                      className='grid w-full min-w-0 gap-0.5 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11'
                      onClick={() => input.onSelect(item.id)}
                    >
                      <span className='font-medium break-words'>
                        {t('assignment.make', { target, source })}
                      </span>
                      <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
                        {item.unit ? (
                          <span className='break-words'>{item.unit.title}</span>
                        ) : null}
                        {item.lineIds ? (
                          <span>
                            {t('assignment.linesCount', {
                              count: item.lineIds.length,
                            })}
                          </span>
                        ) : null}
                        {item.note ? (
                          <span>{t('assignment.queue.returned')}</span>
                        ) : null}
                      </span>
                    </button>
                    {pool ? (
                      <Button
                        size='sm'
                        variant='outline'
                        className='mt-1.5 pointer-coarse:min-h-11'
                        disabled={busy}
                        onClick={() =>
                          void post(
                            [item.id],
                            `work/items/${encodeURIComponent(item.id)}/claim`,
                            {},
                            'assignment.done.claim',
                          )
                        }
                      >
                        <Hand aria-hidden />
                        {t('assignment.actions.claim')}
                      </Button>
                    ) : null}
                  </td>
                  <td className='border-b py-2 ps-2 pe-1 text-right text-xs'>
                    <span className='grid justify-items-end gap-0.5'>
                      <time
                        dateTime={item.arrivedAt}
                        title={new Date(item.arrivedAt).toLocaleString(
                          i18n.language,
                        )}
                        className='text-muted-foreground tabular-nums'
                      >
                        {relativeTime(item.arrivedAt, i18n.language)}
                      </time>
                      <Due item={item} />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {splitting ? (
        <SplitDialog
          open
          onOpenChange={(open) => {
            if (!open) setSplitting(null);
          }}
          lines={splitting.lines}
          busy={busy}
          onSubmit={async (lineIds) => {
            if (
              await post(
                [splitting.id],
                `${itemPath(splitting.id)}/split`,
                { lineIds },
                'assignment.done.split',
              )
            )
              setSplitting(null);
          }}
        />
      ) : null}
      {sameUnit && pickedUnits[0] ? (
        <DispatchDialog
          open={dispatching}
          onOpenChange={setDispatching}
          unitId={pickedUnits[0]}
          itemIds={present}
          onDone={changed}
        />
      ) : null}
    </div>
  );
}
