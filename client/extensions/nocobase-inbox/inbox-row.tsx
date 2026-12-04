import { createUuid, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowUpRightIcon,
  CheckIcon,
  ClockIcon,
  DownloadIcon,
  InfoIcon,
} from 'lucide-react';
import {
  memo,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import { formatMoney } from '#components/approval/money';
import { workRefusal } from '#components/assignment/model';
import { downloadTaskFile, type ExcelTask } from '#components/excel/model';
import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { TONE_CLASSES } from '#components/tone';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { cn } from 'cn';

import { dueWords, rowTime } from './row-format.js';
import { kindIdentity } from './kind-identity.js';
import { excelTaskOf, type InboxRow } from './rows.js';

/** The square icon of a row, with the sender's initials at its corner when a person sent it. */
export function RowTile({
  row,
  compact = false,
}: {
  readonly row: InboxRow;
  /** The two-column list's narrow row: a smaller tile. */
  readonly compact?: boolean;
}): ReactElement {
  const { tone, icon } = kindIdentity(row.kind);
  return (
    <span className='relative shrink-0'>
      <span
        aria-hidden='true'
        className={cn(
          'inline-flex items-center justify-center rounded-lg',
          compact ? 'size-9 [&_svg]:size-4' : 'size-11 [&_svg]:size-5',
          TONE_CLASSES[tone].soft,
        )}
      >
        {icon}
      </span>
      {row.sender ? (
        <span className='absolute -right-1 -bottom-1 rounded-full ring-2 ring-background'>
          <PersonAvatar
            id={row.sender.id}
            name={row.sender.name}
            size={24}
            decorative
          />
        </span>
      ) : null}
    </span>
  );
}

export interface InboxRowViewProps {
  readonly row: InboxRow;
  readonly selected: boolean;
  readonly checked: boolean;
  readonly onOpen: (row: InboxRow) => void;
  /** A link opened in a new tab (Ctrl/Cmd-click, middle click): mark the row read, remember the place. */
  readonly onFollow: (row: InboxRow) => void;
  /** Goes to a record from the row (marks it read, remembers the place, keeps the row as the one Back returns to). */
  readonly onGo: (row: InboxRow, to: string) => void;
  /**
   * The Inbox's two-column layout (laptop and wider, inbox.md rule 19): a row selects into the reading pane, its
   * actions sit under it, nothing of the row depends on the address, so a selection redraws two rows.
   */
  readonly pane: boolean;
  /** Where the document a task, work item or round is about opens; undefined when it has no page. */
  readonly docHref: (type: string, id: string) => string | undefined;
  readonly onCheck: (row: InboxRow, checked: boolean) => void;
  readonly onApprove: (row: InboxRow) => void;
  readonly onChanged: () => void;
}

/** A click the page handles itself: the main button without a modifier (those open a new tab in the browser). */
function plainClick(event: ReactMouseEvent): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

/** A small grey particular under a title: the amount, a deadline, "N lần". */
function MetaChip({
  tone,
  strong,
  className,
  children,
}: {
  readonly tone?: 'danger';
  readonly strong?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <span
      className={cn(
        'inline-flex h-[1.375rem] shrink-0 items-center gap-1 rounded-md px-1.5 text-xs whitespace-nowrap',
        tone === 'danger'
          ? 'bg-destructive/10 font-semibold text-destructive'
          : 'bg-muted text-foreground/80',
        strong && 'font-semibold tabular-nums',
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * One row of the list (docs/design/inbox-redo.md, direction A): the checkbox and unread dot, the type's icon, the
 * title with its particulars (amount, due, how many times), the time and the one action the row offers on a desktop
 * (Duyệt, Nhận việc, Tải tệp) or, when nothing is left to do, its state. Hover only changes the background; a phone
 * has no action here, the row opens the detail where the buttons are.
 */
function InboxRowViewBase({
  row,
  selected,
  checked,
  onOpen,
  onFollow,
  onGo,
  pane,
  docHref,
  onCheck,
  onApprove,
  onChanged,
}: InboxRowViewProps): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const handled = row.statusKey !== null || row.decision === 'approved';
  const emphasised = row.unread || row.needsAction;
  const [now] = useState(Date.now);
  const due = dueWords(row.dueAt, row.overdue, now, language, t);
  const overlay =
    "after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset";
  const docLink = row.doc ? docHref(row.doc.type, row.doc.id) : undefined;
  const titleText = (
    <>
      {row.title}
      {row.unread ? (
        <span className='sr-only'> {t('inboxPage.row.unread')}</span>
      ) : null}
    </>
  );
  const titleClass = cn(
    'line-clamp-2 min-w-0 text-[0.9375rem] leading-snug wrap-anywhere',
    emphasised ? 'font-semibold' : 'font-medium',
    handled && 'text-muted-foreground',
  );
  const countChip =
    row.count > 1 ? (
      <MetaChip strong>
        {t('inboxPage.row.times', { count: row.count })}
      </MetaChip>
    ) : null;
  const meta = (
    <span className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground'>
      {row.sentence ? (
        <span className='max-w-full min-w-0 truncate'>{row.sentence}</span>
      ) : null}
      {row.decision === 'approved' ? (
        <StatusBadge tone='success' size='sm'>
          {t('approval.taskStatus.approved')}
        </StatusBadge>
      ) : null}
      {row.statusKey ? (
        <StatusBadge tone='neutral' size='sm'>
          {t(row.statusKey)}
        </StatusBadge>
      ) : null}
      {row.amount !== null ? (
        <MetaChip strong>{formatMoney(row.amount, language)}</MetaChip>
      ) : null}
      {due && (row.needsAction || due.overdue) ? (
        <MetaChip tone={due.overdue ? 'danger' : undefined}>
          <ClockIcon className='size-3' aria-hidden='true' />
          {due.text}
        </MetaChip>
      ) : null}
      {row.work?.status === 'queued' ? (
        <StatusBadge tone='info' size='sm'>
          {t('inboxPage.row.queue')}
        </StatusBadge>
      ) : null}
    </span>
  );
  // A notice with a page of its own is a real link (owner 2026-12-04: the record of a row is one action away): Enter,
  // a tap, Ctrl/Cmd-click and the middle button all follow it. A row about a document keeps the drawer (or, in the
  // two-column layout, the reading pane), where the decision is made, and its title is the real link to the document.
  // A plain click never lets the browser navigate: the page decides (`onGo` keeps the row Back returns to), and a
  // click with a modifier is left to the browser (a new tab) after the row counts as read.
  const go =
    (to: string) =>
    (event: ReactMouseEvent): void => {
      if (!plainClick(event)) {
        onFollow(row);
        return;
      }
      event.preventDefault();
      onGo(row, to);
    };
  const mainClass = cn(
    'grid min-w-0 flex-1 cursor-pointer gap-1 text-left outline-none',
    overlay,
  );
  const main = row.href ? (
    <Link
      to={row.href}
      data-slot='row-link'
      aria-current={selected ? 'true' : undefined}
      className={mainClass}
      onClick={(event) => {
        if (pane && plainClick(event)) {
          event.preventDefault();
          onOpen(row);
        } else go(row.href!)(event);
      }}
    >
      <span className='flex min-w-0 items-baseline gap-2'>
        <span className={titleClass}>{titleText}</span>
        {countChip}
      </span>
      {meta}
    </Link>
  ) : docLink ? (
    <div className='grid min-w-0 flex-1 gap-1'>
      <span className='flex min-w-0 items-baseline gap-2'>
        <Link
          to={docLink}
          data-slot='document-link'
          className={cn(
            titleClass,
            'relative z-10 rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring',
          )}
          onClick={go(docLink)}
        >
          {titleText}
        </Link>
        {countChip}
      </span>
      <button
        type='button'
        data-slot='row-select'
        aria-current={selected ? 'true' : undefined}
        aria-label={row.title}
        className={mainClass}
        onClick={() => onOpen(row)}
      >
        {meta}
      </button>
    </div>
  ) : (
    <button
      type='button'
      data-slot='row-select'
      aria-current={selected ? 'true' : undefined}
      className={mainClass}
      onClick={() => onOpen(row)}
    >
      <span className='flex min-w-0 items-baseline gap-2'>
        <span className={titleClass}>{titleText}</span>
        {countChip}
      </span>
      {meta}
    </button>
  );
  const timeNode = (
    <time
      className='text-xs whitespace-nowrap text-muted-foreground tabular-nums max-md:self-start'
      dateTime={row.at}
      title={new Date(row.at).toLocaleString(language)}
    >
      {rowTime(row.at, now, language, t)}
    </time>
  );
  const action = (
    <RowAction
      row={row}
      pane={pane}
      docLink={docLink}
      onOpen={onOpen}
      onGo={onGo}
      onApprove={onApprove}
      onChanged={onChanged}
    />
  );
  return (
    <li
      data-inbox-row={row.key}
      data-selected={selected ? 'true' : undefined}
      data-unread={row.unread ? 'true' : undefined}
      className={cn(
        'group relative flex min-h-[4.75rem] gap-3 py-3 [content-visibility:auto] [contain-intrinsic-size:auto_76px]',
        pane
          ? 'items-start gap-2.5 px-3'
          : 'items-center px-4 md:gap-3.5 md:px-6',
        selected ? 'bg-accent' : 'hover:bg-hover',
        checked && !selected && 'bg-accent',
      )}
    >
      <span className={cn('hidden shrink-0 md:block', pane && 'pt-2.5')}>
        <Checkbox
          checked={checked}
          aria-label={t('inboxPage.row.select', { title: row.title })}
          className='relative z-10'
          onCheckedChange={(value) => onCheck(row, value === true)}
        />
      </span>
      <span
        aria-hidden='true'
        data-slot='unread-dot'
        className={cn(
          'absolute top-3 left-2 size-2 rounded-full md:static md:shrink-0',
          pane && 'md:mt-4',
          row.unread ? 'bg-primary' : 'bg-transparent',
        )}
      />
      <RowTile row={row} compact={pane} />
      {pane ? (
        // The narrow row: the title and what it says, then its actions under them; the time stays at the corner.
        <div className='grid min-w-0 flex-1 gap-1.5'>
          {main}
          <span
            data-slot='row-actions'
            className='relative z-10 flex min-h-0 flex-wrap items-center gap-1.5 empty:hidden'
          >
            {action}
          </span>
        </div>
      ) : (
        main
      )}
      {pane ? (
        timeNode
      ) : (
        <div className='flex shrink-0 flex-col items-end gap-1.5 self-center md:min-w-[9.5rem] md:self-center'>
          {timeNode}
          {row.href ? (
            // A phone's way to read the message of a row whose tap opens its page (owner 2026-12-04): one button of a
            // touch size at the end of the row; the same peek the desktop arrow does.
            <Button
              size='icon'
              variant='ghost'
              data-action='peek'
              data-slot='peek-phone'
              className='relative z-10 -mt-1 -mr-2 size-11 md:hidden'
              aria-label={t('inboxPage.row.peek')}
              onClick={() => onOpen(row)}
            >
              <InfoIcon />
            </Button>
          ) : null}
          <span className='relative z-10 hidden min-h-[1.875rem] items-center justify-end gap-1.5 md:flex'>
            {action}
          </span>
        </div>
      )}
    </li>
  );
}

export const InboxRowView = memo(InboxRowViewBase);

/**
 * The row's one action on a desktop. Every kind has a clear one or says why it has none: an approval waiting on me
 * offers Xem and Duyệt; one already approved (inside its undo window) says "Đã duyệt"; pool work offers Nhận việc and
 * work I already hold says "Đã nhận"; an export offers Tải tệp; what is done offers Xem. A plain notice has nothing
 * to do, the row itself opens it. A notice with a page of its own offers Mở (and an arrow to read it in the drawer).
 */
function RowAction({
  row,
  pane,
  docLink,
  onOpen,
  onGo,
  onApprove,
  onChanged,
}: {
  readonly row: InboxRow;
  readonly pane: boolean;
  /** Where the document of an approval, work item or round opens, when it has a page. */
  readonly docLink: string | undefined;
  readonly onOpen: (row: InboxRow) => void;
  readonly onGo: (row: InboxRow, to: string) => void;
  readonly onApprove: (row: InboxRow) => void;
  readonly onChanged: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const target = row.href ?? docLink;
  // "Mở": the row's record, a real link (a new tab with Ctrl/Cmd).
  const openButton = target ? (
    <Button
      size='sm'
      variant='outline'
      data-action='open'
      nativeButton={false}
      render={
        <Link
          to={target}
          onClick={(event) => {
            if (!plainClick(event)) return;
            event.preventDefault();
            onGo(row, target);
          }}
        />
      }
    >
      {t('inboxPage.row.open')}
      <ArrowUpRightIcon data-icon='inline-end' />
    </Button>
  ) : null;
  // A notice with a page of its own: "Mở" leads there (the row does too); the arrow shows the message in the drawer
  // for the one that is long, without leaving the list. In the two-column layout the row itself shows it in the pane.
  if (row.href && pane) return openButton;
  if (row.href)
    return (
      <>
        <Button
          size='icon-sm'
          variant='ghost'
          data-action='peek'
          aria-label={t('inboxPage.row.peek')}
          title={t('inboxPage.row.peek')}
          onClick={() => onOpen(row)}
        >
          <InfoIcon />
        </Button>
        {openButton}
      </>
    );
  // The row itself shows its content in the pane, so "Xem" gives way to "Mở" (the record) there.
  const view = pane ? (
    openButton
  ) : (
    <Button
      size='sm'
      variant='outline'
      data-action='view'
      onClick={() => onOpen(row)}
    >
      {t('inboxPage.row.view')}
    </Button>
  );
  if (row.kind === 'approval') {
    if (row.decision === 'approved')
      return (
        <StatusBadge tone='success'>
          {t('approval.taskStatus.approved')}
        </StatusBadge>
      );
    if (row.needsAction && row.task?.kind !== 'consult')
      return (
        <>
          {view}
          <Button
            size='sm'
            data-action='approve'
            onClick={() => onApprove(row)}
          >
            <CheckIcon data-icon='inline-start' />
            {t('approval.decide.approve')}
          </Button>
        </>
      );
    return view;
  }
  if (row.kind === 'work' && row.work) {
    const work = row.work;
    if (work.status === 'queued' && work.queueKind === 'pool')
      return (
        <Button
          size='sm'
          disabled={busy}
          data-action='claim'
          onClick={() => {
            setBusy(true);
            void api
              .request({
                path: `work/items/${encodeURIComponent(work.id)}/claim`,
                method: 'POST',
                json: {},
                headers: { 'Idempotency-Key': `${Date.now()}.${createUuid()}` },
              })
              .then(() => {
                toaster.show({
                  type: 'success',
                  title: t('assignment.done.claim'),
                });
              })
              .catch((error: unknown) =>
                toaster.show({
                  type: 'error',
                  title: t(workRefusal(error).key),
                }),
              )
              .finally(() => {
                setBusy(false);
                onChanged();
              });
          }}
        >
          {t('inboxPage.row.claim')}
        </Button>
      );
    if (work.status === 'assigned')
      return (
        <>
          <StatusBadge tone='info'>{t('inboxPage.row.received')}</StatusBadge>
          {view}
        </>
      );
    return view;
  }
  if (row.kind === 'sent') return view;
  const excel = row.item ? excelTaskOf(row.item) : null;
  if (excel)
    return (
      <Button
        size='sm'
        variant='outline'
        disabled={busy}
        data-action='download'
        onClick={() => {
          setBusy(true);
          void api
            .request<{ data: ExcelTask }>({
              path: `excel/tasks/${encodeURIComponent(excel)}`,
            })
            .then(({ data }) => downloadTaskFile(api, data, 'file'))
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
        {t('inboxPage.row.download')}
      </Button>
    );
  return null;
}
