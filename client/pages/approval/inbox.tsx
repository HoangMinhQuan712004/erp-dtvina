import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowLeftIcon,
  ClipboardCheck,
  Inbox,
  ListChecks,
  RotateCcw,
  UserRoundCheck,
} from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { ApprovalProgress } from '#components/approval/approval-progress';
import {
  isOverdue,
  personName,
  runDocumentStatus,
  runStatusKey,
  taskStatusKey,
  tasksPath,
  taskTone,
  type SubmittedItem,
  type TaskPage,
  type TaskItem,
} from '#components/approval/model';
import { ApprovalTaskPanel } from '#components/approval/task-panel';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { documentTypeTone } from '#components/command-palette-model';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import type { InboxCollectionInput } from '#extensions/nocobase-inbox/model';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';

import { DelegationDialog, DelegationList } from './delegations.js';
import {
  readSelection,
  useRefreshApprovals,
  VIEWS,
  type View,
} from './inbox-model.js';

function cardClass(selected: boolean, waiting: boolean): string {
  return cn(
    'relative flex w-full min-w-0 items-start gap-3 rounded-lg border p-3 text-left transition-colors',
    'hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring',
    selected
      ? 'border-primary bg-hover'
      : waiting
        ? 'border-amber-500/60'
        : 'border-transparent',
  );
}

