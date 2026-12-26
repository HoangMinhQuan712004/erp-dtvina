/**
 * What the two-column Inbox's reading pane shows (docs/design/inbox-redo.md, section 12; inbox.md rule 21): one frame for
 * every kind of row, as the v3 mockup draws it. A soft ground, a column at most 760 px wide in the middle, the kind and
 * the time on top, the large title, who it is from, one row of buttons whose first says where it leads ("Mở
 * PDN-2026-00042", "Tải tệp"), then the real content as cards: why a document was returned and its summary, the comment
 * of a mention, the files of an export, the words of a notice. A card with nothing to say is not drawn.
 */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { ApiClientError } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowUpRightIcon,
  DownloadIcon,
  MailIcon,
  MailOpenIcon,
  Trash2Icon,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { momentDay, momentText } from '#lib/day-text';
import { ApprovalProgress } from '#components/approval/approval-progress';
import { formatMoney, MONEY_FIELD_NAMES } from '#components/approval/money';
import {
  progressPath,
  type ProgressRound,
  type ProgressTask,
} from '#components/approval/model';
import { WorkPanel } from '#components/assignment/work-panel';
import { useRefreshWork } from '#components/assignment/model';
import { downloadTaskFile, type ExcelTask } from '#components/excel/model';
import {
  bundlePath,
  isStatus,
  type RecordPageBundle,
} from '#components/record-page/model';
import { StatusBadge } from '#components/status-badge';
import { TONE_CLASSES } from '#components/tone';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { cn } from 'cn';
import { useLocation } from 'react-router';
import { useOriginState } from '#lib/return-origin';

import { useRefreshApprovals } from '../../pages/approval/inbox-model.js';
import { ApprovalDrawerContent } from './approval-drawer.js';
import type { InboxDrawerProps } from './inbox-drawer.js';
import { RecordLink } from './inbox-link.js';
import { rowIdentity } from './kind-identity.js';
import { MentionBody } from './mention-body.js';
import { rowTime } from './row-format.js';
import { excelTaskOf, type InboxRow } from './rows.js';
import { useDocumentHref } from './use-document-href.js';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** The soft ground and the 760 px column every pane content sits in. */
export function PaneFrame({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div
      data-testid='inbox-pane-frame'
      className='h-full min-h-0 overflow-y-auto bg-muted/40'
    >
      <div className='mx-auto w-full max-w-[47.5rem] px-5 py-6 max-lg:px-4 max-lg:pt-2 max-lg:pb-6 xl:px-8 xl:py-7'>
        {children}
      </div>
    </div>
  );
}

/** A white card of the pane with its small capital title. */
export function PaneCard({
  title,
  children,
  className,
  ...rest
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly className?: string;
  readonly 'data-slot'?: string;
}): ReactElement {
  return (
    <section
      className={cn('rounded-xl border bg-card px-[1.125rem] py-4', className)}
      {...rest}
    >
      <h3 className='mb-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase'>
        {title}
      </h3>
      {children}
    </section>
  );
}

/** A label and its value in a card, the label in a fixed column. */
export function PaneFacts({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <dl className='grid grid-cols-[minmax(6rem,9.5rem)_1fr] gap-x-3 gap-y-2 text-sm max-sm:grid-cols-1 max-sm:gap-y-0'>
      {children}
    </dl>
  );
}

export function PaneFact({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='min-w-0 wrap-anywhere max-sm:mb-2.5 max-sm:last:mb-0'>
        {children}
      </dd>
    </>
  );
}

export interface PaneHeadProps {
  readonly row: InboxRow;
  /** "Duyệt", "Nhắc đến", "Trả lại chứng từ": what kind of thing this is. */
  readonly kindLabel: string;
  /** The line under the title: who it is from, or where the approval stands. */
  readonly meta?: ReactNode;
  /** The first button: where the row leads, or the file it holds. Without it the row has nowhere to go. */
  readonly primary?:
    | {
        readonly label: string;
        readonly to: string;
      }
    | {
        readonly label: string;
        readonly onClick: () => void;
        readonly busy?: boolean;
        readonly disabled?: boolean;
      };
  /** Two-column pane: a link selects the record in place. Without it (the drawer) a link carries `origin`. */
  readonly onGo?: ((row: InboxRow, to: string) => void) | undefined;
  readonly origin?: ReturnType<typeof useOriginState> | undefined;
  readonly onRead: (row: InboxRow, read: boolean) => void;
  readonly onDelete: (row: InboxRow) => void;
  /** Where the title leads, when the row has a record. */
  readonly titleTo?: string | undefined;
  /**
   * The drawer's thin row of icon buttons (‹ › ×), drawn above everything (inbox.md rule 26). Present only when the
   * body is read in the drawer below 1024 px; the title then has the full width under it.
   */
  readonly bar?: ReactNode;
}

