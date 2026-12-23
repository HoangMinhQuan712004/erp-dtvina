import { useTranslation } from '@nocobase/i18n/client';
import { AlertCircle, CheckIcon, ClockIcon, RotateCcw } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { ApprovalDecisionBar } from '#components/approval/decision-bar';
import {
  asksApproval,
  useDocumentRoad,
} from '#components/approval/road-model';
import { RoadStrip } from '#components/approval/road-view';
import { formatMoney, isMoneyField } from '#components/approval/money';
import {
  formatValue,
  personName,
  progressPath,
  refusalOf,
  taskPath,
  taskStatusKey,
  taskTone,
  type ProgressLevel,
  type ProgressRound,
  type TaskDetail,
} from '#components/approval/model';
import { fieldLabel } from '#components/approval/field-label';
import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { cn } from 'cn';

import { useCatalogRows } from '../../pages/stock/catalog-rows.js';
import { dueWords, readLines } from './row-format.js';
import type { InboxRow } from './rows.js';
import { useDocumentHref } from './use-document-href.js';

/** At most this many particulars of the document under the amount: the gist, not the document page. */
const PARTICULARS = 4;

/** The approval round the task belongs to, or the newest. */
function roundOf(
  rounds: readonly ProgressRound[] | undefined,
  runId: string,
): ProgressRound | undefined {
  return rounds?.find((round) => round.runId === runId) ?? rounds?.[0];
}

/**
 * What an approval task opens in the Inbox drawer (docs/design/inbox-redo.md, direction A): the amount large at the
 * top, its state and deadline, who sent it and the document's particulars, the lines of the document, the levels with
 * the state of each, and the decision bar. Everything comes from the real document; a block with nothing to show is
 * left out. The head (title, ‹ ›, close) is the caller's, handed the line it should say under the title.
 */