/** One approval task as a card: the document, the level, who sent it, and when it is due. */
export function TaskCard({
  item,
  selected,
  onSelect,
}: {
  readonly item: TaskItem;
  readonly selected: boolean;
  readonly onSelect: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const waiting = item.status === 'pending';
  const overdue = waiting && (item.overdue || isOverdue(item.dueAt));
  return (
    <button
      type='button'
      className={cardClass(selected, waiting)}
      aria-current={selected ? 'true' : undefined}
      onClick={onSelect}
    >
      <IconTile
        icon={ClipboardCheck}
        tone={documentTypeTone(item.type)}
        size={32}
      />
      <span className='grid min-w-0 flex-1 gap-1'>
        <span className='flex min-w-0 items-baseline gap-2'>
          <span
            className={cn(
              'min-w-0 flex-1 text-sm break-words',
              waiting ? 'font-semibold' : 'font-medium',
            )}
          >
            {t(item.typeTitle, { defaultValue: item.type })} {item.number ?? ''}
          </span>
          <time
            className='shrink-0 text-xs text-muted-foreground tabular-nums'
            dateTime={item.decidedAt ?? item.createdAt}
          >
            {relativeTime(item.decidedAt ?? item.createdAt, i18n.language)}
          </time>
        </span>
        <span className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground'>
          <span className='min-w-0 break-words'>
            {t('approval.inbox.from', {
              name: personName(item.submitter, t('approval.progress.someone')),
            })}
          </span>
          {item.level ? (
            <span className='min-w-0 break-words'>{item.level.title}</span>
          ) : null}
        </span>
        <span className='flex flex-wrap items-center gap-1.5'>
          <StatusBadge tone={taskTone(item.status)} size='sm'>
            {t(taskStatusKey(item.status))}
          </StatusBadge>
          {item.kind !== 'original' ? (
            <StatusBadge tone='info' size='sm'>
              {t(`approval.kinds.${item.kind}`, { defaultValue: item.kind })}
            </StatusBadge>
          ) : null}
          {overdue ? (
            <StatusBadge tone='danger' size='sm'>
              {t('approval.task.overdue')}
            </StatusBadge>
          ) : null}
          {item.delegatedFrom ? (
            <span className='text-xs text-muted-foreground'>
              {t('approval.progress.delegatedFrom', {
                name: personName(
                  item.delegatedFrom,
                  t('approval.progress.someone'),
                ),
              })}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

function RunCard({
  item,
  selected,
  onSelect,
}: {
  readonly item: SubmittedItem;
  readonly selected: boolean;
  readonly onSelect: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <button
      type='button'
      className={cardClass(selected, false)}
      aria-current={selected ? 'true' : undefined}
      onClick={onSelect}
    >
      <IconTile icon={Inbox} tone={documentTypeTone(item.type)} size={32} />
      <span className='grid min-w-0 flex-1 gap-1'>
        <span className='flex min-w-0 items-baseline gap-2'>
          <span className='min-w-0 flex-1 text-sm font-medium break-words'>
            {t(item.typeTitle, { defaultValue: item.type })} {item.number ?? ''}
          </span>
          <time
            className='shrink-0 text-xs text-muted-foreground tabular-nums'
            dateTime={item.submittedAt}
          >
            {relativeTime(item.submittedAt, i18n.language)}
          </time>
        </span>
        <span className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground'>
          <span>{t('approval.progress.roundN', { round: item.round })}</span>
          {item.level && item.status === 'running' ? (
            <span className='min-w-0 break-words'>
              {t('approval.inbox.atLevel', { title: item.level.title })}
            </span>
          ) : null}
        </span>
        <span>
          <StatusBadge status={runDocumentStatus(item.status)} size='sm'>
            {t(runStatusKey(item.status))}
          </StatusBadge>
        </span>
      </span>
    </button>
  );
}

/** The tasks waiting on me, first in the Inbox and counted as what waits. */
export function FeedList({
  items,
  selectedId,
  onSelect,
}: {
  readonly items: readonly TaskItem[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section aria-labelledby='approval-feed-heading' className='space-y-1'>
      <h2
        id='approval-feed-heading'
        className='flex items-center gap-2 text-xs font-medium tracking-wider text-muted-foreground uppercase'
      >
        {t('approval.inbox.waitingTitle')}
        <span className='tabular-nums'>{items.length}</span>
      </h2>
      <ul
        aria-label={t('approval.inbox.waitingTitle')}
        className='-mx-[calc(--spacing(3)+1px)] space-y-0.5'
      >
        {items.map((item) => (
          <li key={item.taskId}>
            <TaskCard
              item={item}
              selected={item.taskId === selectedId}
              onSelect={() => onSelect(item.taskId)}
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
        aria-label={t('approval.inbox.back')}
        onClick={onBack}
      >
        <ArrowLeftIcon />
      </Button>
      <span className='text-sm text-muted-foreground'>
        {t('approval.inbox.title')}
      </span>
    </div>
  );
}

export function FeedDetail({
  id,
  onBack,
}: {
  readonly id: string;
  readonly onBack: () => void;
}): ReactElement {
  const refresh = useRefreshApprovals();
  return (
    <ApprovalTaskPanel
      taskId={id}
      header={<BackHeader onBack={onBack} />}
      onDecided={refresh}
    />
  );
}

/** The Duyệt view's list: three ways to look, a type and overdue filter, and the person's delegations. */
export function ApprovalViewList({
  input,
  view,
  items,
  loaded,
  failed,
  onRetry,
  more,
  onMore,
}: {
  readonly input: InboxCollectionInput;
  readonly view: View;
  readonly items: readonly (TaskItem | SubmittedItem)[];
  readonly loaded: boolean;
  readonly failed: boolean;
  readonly onRetry: () => void;
  readonly more: boolean;
  readonly onMore: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [delegating, setDelegating] = useState(false);
  const [listing, setListing] = useState(false);
  const [revision, setRevision] = useState(0);
  const { params, onParams } = input;
  const overdue = params.get('approvalOverdue') === 'true';
  const type = params.get('approvalType');
  const selection = readSelection(params.get('approvalItem'));
  const types = [
    ...new Map(items.map((item) => [item.type, item.typeTitle])).entries(),
  ];
  const set = (name: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(name);
    else next.set(name, value);
    onParams(next);
  };
  return (
    <div className='grid gap-3'>
      <div
        role='tablist'
        aria-label={t('approval.inbox.views')}
        className='grid grid-cols-3 gap-1 rounded-lg bg-muted p-1'
      >
        {VIEWS.map((name) => (
          <button
            key={name}
            type='button'
            role='tab'
            aria-selected={view === name}
            className={cn(
              'min-h-11 rounded-md px-2 text-sm font-medium break-words transition-colors md:pointer-fine:min-h-9',
              view === name
                ? 'bg-background shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() => {
              const next = new URLSearchParams(params);
              if (name === 'pending') next.delete('approvalView');
              else next.set('approvalView', name);
              next.delete('approvalType');
              next.delete('approvalOverdue');
              onParams(next);
            }}
          >
            {t(`approval.inbox.view.${name}`)}
          </button>
        ))}
      </div>
      <div className='flex flex-wrap items-center gap-2'>
        {view !== 'submitted' ? (
          <label className='flex min-h-11 items-center gap-2 text-sm md:pointer-fine:min-h-9'>
            <Switch
              checked={overdue}
              onCheckedChange={(checked) =>
                set('approvalOverdue', checked ? 'true' : null)
              }
            />
            {t('approval.inbox.overdueOnly')}
          </label>
        ) : null}
        {types.length > 1 || type ? (
          <div className='flex flex-wrap gap-1'>
            {type ? (
              <Button
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={() => set('approvalType', null)}
              >
                {t('approval.inbox.allTypes')}
              </Button>
            ) : (
              types.map(([key, title]) => (
                <Button
                  key={key}
                  variant='outline'
                  size='sm'
                  className='pointer-coarse:min-h-11'
                  onClick={() => set('approvalType', key)}
                >
                  {t(title, { defaultValue: key })}
                </Button>
              ))
            )}
          </div>
        ) : null}
        <div className='ms-auto flex gap-2'>
          <Button
            variant='outline'
            size='sm'
            className='pointer-coarse:min-h-11'
            onClick={() => setListing(true)}
          >
            <UserRoundCheck aria-hidden />
            {t('approval.delegation.mine')}
          </Button>
        </div>
      </div>
      {failed && !items.length ? (
        <div
          role='alert'
          className='flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm'
        >
          <span className='min-w-0 flex-1'>{t('approval.inbox.failed')}</span>
          <Button
            variant='outline'
            size='sm'
            className='pointer-coarse:min-h-11'
            onClick={onRetry}
          >
            <RotateCcw aria-hidden />
            {t('approval.progress.retry')}
          </Button>
        </div>
      ) : !loaded ? (
        <div className='grid gap-2' aria-busy='true'>
          <Skeleton className='h-20 w-full' />
          <Skeleton className='h-20 w-full' />
        </div>
      ) : items.length === 0 ? (
        overdue || type ? (
          <EmptyState
            variant='filtered'
            icon={ListChecks}
            tone='lime'
            description={t('approval.inbox.noneFiltered')}
            onClearFilters={() => {
              const next = new URLSearchParams(params);
              next.delete('approvalType');
              next.delete('approvalOverdue');
              onParams(next);
            }}
          />
        ) : (
          <EmptyState
            icon={ListChecks}
            tone='lime'
            title={t(`approval.inbox.empty.${view}.title`)}
            description={t(`approval.inbox.empty.${view}.description`)}
          />
        )
      ) : (
        <ul
          className='-mx-[calc(--spacing(3)+1px)] space-y-0.5'
          aria-label={t(`approval.inbox.view.${view}`)}
        >
          {items.map((item) =>
            'taskId' in item ? (
              <li key={item.taskId}>
                <TaskCard
                  item={item}
                  selected={
                    selection?.kind === 'task' &&
                    selection.taskId === item.taskId
                  }
                  onSelect={() => input.onSelect(`task:${item.taskId}`)}
                />
              </li>
            ) : (
              <li key={item.runId}>
                <RunCard
                  item={item}
                  selected={
                    selection?.kind === 'run' && selection.runId === item.runId
                  }
                  onSelect={() =>
                    input.onSelect(
                      `run:${item.type}:${item.recordId}:${item.runId}`,
                    )
                  }
                />
              </li>
            ),
          )}
        </ul>
      )}
      {more ? (
        <Button
          variant='outline'
          className='pointer-coarse:min-h-11'
          onClick={onMore}
        >
          {t('approval.inbox.more')}
        </Button>
      ) : null}
      <DelegationsSheet
        open={listing}
        onOpenChange={setListing}
        revision={revision}
        onNew={() => setDelegating(true)}
      />
      <DelegationDialog
        open={delegating}
        onOpenChange={setDelegating}
        path='approvals/delegations'
        onSaved={() => setRevision((value) => value + 1)}
      />
    </div>
  );
}

function DelegationsSheet({
  open,
  onOpenChange,
  revision,
  onNew,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly revision: number;
  readonly onNew: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={t('approval.delegation.mine')}
      description={t('approval.delegation.mineHint')}
    >
      <div className='flex justify-end'>
        <Button className='pointer-coarse:min-h-11' onClick={onNew}>
          {t('approval.delegation.new')}
        </Button>
      </div>
      <DelegationList
        key={revision}
        path='approvals/delegations?includeEnded=true'
        cancelPath={(id) =>
          `approvals/delegations/${encodeURIComponent(id)}/cancel`
        }
        showFrom={false}
      />
    </DialogShell>
  );
}

function DialogShell({
  open,
  onOpenChange,
  title,
  description,
  children,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-2xl'>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className='grid gap-3'>{children}</div>
      </DialogContent>
    </Dialog>
  );
}

export function CollectionDetail({
  id,
  onBack,
}: {
  readonly id: string | null;
  readonly onBack: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const refresh = useRefreshApprovals();
  const selection = readSelection(id);
  if (!selection)
    return (
      <div className='grid h-full place-items-center p-6'>
        <EmptyState
          icon={ClipboardCheck}
          tone='lime'
          title={t('approval.inbox.pickTitle')}
          description={t('approval.inbox.pickDescription')}
        />
      </div>
    );
  if (selection.kind === 'task')
    return (
      <ApprovalTaskPanel
        key={selection.taskId}
        taskId={selection.taskId}
        header={<BackHeader onBack={onBack} />}
        onDecided={refresh}
      />
    );
  return (
    <div className='grid content-start gap-4 p-4'>
      <BackHeader onBack={onBack} />
      <RunHeading
        type={selection.type}
        recordId={selection.recordId}
        runId={selection.runId}
      />
      <section className='grid gap-3 rounded-lg border p-3'>
        <h2 className='flex items-center gap-2 text-sm font-semibold'>
          <IconTile icon={ListChecks} tone='lime' size={24} />
          {t('approval.progress.title')}
        </h2>
        <ApprovalProgress
          type={selection.type}
          recordId={selection.recordId}
          runId={selection.runId}
        />
      </section>
    </div>
  );
}

/**
 * Which document a round I sent belongs to: the progress endpoint carries no number, and a notice opens the round
 * without its list card on a phone. Read from my submitted rounds of that type; nothing shows when the round is not
 * among the latest ones.
 */
function RunHeading({
  type,
  recordId,
  runId,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly runId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const rounds = useListData<{ data: TaskPage<SubmittedItem> }>(
    tasksPath({ view: 'submitted', type }),
  );
  const item = rounds.data?.data.items.find(
    (round) => round.runId === runId && round.recordId === recordId,
  );
  if (!item) return null;
  return (
    <div className='flex min-w-0 items-start gap-3'>
      <IconTile icon={Inbox} tone={documentTypeTone(item.type)} size={40} />
      <div className='grid min-w-0 flex-1 gap-1'>
        <h2 className='text-lg leading-snug font-semibold break-words'>
          {`${t(item.typeTitle, { defaultValue: item.type })} ${item.number ?? ''}`.trim()}
        </h2>
        <div className='flex flex-wrap items-center gap-2'>
          <StatusBadge status={runDocumentStatus(item.status)}>
            {t(runStatusKey(item.status))}
          </StatusBadge>
          <span className='text-sm text-muted-foreground'>
            {t('approval.progress.roundN', { round: item.round })}
          </span>
        </div>
      </div>
    </div>
  );
}
