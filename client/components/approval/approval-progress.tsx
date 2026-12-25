import { useTranslation } from '@nocobase/i18n/client';
import { AlertCircle, GitBranch, RotateCcw } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
} from 'react';

import { EmptyState } from '#components/empty-state';
import { PersonAvatar } from '#components/person-avatar';
import { useShownName } from '#components/shown-name';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';

import { ChoiceSelect } from './choice-select.js';
import {
  groupTone,
  levelTone,
  personName,
  progressPath,
  progressRows,
  runDocumentStatus,
  runStatusKey,
  taskStatusKey,
  taskTone,
  type ProgressGroup,
  type ProgressLevel,
  type ProgressRound,
  type ProgressTask,
} from './model.js';
import { momentText, midSentence } from '#lib/day-text';

/**
 * "Tiến trình duyệt" (approval.md, "Giao diện: chi tiết"): every level of a round from top to bottom, each a card with
 * its groups and, per person, the result, when, and their comment. The active level stands out, a skipped one is
 * dimmed with its reason. Several rounds offer a round picker. Loads the document's progress itself; a record page,
 * the Inbox and the run history all use it.
 */
export function ApprovalProgress({
  type,
  recordId,
  runId,
  refreshKey,
  className,
}: {
  readonly type: string;
  readonly recordId: string;
  /** The round to show first; the newest when left out. */
  readonly runId?: string;
  /** Change it to read the progress again, such as after a decision. */
  readonly refreshKey?: unknown;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const progress = useListData<{ data: readonly ProgressRound[] }>(
    progressPath(type, recordId),
    { keepPreviousData: true },
  );
  const { reload } = progress;
  const firstRef = useRef(true);
  useEffect(() => {
    if (firstRef.current) {
      firstRef.current = false;
      return;
    }
    reload();
  }, [refreshKey, reload]);
  if (progress.error && !progress.data)
    return (
      <div
        role='alert'
        className={cn(
          'flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm',
          className,
        )}
      >
        <AlertCircle className='size-4 text-destructive' aria-hidden />
        <span className='min-w-0 flex-1'>{t('approval.progress.failed')}</span>
        <Button variant='outline' size='sm' onClick={progress.reload}>
          <RotateCcw aria-hidden />
          {t('approval.progress.retry')}
        </Button>
      </div>
    );
  if (!progress.data)
    return (
      <div className={cn('grid gap-2', className)} aria-busy='true'>
        <Skeleton className='h-6 w-48' />
        <Skeleton className='h-24 w-full' />
        <Skeleton className='h-24 w-full' />
      </div>
    );
  return (
    <ApprovalRounds
      rounds={progress.data.data}
      initialRunId={runId}
      className={className}
    />
  );
}

/** Whether a step of the round is waiting now (several are while a Song song is open). */
const isCurrent = (round: ProgressRound, index: number): boolean =>
  round.active ? round.active.includes(index) : round.currentLevel === index;

/** The rounds of a document, newest first, one shown at a time. */
export function ApprovalRounds({
  rounds,
  initialRunId,
  className,
}: {
  readonly rounds: readonly ProgressRound[];
  readonly initialRunId?: string;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState(initialRunId);
  const round =
    rounds.find((item) => item.runId === chosen) ?? rounds[0] ?? null;
  if (!round)
    return (
      <EmptyState
        className={className}
        icon={GitBranch}
        tone='lime'
        title={t('approval.progress.emptyTitle')}
        description={t('approval.progress.emptyDescription')}
      />
    );
  return (
    <section
      className={cn('grid min-w-0 gap-3', className)}
      aria-label={t('approval.progress.title')}
    >
      <RoundHeader
        round={round}
        rounds={rounds}
        onRound={(id) => setChosen(id)}
      />
      <ol className='grid gap-2'>
        {progressRows(round.levels).map((row) =>
          row.kind === 'single' ? (
            <LevelCard
              key={row.level.index}
              level={row.level}
              current={isCurrent(round, row.level.index)}
            />
          ) : (
            <li
              key={`parallel-${row.lanes[0][0].index}`}
              data-parallel=''
              className='grid gap-2'
            >
              <p className='text-xs font-medium text-muted-foreground'>
                {t('luotChay.parallel')}
              </p>
              <ol
                className='grid items-start gap-2 ps-3 sm:ps-0 sm:[grid-template-columns:repeat(var(--lanes),minmax(0,1fr))]'
                style={{ '--lanes': row.lanes.length } as CSSProperties}
              >
                {row.lanes.map((lane) => (
                  <li key={lane[0].index} className='min-w-0'>
                    <ol className='grid gap-2'>
                      {lane.map((level) => (
                        <LevelCard
                          key={level.index}
                          level={level}
                          current={isCurrent(round, level.index)}
                        />
                      ))}
                    </ol>
                  </li>
                ))}
              </ol>
            </li>
          ),
        )}
      </ol>
      {round.levels.length === 0 ? (
        <p className='text-sm text-muted-foreground'>
          {t('approval.progress.noLevels')}
        </p>
      ) : null}
    </section>
  );
}

function RoundHeader({
  round,
  rounds,
  onRound,
}: {
  readonly round: ProgressRound;
  readonly rounds: readonly ProgressRound[];
  readonly onRound: (runId: string) => void;
}): ReactElement {
  const shownName = useShownName();
  const { t, i18n } = useTranslation();
  return (
    <div className='grid gap-2'>
      <div className='flex flex-wrap items-center gap-2'>
        <StatusBadge status={runDocumentStatus(round.status)}>
          {t(runStatusKey(round.status))}
        </StatusBadge>
        {rounds.length > 1 ? (
          <ChoiceSelect
            searchable
            value={round.runId}
            onChange={onRound}
            ariaLabel={t('approval.progress.round')}
            className='w-auto min-w-36'
            options={rounds.map((item) => ({
              value: item.runId,
              label: t('approval.progress.roundN', { round: item.round }),
            }))}
          />
        ) : null}
      </div>
      <div className='flex min-w-0 items-center gap-2 text-sm'>
        <PersonAvatar
          id={round.submitter?.id ?? 'unknown'}
          name={shownName(round.submitter)}
          size={24}
          decorative
        />
        <p className='min-w-0 text-muted-foreground'>
          {t('approval.progress.submitted', {
            name:
              shownName(round.submitter) || t('approval.progress.someone'),
            when: midSentence(relativeTime(round.submittedAt, i18n.language)),
          })}
          {round.sentBy ? (
            <span className='block'>
              {t(round.round > 1 ? 'docRoad.resentBy' : 'docRoad.sentBy', {
                name: round.sentBy.name ?? '',
              })}
            </span>
          ) : null}
        </p>
      </div>
      {round.flowTitle ? (
        <p className='text-sm text-muted-foreground'>
          {t('approval.progress.flow', {
            flow: round.flowTitle,
            version: round.flowVersion,
          })}
        </p>
      ) : null}
    </div>
  );
}

function LevelCard({
  level,
  current,
}: {
  readonly level: ProgressLevel;
  readonly current: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const active = current && level.status === 'active';
  // The tasks of the level's latest pass: a return to it starts it again.
  const tasks = level.tasks.filter((task) => task.pass === level.pass);
  const grouped = level.groups.map((group) => ({
    group,
    tasks: tasks.filter((task) =>
      group.members.some((member) => member?.id === task.assignee?.id),
    ),
  }));
  const placed = new Set(
    grouped.flatMap((entry) => entry.tasks.map((task) => task.taskId)),
  );
  const others = tasks.filter((task) => !placed.has(task.taskId));
  return (
    <li
      aria-current={active ? 'step' : undefined}
      className={cn(
        'grid gap-3 rounded-lg border bg-card p-3',
        active && 'border-ring bg-accent/40',
        level.status === 'skipped' && 'opacity-70',
      )}
    >
      <div className='flex min-w-0 flex-wrap items-center gap-2'>
        <span
          aria-hidden
          className='grid size-6 shrink-0 place-items-center rounded-sm bg-tone-lime-surface text-xs font-semibold text-tone-lime-foreground'
        >
          {level.index + 1}
        </span>
        <h4 className='min-w-0 flex-1 text-sm font-semibold break-words'>
          {level.title}
        </h4>
        <StatusBadge tone={levelTone(level.status)} size='sm'>
          {t(`approval.levelStatus.${level.status}`)}
        </StatusBadge>
      </div>
      {level.status === 'skipped' && level.skipReason ? (
        <p className='text-sm text-muted-foreground'>
          {t(`approval.progress.skip.${level.skipReason}`)}
        </p>
      ) : null}
      {grouped.map(({ group, tasks: own }) => (
        <GroupBlock
          key={group.index}
          group={group}
          tasks={own}
          single={level.groups.length === 1}
          started={level.pass > 0}
        />
      ))}
      {others.length ? (
        <div className='grid gap-2'>
          <p className='text-xs font-medium text-muted-foreground'>
            {t('approval.progress.added')}
          </p>
          <ul className='grid gap-2'>
            {others.map((task) => (
              <TaskRow key={task.taskId} task={task} />
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

function modeText(
  t: (key: string, options?: Record<string, unknown>) => string,
  group: ProgressGroup,
): string {
  return group.mode === 'quorum'
    ? t('approval.modes.quorumOf', {
        count: group.quorum ?? 1,
        total: group.members.length,
      })
    : t(`approval.modes.${group.mode}`);
}

function GroupBlock({
  group,
  tasks,
  single,
  started,
}: {
  readonly group: ProgressGroup;
  readonly tasks: readonly ProgressTask[];
  readonly single: boolean;
  readonly started: boolean;
}): ReactElement {
  const { t } = useTranslation();
  // A member with no task yet waits for the level, or for their turn in a sequential group.
  const waiting = group.members.filter(
    (member) =>
      member && !tasks.some((task) => task.assignee?.id === member.id),
  );
  return (
    <div className='grid gap-2'>
      <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground'>
        {!single || group.title ? (
          <span className='font-medium text-foreground'>
            {group.title ??
              t('approval.progress.groupN', { index: group.index + 1 })}
          </span>
        ) : null}
        <span>{modeText(t, group)}</span>
        {!single ? (
          <StatusBadge tone={groupTone(group.status)} size='sm'>
            {t(`approval.groupStatus.${group.status}`)}
          </StatusBadge>
        ) : null}
      </div>
      <ul className='grid gap-2'>
        {tasks.map((task) => (
          <TaskRow key={task.taskId} task={task} />
        ))}
        {waiting.map((member) =>
          member ? (
            <li key={member.id} className='flex min-w-0 items-center gap-2'>
              <PersonAvatar
                id={member.id}
                name={member.name}
                size={24}
                decorative
              />
              <span className='min-w-0 flex-1 text-sm break-words'>
                {personName(member, t('approval.progress.someone'))}
              </span>
              <StatusBadge tone='neutral' size='sm'>
                {t(
                  started
                    ? 'approval.taskStatus.waiting'
                    : 'approval.progress.notStarted',
                )}
              </StatusBadge>
            </li>
          ) : null,
        )}
      </ul>
    </div>
  );
}

function TaskRow({ task }: { readonly task: ProgressTask }): ReactElement {
  const { t, i18n } = useTranslation();
  const when = task.decidedAt ?? task.createdAt;
  const notes = [
    task.delegatedFrom
      ? t('approval.progress.delegatedFrom', {
          name: personName(task.delegatedFrom, t('approval.progress.someone')),
        })
      : null,
    task.addedBy && task.kind !== 'original'
      ? t(`approval.progress.addedAs.${task.kind}`, {
          name: personName(task.addedBy, t('approval.progress.someone')),
          defaultValue: t('approval.progress.addedBy', {
            name: personName(task.addedBy, t('approval.progress.someone')),
          }),
        })
      : null,
    task.auto
      ? t(`approval.progress.auto.${task.auto}`, {
          defaultValue: t('approval.progress.auto.other'),
        })
      : null,
  ].filter((note): note is string => Boolean(note));
  return (
    <li className='grid min-w-0 gap-1'>
      <div className='flex min-w-0 items-center gap-2'>
        <PersonAvatar
          id={task.assignee?.id ?? task.taskId}
          name={task.assignee?.name}
          size={24}
          decorative
        />
        <span className='min-w-0 flex-1 text-sm break-words'>
          {personName(task.assignee, t('approval.progress.someone'))}
        </span>
        <StatusBadge tone={taskTone(task.status)} size='sm'>
          {t(taskStatusKey(task.status))}
        </StatusBadge>
      </div>
      <div className='grid gap-1 ps-8 text-xs text-muted-foreground'>
        <time
          dateTime={when}
          title={momentText(when)}
        >
          {relativeTime(when, i18n.language)}
        </time>
        {notes.map((note) => (
          <span key={note}>{note}</span>
        ))}
        {task.comment ? (
          <blockquote className='rounded-md bg-muted px-2 py-1 text-sm whitespace-pre-wrap text-foreground'>
            {task.comment}
          </blockquote>
        ) : null}
      </div>
    </li>
  );
}