// Sales' conversation with a customer, fetched only when such a message is opened.
const ReplyMessage = lazy(
  () => import('../../pages/sales/selling/inbox-conversation.js'),
);

/**
 * Below 1024 px (the drawer) the main button takes the whole line on a phone and may wrap its words, and the other
 * two share the next one, all at touch size; from 1024 px nothing here applies.
 */
const PRIMARY_CLASS =
  'max-sm:h-auto max-sm:w-full max-sm:py-2 max-sm:whitespace-normal max-lg:pointer-coarse:min-h-11';
const SECONDARY_CLASS = 'max-sm:flex-1 max-lg:pointer-coarse:min-h-11';

/** The top of the pane (mockup v3): kind and time, the title, who from, the buttons. */
export function PaneHead({
  row,
  kindLabel,
  meta,
  primary,
  onGo,
  origin,
  onRead,
  onDelete,
  titleTo,
  bar,
}: PaneHeadProps): ReactElement {
  const { t } = useTranslation();
  const { tone, icon } = rowIdentity(row);
  const hasMessages = row.itemIds.length > 0;
  return (
    // Rule 38: the pane scrolls as one page and its head row (the drawer's icon bar) stays; the title and the actions scroll away.
    // `contents` lets the bar stick to the pane's column, not to this header.
    <header className='contents'>
      {bar ? <div className='sticky top-0 z-10 bg-muted/40'>{bar}</div> : null}
      <div data-slot='inbox-pane-head' className='mb-4'>
        <div className='flex items-center gap-2 text-12 text-muted-foreground'>
          <span
            aria-hidden='true'
            className={cn(
              'inline-flex size-6 items-center justify-center rounded-md [&_svg]:size-3.5',
              TONE_CLASSES[tone].soft,
            )}
          >
            {icon}
          </span>
          <span>{kindLabel}</span>
          {row.count > 1 ? (
            <span className='font-semibold tabular-nums'>
              {t('inboxPage.row.times', { count: row.count })}
            </span>
          ) : null}
          <time dateTime={row.at} className='ml-auto tabular-nums'>
            {momentText(row.at)}
          </time>
        </div>
        <h2
          data-slot={bar ? 'inbox-drawer-title' : undefined}
          className='mt-2.5 mb-1 text-20 leading-snug font-semibold tracking-tight wrap-anywhere max-lg:text-20'
        >
          {titleTo ? (
            <RecordLink
              to={titleTo}
              row={row}
              origin={origin}
              onGo={onGo}
              className='rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring'
            >
              {row.title}
            </RecordLink>
          ) : (
            row.title
          )}
        </h2>
        {meta ? (
          <p className='text-[0.8125rem] text-muted-foreground'>{meta}</p>
        ) : null}
        <div className='mt-4 flex flex-wrap items-center gap-2 max-sm:[&>*]:min-w-0'>
          {primary && 'to' in primary ? (
            <Button
              data-action='open-target'
              className={PRIMARY_CLASS}
              nativeButton={false}
              render={
                <RecordLink
                  to={primary.to}
                  row={row}
                  origin={origin}
                  onGo={onGo}
                />
              }
            >
              {primary.label}
              <ArrowUpRightIcon data-icon='inline-end' />
            </Button>
          ) : primary ? (
            <Button
              data-action='download'
              className={PRIMARY_CLASS}
              disabled={primary.disabled || primary.busy}
              onClick={primary.onClick}
            >
              <DownloadIcon data-icon='inline-start' />
              {primary.label}
            </Button>
          ) : null}
          {hasMessages ? (
            <Button
              variant='outline'
              className={SECONDARY_CLASS}
              data-action={row.unread ? 'mark-read' : 'mark-unread'}
              onClick={() => onRead(row, row.unread)}
            >
              {row.unread ? (
                <MailOpenIcon data-icon='inline-start' />
              ) : (
                <MailIcon data-icon='inline-start' />
              )}
              {row.unread
                ? t('inboxPage.actions.markRead')
                : t('inboxPage.actions.markUnread')}
            </Button>
          ) : null}
          {hasMessages && !row.needsAction ? (
            <Button
              variant='outline'
              className={SECONDARY_CLASS}
              data-action='delete'
              onClick={() => onDelete(row)}
            >
              <Trash2Icon data-icon='inline-start' />
              {t('inboxPage.actions.delete')}
            </Button>
          ) : null}
        </div>
      </div>
    </header>
  );
}