export function ApprovalDrawerContent({
  row,
  approved,
  hasNext,
  onApprove,
  onDecided,
  head,
  pane = false,
  bar,
}: {
  /**
   * The two-column pane (inbox.md rule 21): the head is drawn at the top of the scrolling column, which sits on the
   * pane's soft ground and is at most 760 px wide, instead of being a fixed bar above the scroller.
   */
  readonly pane?: boolean;
  /** The drawer's ‹ › × row below 1024 px: the pane's own head stands under it. */
  readonly bar?: ReactNode;
  readonly row: InboxRow;
  readonly approved: boolean;
  readonly hasNext: boolean;
  readonly onApprove: (comment: string, andNext: boolean) => void;
  /** After a decision on this task (a rejection, a consult): the list reads its tasks again. */
  readonly onDecided: () => void;
  /** The drawer's head, given the line under the title (null while it is not known). */
  readonly head: (subtitle: string | null) => ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const taskId = row.selection.kind === 'task' ? row.selection.id : '';
  const detail = useListData<{ data: TaskDetail }>(taskPath(taskId));
  const task = detail.data?.data;
  if (detail.error && !task) {
    const refusal = refusalOf(detail.error);
    return (
      <Shell pane={pane}>
        {head(null)}
        <div className={pane ? '' : 'p-4'}>
          <div
            role='alert'
            className='flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm'
          >
            <AlertCircle className='size-4 text-destructive' aria-hidden />
            <span className='min-w-0 flex-1'>
              {t(refusal.key ?? 'approval.task.failed')}
            </span>
            {refusal.status === 404 ? null : (
              <Button
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={detail.reload}
              >
                <RotateCcw aria-hidden />
                {t('approval.progress.retry')}
              </Button>
            )}
          </div>
        </div>
      </Shell>
    );
  }
  if (!task)
    return (
      <Shell pane={pane}>
        {head(null)}
        <div className='grid content-start gap-3 p-5' aria-busy='true'>
          <Skeleton className='h-4 w-20' />
          <Skeleton className='h-9 w-48' />
          <Skeleton className='h-24 w-full' />
          <Skeleton className='h-32 w-full' />
        </div>
      </Shell>
    );
  return (
    <Loaded
      key={task.taskId}
      task={task}
      row={row}
      approved={approved}
      hasNext={hasNext}
      onApprove={onApprove}
      onDecided={onDecided}
      head={head}
      pane={pane}
      bar={bar}
      reload={detail.reload}
    />
  );
}

/** The approval's frame while it loads or fails: the pane's soft ground and 760 px column, or the drawer's plain column. */
function Shell({
  pane,
  children,
}: {
  readonly pane: boolean;
  readonly children: ReactNode;
}): ReactElement {
  return pane ? (
    <div className='h-full min-h-0 overflow-y-auto bg-muted/40'>
      <div className='mx-auto w-full max-w-[47.5rem] px-5 py-6 max-lg:px-4 max-lg:pt-2 max-lg:pb-6 xl:px-8 xl:py-7'>
        {children}
      </div>
    </div>
  ) : (
    <div className='flex h-full min-h-0 flex-col'>{children}</div>
  );
}

function Loaded({
  task,
  row,
  approved,
  hasNext,
  onApprove,
  onDecided,
  head,
  pane,
  bar,
  reload,
}: {
  readonly bar: ReactNode;
  readonly pane: boolean;
  readonly task: TaskDetail;
  readonly row: InboxRow;
  readonly approved: boolean;
  readonly hasNext: boolean;
  readonly onApprove: (comment: string, andNext: boolean) => void;
  readonly onDecided: () => void;
  readonly head: (subtitle: string | null) => ReactNode;
  readonly reload: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const progress = useListData<{ data: readonly ProgressRound[] }>(
    progressPath(task.type, task.recordId),
  );
  const record = useListData<{ data: unknown }>(
    `documents/${encodeURIComponent(task.type)}/records/${encodeURIComponent(task.recordId)}`,
  );
  const round = roundOf(progress.data?.data, task.runId);
  const levels = round?.levels ?? [];
  const counted = levels.filter((level) => level.skipReason === null);
  const lines = readLines(record.data?.data);
  const uoms = useCatalogRows('uom', pane && lines.length > 0);
  // The pane draws the document as the mockup does (dv-q8-hop-thu): the road across, the lines, the buttons below.
  const { road } = useDocumentRoad(task.type, task.recordId, pane);
  const withRoad = pane && asksApproval(road?.rounds[0]);

  const money = (task.fields ?? []).find(
    (field) =>
      isMoneyField(field) &&
      Number.isFinite(Number(task.document?.[field.name])),
  );
  const amount = money
    ? Number(task.document?.[money.name])
    : (row.amount ?? null);
  const particulars = (task.fields ?? [])
    .filter(
      (field) =>
        field !== money &&
        !field.ref &&
        task.document?.[field.name] != null &&
        task.document[field.name] !== '' &&
        // A reference the approver cannot name is an id: it says nothing (the name stands in its own field).
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/iu.test(
          String(task.document[field.name]),
        ) &&
        !isMoneyField(field),
    )
    .slice(0, PARTICULARS);

  const waiting = task.status === 'pending' && !approved;
  const typeName = t(task.typeTitle, { defaultValue: task.typeTitle });
  const partyName =
    task.document?.supplierName ?? task.document?.customerName;
  const party = typeof partyName === 'string' ? partyName : '';
  const docHref = useDocumentHref();
  const [now] = useState(Date.now);
  const due = dueWords(
    task.dueAt,
    task.status === 'pending' && task.dueAt !== null
      ? new Date(task.dueAt).getTime() < now
      : false,
    now,
    language,
    t,
  );
  const subtitle = waiting
    ? task.level
      ? counted.length > 0
        ? t('inboxPage.drawer.waitingLevel', {
            level: task.level.index + 1,
            total: levels.length,
          })
        : t('inboxPage.drawer.waitingLevelOnly', {
            level: task.level.index + 1,
          })
      : t('inboxPage.drawer.waiting')
    : t(taskStatusKey(approved ? 'approved' : task.status));

  return (
    <div className={cn('flex h-full min-h-0 flex-col', pane && 'bg-muted/40')}>
      {pane ? null : head(subtitle)}
      <div className='min-h-0 flex-1 overflow-y-auto'>
        {pane && bar ? (
          <div className='sticky top-0 z-10 bg-muted'>{bar}</div>
        ) : null}
        <div
          className={
            pane
              ? '@container px-9 py-6 max-xl:px-5 max-lg:px-4 max-lg:pt-2'
              : undefined
          }
        >
        {pane ? (
          <div
            data-slot='inbox-approval-head'
            className='mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-1'
          >
            <div className='grid min-w-0 gap-1'>
              <h2 className='text-20 leading-snug font-semibold tracking-tight wrap-anywhere'>
                {waiting
                  ? t('inboxPage.drawer.waitsForYou', { type: typeName })
                  : typeName}
              </h2>
              <p className='flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground'>
                <Link
                  to={docHref(task.type, task.recordId) ?? ''}
                  className='font-semibold text-primary tabular-nums hover:underline'
                >
                  {task.number ?? t('inboxPage.row.openDocument')}
                </Link>
                {party ? <span>{party}</span> : null}
              </p>
            </div>
            {amount !== null && Number.isFinite(amount) ? (
              <span
                data-testid='inbox-drawer-amount'
                className='text-3xl leading-tight font-semibold tracking-tight tabular-nums'
              >
                {formatMoney(amount, language)}
              </span>
            ) : null}
          </div>
        ) : null}
        <div
          className={
            pane
              ? 'grid content-start gap-4'
              : 'grid content-start gap-5 p-5 md:px-6'
          }
        >
          <div className='grid gap-2 empty:hidden'>
            {!pane && amount !== null && Number.isFinite(amount) ? (
              <div className='grid gap-1'>
                <span className='text-[0.8125rem] text-muted-foreground'>
                  {t('inboxPage.drawer.total')}
                </span>
                <span
                  data-testid='inbox-drawer-amount'
                  className='text-3xl leading-tight font-semibold tracking-tight tabular-nums'
                >
                  {formatMoney(amount, language)}
                </span>
              </div>
            ) : null}
            <div className='flex flex-wrap items-center gap-2 empty:hidden'>
              {withRoad && waiting ? null : (
                <StatusBadge
                  tone={taskTone(approved ? 'approved' : task.status)}
                >
                  {t(taskStatusKey(approved ? 'approved' : task.status))}
                </StatusBadge>
              )}
              {task.kind !== 'original' ? (
                <StatusBadge tone='info'>
                  {t(`approval.kinds.${task.kind}`, {
                    defaultValue: task.kind,
                  })}
                </StatusBadge>
              ) : null}
              {due && waiting ? (
                <StatusBadge tone={due.overdue ? 'danger' : 'warning'}>
                  <ClockIcon aria-hidden='true' />
                  {due.text}
                </StatusBadge>
              ) : null}
            </div>
          </div>

          {withRoad && road ? <RoadStrip road={road} /> : null}

          <dl
            className={cn(
              'grid grid-cols-[minmax(6rem,auto)_1fr] items-center gap-x-4 gap-y-2.5 text-sm',
              pane && 'rounded-xl border bg-card px-4 py-3',
              withRoad && !task.delegatedFrom && 'hidden',
            )}
          >
            <dt className='text-muted-foreground'>
              {t('inboxPage.drawer.sender')}
            </dt>
            <dd className='flex min-w-0 items-center gap-2'>
              <PersonAvatar
                id={task.submitter?.id ?? 'unknown'}
                name={task.submitter?.name}
                size={24}
                decorative
              />
              <span className='min-w-0 font-semibold break-words'>
                {personName(task.submitter, t('approval.progress.someone'))}
              </span>
            </dd>
            {particulars.map((field) => (
              <Particular
                key={field.name}
                label={fieldLabel(namedBy(task.fields, field), t)}
                value={formatValue(
                  task.document?.[field.name],
                  field.type,
                  language,
                  t,
                )}
              />
            ))}
            <dt className='text-muted-foreground'>
              {t('inboxPage.drawer.sentAt')}
            </dt>
            <dd>
              {new Date(task.submittedAt).toLocaleString(language, {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </dd>
            {task.delegatedFrom ? (
              <>
                <dt className='text-muted-foreground'>
                  {t('approval.task.onBehalf')}
                </dt>
                <dd className='min-w-0 break-words'>
                  {personName(
                    task.delegatedFrom,
                    t('approval.progress.someone'),
                  )}
                </dd>
              </>
            ) : null}
          </dl>

          {lines.length > 0 ? (
            <div
              data-testid='inbox-drawer-lines'
              className='overflow-hidden rounded-[10px] border bg-card text-sm'
            >
              <div
                className={cn(
                  'grid gap-2 bg-muted px-3.5 py-2 text-xs text-muted-foreground',
                  pane
                    ? 'grid-cols-[1fr_5rem_4rem_8rem]'
                    : 'grid-cols-[1fr_5rem_8rem]',
                )}
              >
                <span>{t('inboxPage.drawer.lineName')}</span>
                <span className='text-right'>
                  {t('inboxPage.drawer.lineQty')}
                </span>
                {pane ? <span>{t('inboxPage.drawer.lineUom')}</span> : null}
                <span className='text-right'>
                  {t('inboxPage.drawer.lineAmount')}
                </span>
              </div>
              <ul className='divide-y'>
                {lines.slice(0, 8).map((line) => (
                  <li
                    key={line.key}
                    className={cn(
                      'grid gap-2 px-3.5 py-2.5',
                      pane
                        ? 'grid-cols-[1fr_5rem_4rem_8rem]'
                        : 'grid-cols-[1fr_5rem_8rem]',
                    )}
                  >
                    <span className='min-w-0 break-words'>{line.name}</span>
                    <span className='text-right tabular-nums'>
                      {line.qty ?? ''}
                    </span>
                    {pane ? <span>{uoms.name(line.uom)}</span> : null}
                    <span className='text-right tabular-nums'>
                      {line.amount !== null
                        ? formatMoney(line.amount, language)
                        : ''}
                    </span>
                  </li>
                ))}
              </ul>
              {lines.length > 8 ? (
                <p className='border-t px-3.5 py-2 text-xs text-muted-foreground'>
                  {t('inboxPage.drawer.moreLines', { count: lines.length - 8 })}
                </p>
              ) : null}
            </div>
          ) : null}

          {!withRoad && levels.length > 0 ? (
            <ol
              data-testid='inbox-drawer-levels'
              aria-label={t('approval.progress.title')}
              className='grid gap-3'
            >
              {levels.map((level) => (
                <LevelStep
                  key={level.index}
                  level={level}
                  levels={levels}
                  mine={task.level?.index === level.index && waiting}
                />
              ))}
            </ol>
          ) : null}

          {task.comment && task.status !== 'pending' ? (
            <blockquote className='rounded-md bg-muted px-3 py-2 text-sm whitespace-pre-wrap'>
              {task.comment}
            </blockquote>
          ) : null}
        </div>
        </div>
      </div>
      <ApprovalDecisionBar
        key={task.taskId}
        task={task}
        sticky
        leading={
          pane ? (
            <Button
              variant='outline'
              className='!border-border !text-foreground pointer-coarse:min-h-11'
              nativeButton={false}
              data-action='open-target'
              render={<Link to={docHref(task.type, task.recordId) ?? ''} />}
            >
              {t('inboxPage.row.openDocument')}
            </Button>
          ) : undefined
        }
        deferApprove={onApprove}
        hasNext={hasNext}
        approved={approved}
        onDecided={() => {
          reload();
          onDecided();
        }}
      />
    </div>
  );
}

/** `supplierName` holds the words of `supplier`: it reads under that field's label. */
function namedBy(
  fields: TaskDetail['fields'],
  field: NonNullable<TaskDetail['fields']>[number],
): NonNullable<TaskDetail['fields']>[number] {
  const owner = field.name.replace(/Name$/u, '');
  return owner === field.name
    ? field
    : (fields?.find((other) => other.name === owner) ?? field);
}

function Particular({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}): ReactElement {
  return (
    <>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='min-w-0 break-words'>{value}</dd>
    </>
  );
}

/** One level of the round, with the state of it in words: done and when, yours, waiting on someone, or still to come. */
function LevelStep({
  level,
  levels,
  mine,
}: {
  readonly level: ProgressLevel;
  readonly levels: readonly ProgressLevel[];
  readonly mine: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const number = level.index + 1;
  const previous = [...levels]
    .reverse()
    .find((other) => other.index < level.index && other.skipReason === null);
  const state = levelState(level, previous, mine, t, i18n.language);
  const done = level.status === 'passed' || level.status === 'carried';
  const active = level.status === 'active';
  return (
    <li
      data-level-state={level.skipReason ? 'skipped' : level.status}
      className={cn(
        'flex items-center gap-3 text-sm',
        !done && !active && 'text-muted-foreground',
        level.skipReason !== null && 'line-through',
      )}
    >
      <span
        aria-hidden='true'
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
          done
            ? 'bg-(--status-success-background) text-(--status-success)'
            : active
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground',
        )}
      >
        {done ? <CheckIcon className='size-3.5' /> : number}
      </span>
      <span className={cn('min-w-0 break-words', active && 'font-semibold')}>
        {mine
          ? t('inboxPage.drawer.levelYou', {
              level: number,
              title: level.title,
            })
          : t('inboxPage.drawer.levelNamed', {
              level: number,
              title: level.title,
            })}
        {state ? `, ${state}` : ''}
      </span>
    </li>
  );
}

/** The words after a level's name: done and when, rejected, skipped, who it waits on, or what it waits for. */
function levelState(
  level: ProgressLevel,
  previous: ProgressLevel | undefined,
  mine: boolean,
  t: (key: string, options?: Record<string, unknown>) => string,
  language: string,
): string | null {
  if (level.skipReason !== null) return t('inboxPage.drawer.levelSkipped');
  if (level.status === 'passed' || level.status === 'carried') {
    const decided = level.tasks
      .filter((task) => task.decidedAt)
      .sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))[0];
    return decided?.decidedAt
      ? t('inboxPage.drawer.levelApproved', {
          time: new Date(decided.decidedAt).toLocaleTimeString(language, {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }),
        })
      : t('inboxPage.drawer.levelApprovedPlain');
  }
  if (level.status === 'rejected') return t('inboxPage.drawer.levelRejected');
  if (level.status === 'active') {
    if (mine) return null;
    const who = level.tasks
      .filter((task) => task.status === 'pending')
      .map((task) => personName(task.assignee, ''))
      .filter(Boolean)
      .join(', ');
    return who ? t('inboxPage.drawer.levelWaitingFor', { who }) : null;
  }
  return previous
    ? t('inboxPage.drawer.levelAfter', { level: previous.index + 1 })
    : null;
}