/** The number of the document a row is about, for the button that opens it: "Mở PDN-2026-00042". */
function documentNumber(row: InboxRow): string | null {
  return row.task?.number ?? row.work?.source.number ?? row.run?.number ?? null;
}

function personLine(
  t: Translate,
  key: 'returnedBy' | 'approvedBy',
  name: string | null,
  role: string | null,
): string | null {
  if (!name) return null;
  return role
    ? t(`inboxPage.pane.${key}Role`, { name, role })
    : t(`inboxPage.pane.${key}`, { name });
}

export type PaneBodyProps = Pick<
  InboxDrawerProps,
  | 'row'
  | 'approved'
  | 'onApprove'
  | 'canGoNext'
  | 'onNext'
  | 'onClose'
  | 'onRead'
  | 'onDelete'
> & {
  /** The two-column pane's way to a record; the drawer leaves it out and links carry the origin instead. */
  readonly onGo?: ((row: InboxRow, to: string) => void) | undefined;
  /** The drawer's thin row of icon buttons (see `PaneHeadProps.bar`); makes this the drawer's body. */
  readonly bar?: ReactNode;
};

/** The reading pane's content for `row`: the same frame for approvals, work, rounds, mentions, results and notices. */
export function PaneBody({
  row,
  approved,
  onApprove,
  canGoNext,
  onNext,
  onClose,
  onRead,
  onDelete,
  onGo,
  bar,
}: PaneBodyProps): ReactElement {
  const { t } = useTranslation();
  // The same drawer stands on "Công việc" (#249), and what it opens comes back under that name.
  const onWork = useLocation().pathname.endsWith('/work');
  const origin = useOriginState(
    t(onWork ? 'navigation.work' : 'inboxPage.title'),
  );
  const refreshApprovals = useRefreshApprovals();
  const refreshWork = useRefreshWork();
  const docHref = useDocumentHref();
  const docLink = row.doc ? docHref(row.doc.type, row.doc.id) : undefined;
  const target = row.href ?? docLink;
  const number = documentNumber(row);
  const openDoc =
    docLink !== undefined
      ? {
          label: number
            ? t('inboxPage.pane.openLabel', { label: number })
            : t('inboxPage.row.openDocument'),
          to: docLink,
        }
      : undefined;
  const common = { row, onGo, origin, onRead, onDelete, bar };

  if (row.selection.kind === 'task')
    return (
      <ApprovalDrawerContent
        key={row.selection.id}
        pane
        bar={bar}
        row={row}
        approved={approved}
        hasNext={canGoNext}
        onApprove={onApprove}
        onNext={onNext}
        onClose={onClose}
        onDecided={refreshApprovals}
        head={(subtitle) => (
          <PaneHead
            {...common}
            kindLabel={t('inboxPage.kinds.approval')}
            meta={subtitle}
            primary={openDoc}
            titleTo={docLink}
          />
        )}
      />
    );
  if (row.selection.kind === 'work')
    return (
      <PaneFrame>
        <PaneHead
          {...common}
          kindLabel={t('inboxPage.kinds.work')}
          meta={row.sentence}
          primary={openDoc}
          titleTo={docLink}
        />
        <div className='overflow-hidden rounded-xl border bg-card'>
          <WorkPanel
            key={row.selection.id}
            itemId={row.selection.id}
            onChanged={refreshWork}
          />
        </div>
      </PaneFrame>
    );
  if (row.selection.kind === 'run')
    return (
      <PaneFrame>
        <PaneHead
          {...common}
          kindLabel={t('inboxPage.kinds.sent')}
          primary={openDoc}
          titleTo={docLink}
        />
        <div className='rounded-xl border bg-card p-4'>
          <ApprovalProgress
            type={row.selection.type}
            recordId={row.selection.recordId}
            runId={row.selection.runId}
          />
        </div>
      </PaneFrame>
    );
  if (row.kind === 'reply' && row.href)
    return (
      <Suspense fallback={null}>
        <ReplyMessage
          key={row.key}
          row={row}
          onGo={onGo}
          onRead={onRead}
          onDelete={onDelete}
          bar={bar}
        />
      </Suspense>
    );
  if (row.kind === 'mention' && row.href)
    return (
      <PaneFrame>
        <MentionBody
          key={row.key}
          row={row}
          onGo={onGo}
          head={(openLabel) => (
            <PaneHead
              {...common}
              kindLabel={t('inboxPage.kinds.mention')}
              primary={{ label: openLabel, to: row.href! }}
              titleTo={row.href!}
            />
          )}
        />
      </PaneFrame>
    );
  if (row.result)
    return (
      <PaneFrame>
        <ResultBody key={row.key} {...common} docLink={docLink} />
      </PaneFrame>
    );
  return (
    <PaneFrame>
      <NoticeBody key={row.key} {...common} target={target} />
    </PaneFrame>
  );
}

function forbidden(error: unknown): boolean {
  return (
    error instanceof ApiClientError && [401, 403, 404].includes(error.status)
  );
}

/**
 * A notice of an approval's end: how it ended, who did it and why (the comment of the person who returned it), and the
 * document's own summary read now with the viewer's right to it (the notice keeps neither).
 */
function ResultBody({
  row,
  docLink,
  onGo,
  origin,
  bar,
  onRead,
  onDelete,
}: {
  readonly row: InboxRow;
  readonly docLink: string | undefined;
  readonly onGo?: ((row: InboxRow, to: string) => void) | undefined;
  readonly origin?: ReturnType<typeof useOriginState> | undefined;
  readonly bar?: ReactNode;
  readonly onRead: (row: InboxRow, read: boolean) => void;
  readonly onDelete: (row: InboxRow) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const result = row.result!;
  const progress = useListData<{ data: readonly ProgressRound[] }>(
    progressPath(result.type, result.recordId),
  );
  const bundle = useListData<{ data: RecordPageBundle }>(
    bundlePath(result.type, result.recordId),
  );
  const round = progress.data?.data.find((item) => item.runId === result.runId);
  const outcome =
    round?.status === 'returned' || round?.status === 'approved'
      ? round.status
      : result.outcome;
  const returned = outcome === 'returned';
  // The one who decided: the last answer that ended the round (a no for a return, the last yes for an approval).
  const decided: { task: ProgressTask; level: string } | undefined = (
    round?.levels ?? []
  )
    .flatMap((level) =>
      level.tasks.map((task) => ({ task, level: level.title })),
    )
    .filter(
      ({ task }) =>
        task.decidedAt &&
        (returned
          ? task.status === 'rejected'
          : task.status === 'approved' || task.status === 'agreed'),
    )
    .sort((a, b) =>
      (b.task.decidedAt ?? '').localeCompare(a.task.decidedAt ?? ''),
    )[0];
  const comment = decided?.task.comment?.trim() || null;
  const record = bundle.data?.data;
  const recordRow = record?.record;
  const label =
    [recordRow?.number, recordRow?.code].find(
      (value): value is string => typeof value === 'string' && value !== '',
    ) ?? null;
  const typeName = record
    ? t(record.type.title, { defaultValue: record.type.title })
    : null;
  let money: number | undefined;
  for (const name of MONEY_FIELD_NAMES) {
    const value = recordRow?.[name];
    if (value != null && value !== '' && Number.isFinite(Number(value))) {
      money = Number(value);
      break;
    }
  }
  // A step's news (#294): who the round waits for now, each step named once after its people; "hoặc" when any one
  // of them is enough, at most two names.
  const waitingNames = (round?.levels ?? [])
    .filter((level) => level.status === 'active')
    .flatMap((level) => {
      const names = level.tasks
        .filter((task) => task.status === 'pending' && task.kind !== 'consult')
        .flatMap((task) => (task.assignee ? [task.assignee.name] : []));
      if (!names.length) return [];
      const open = level.groups.filter((group) => group.status === 'open');
      const any = open.length === 1 && open[0].mode === 'one';
      const joined =
        names.length === 1
          ? names[0]
          : names.length === 2
            ? t(`inboxPage.pane.${any ? 'either' : 'both'}`, {
                first: names[0],
                second: names[1],
              })
            : t(`inboxPage.pane.${any ? 'orPeople' : 'andPeople'}`, {
                names: names.slice(0, 2).join(', '),
                count: names.length - 2,
              });
      return [
        t('inboxPage.pane.waitingName', { name: joined, role: level.title }),
      ];
    })
    .join(', ');
  const who = personLine(
    t,
    returned ? 'returnedBy' : 'approvedBy',
    decided?.task.assignee?.name ?? null,
    decided?.level ?? null,
  );
  const creatorId =
    typeof recordRow?.createdById === 'string' ? recordRow.createdById : null;
  const creator = creatorId
    ? creatorId === round?.submitter?.id
      ? t('inboxPage.pane.you')
      : (record?.refs?.users?.[creatorId] ?? null)
    : null;
  const status = recordRow?.status;
  const createdAt =
    typeof recordRow?.createdAt === 'string' ? recordRow.createdAt : null;
  return (
    <>
      <PaneHead
        row={row}
        onGo={onGo}
        origin={origin}
        bar={bar}
        onRead={onRead}
        onDelete={onDelete}
        kindLabel={
          returned
            ? t('inboxPage.pane.kindReturned')
            : // The news of one step (#294): the round is still going.
              outcome === 'approved'
              ? t('inboxPage.pane.kindApproved')
              : t('inboxPage.pane.kindRunning')
        }
        meta={
          who && waitingNames && !returned && outcome !== 'approved'
            ? t('inboxPage.pane.thenWaiting', {
                line: who,
                names: waitingNames,
              })
            : who
        }
        primary={
          docLink
            ? {
                label: label
                  ? t('inboxPage.pane.openLabel', { label })
                  : t('inboxPage.row.openDocument'),
                to: docLink,
              }
            : undefined
        }
        titleTo={docLink}
      />
      <div className='grid gap-3.5'>
        {comment ? (
          <PaneCard
            data-slot='result-reason'
            title={
              returned
                ? t('inboxPage.pane.reasonReturned')
                : t('inboxPage.pane.reasonApproved')
            }
          >
            <p className='text-15 leading-relaxed whitespace-pre-wrap wrap-anywhere'>
              “{comment}”
            </p>
          </PaneCard>
        ) : null}
        <PaneCard
          data-slot='result-document'
          title={t('inboxPage.pane.document')}
        >
          {bundle.error && !record ? (
            <p className='text-sm text-muted-foreground'>
              {forbidden(bundle.error)
                ? t('inboxPage.pane.noAccess')
                : t('inboxPage.pane.documentFailed')}
            </p>
          ) : !record ? (
            <Skeleton className='h-20 w-full' />
          ) : (
            <PaneFacts>
              {typeName ? (
                <PaneFact label={t('inboxPage.pane.type')}>{typeName}</PaneFact>
              ) : null}
              {label ? (
                <PaneFact label={t('inboxPage.pane.number')}>{label}</PaneFact>
              ) : null}
              {isStatus(status) ? (
                <PaneFact label={t('inboxPage.pane.status')}>
                  <StatusBadge status={status} size='sm'>
                    {t(`docs.statuses.${status}`)}
                  </StatusBadge>
                </PaneFact>
              ) : null}
              {money !== undefined ? (
                <PaneFact label={t('inboxPage.pane.amount')}>
                  <span className='tabular-nums'>
                    {formatMoney(money, i18n.language)}
                  </span>
                </PaneFact>
              ) : null}
              {creator ? (
                <PaneFact label={t('inboxPage.pane.createdBy')}>
                  {createdAt ? `${creator}, ${momentDay(createdAt)}` : creator}
                </PaneFact>
              ) : null}
            </PaneFacts>
          )}
        </PaneCard>
      </div>
    </>
  );
}

const MAX_FILES = 20;

/**
 * A notice with no record of its own: its words in a card, or, for an export, its file (or, for several of one day, the
 * list of them, each with its time, rows and its own button; the head's first button takes the newest).
 */
function NoticeBody({
  row,
  target,
  onGo,
  origin,
  bar,
  onRead,
  onDelete,
}: {
  readonly row: InboxRow;
  readonly target: string | undefined;
  readonly onGo?: ((row: InboxRow, to: string) => void) | undefined;
  readonly origin?: ReturnType<typeof useOriginState> | undefined;
  readonly bar?: ReactNode;
  readonly onRead: (row: InboxRow, read: boolean) => void;
  readonly onDelete: (row: InboxRow) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const [now] = useState(Date.now);
  const members = row.members ?? (row.item ? [row.item] : []);
  const excelIds = members
    .map((item) => excelTaskOf(item))
    .filter((id): id is string => id !== null);
  const latest = useListData<{ data: ExcelTask }>(
    `excel/tasks/${encodeURIComponent(excelIds[0] ?? '')}`,
    { active: excelIds.length > 0 },
  );
  const task = latest.data?.data;
  const words =
    row.item?.body && row.item.body !== row.item.title
      ? row.item.body
      : excelIds.length > 0
        ? null
        : row.title;
  const download = (data: ExcelTask): void => {
    setBusy(true);
    void downloadTaskFile(api, data, 'file')
      .catch(() =>
        toaster.show({ type: 'error', title: t('excel.errors.download') }),
      )
      .finally(() => setBusy(false));
  };
  return (
    <>
      <PaneHead
        row={row}
        onGo={onGo}
        origin={origin}
        bar={bar}
        onRead={onRead}
        onDelete={onDelete}
        kindLabel={t(`inboxPage.kinds.${row.kind}`)}
        titleTo={target}
        primary={
          excelIds.length > 0
            ? {
                label:
                  excelIds.length > 1
                    ? t('inboxPage.pane.downloadLatest')
                    : t('inboxPage.row.download'),
                onClick: () => task && download(task),
                busy,
                disabled: !task || !task.hasFile,
              }
            : target
              ? { label: t('inboxPage.pane.openPage'), to: target }
              : undefined
        }
      />
      <div className='grid gap-3.5'>
        {words ? (
          <PaneCard
            data-slot='notice-words'
            title={t('inboxPage.drawer.untitled')}
          >
            <p className='text-15 leading-relaxed whitespace-pre-wrap wrap-anywhere'>
              {words}
            </p>
          </PaneCard>
        ) : null}
        {excelIds.length > 0 ? (
          <PaneCard
            data-slot='notice-files'
            title={t('inboxPage.pane.files', { count: excelIds.length })}
          >
            <ul className='grid divide-y'>
              {members.slice(0, MAX_FILES).map((item) => {
                const id = excelTaskOf(item);
                return id ? (
                  <FileRow
                    key={item.id}
                    taskId={id}
                    time={rowTime(item.createdAt, now, i18n.language, t)}
                  />
                ) : null;
              })}
            </ul>
            {members.length > MAX_FILES ? (
              <p className='pt-2 text-xs text-muted-foreground'>
                {t('inboxPage.pane.filesMore', {
                  count: members.length - MAX_FILES,
                })}
              </p>
            ) : null}
          </PaneCard>
        ) : null}
      </div>
    </>
  );
}

/** One file of an export: its time, how many rows, and its own button. */
function FileRow({
  taskId,
  time,
}: {
  readonly taskId: string;
  readonly time: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const task = useListData<{ data: ExcelTask }>(
    `excel/tasks/${encodeURIComponent(taskId)}`,
  );
  const data = task.data?.data;
  return (
    <li
      data-slot='file-row'
      className='grid grid-cols-[1fr_auto] items-center gap-3 py-2 text-sm first:pt-0 last:pb-0'
    >
      <span className='flex min-w-0 flex-col'>
        <span className='truncate font-medium'>
          {data?.fileName ?? t('inboxPage.drawer.noFileName')}
        </span>
        <span className='text-xs text-muted-foreground'>
          {time}
          {data && data.total !== null
            ? ` · ${t('inboxPage.pane.fileRows', { count: data.total })}`
            : ''}
        </span>
      </span>
      {task.error && !data ? (
        <span className='text-xs text-muted-foreground'>
          {t('inboxPage.pane.fileGone')}
        </span>
      ) : (
        <Button
          size='sm'
          variant='outline'
          data-action='download-file'
          disabled={!data || !data.hasFile || busy}
          onClick={() => {
            if (!data) return;
            setBusy(true);
            void downloadTaskFile(api, data, 'file')
              .catch(() =>
                toaster.show({
                  type: 'error',
                  title: t('excel.errors.download'),
                }),
              )
              .finally(() => setBusy(false));
          }}
        >
          <DownloadIcon data-icon='inline-start' />
          {t('inboxPage.pane.downloadOne')}
        </Button>
      )}
    </li>
  );
}
