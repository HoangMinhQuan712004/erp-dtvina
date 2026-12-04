import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  MailIcon,
  MailOpenIcon,
  Trash2Icon,
} from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { useOriginState } from '#lib/return-origin';

import { ApprovalProgress } from '#components/approval/approval-progress';
import { WorkPanel } from '#components/assignment/work-panel';
import { downloadTaskFile, type ExcelTask } from '#components/excel/model';
import { useDrawerHeadControls } from '#components/drawer-head';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { useListData } from '#hooks/use-list-data';

import { useRefreshWork } from '#components/assignment/model';
import { useRefreshApprovals } from '../../pages/approval/inbox-model.js';
import { ApprovalDrawerContent } from './approval-drawer.js';
import { rowTime } from './row-format.js';
import { RecordLink } from './inbox-link.js';
import { MentionBody } from './mention-body.js';
import { RowTile } from './inbox-row.js';
import { useDocumentHref } from './use-document-href.js';
import { excelTaskOf, type InboxRow } from './rows.js';

export interface InboxDrawerProps {
  readonly row: InboxRow;
  /** Where closing goes: the page's address without the selection. */
  readonly closeTo: string;
  readonly hasPrevious: boolean;
  readonly hasNext: boolean;
  /** Where the row stands in the list the person sees ("1 trên 4"); 0 when it is not in it. */
  readonly position: number;
  readonly total: number;
  readonly onStep: (step: -1 | 1) => void;
  /** The task is already approved and waits out its undo window. */
  readonly approved: boolean;
  readonly onApprove: (comment: string, andNext: boolean) => void;
  readonly onRead: (row: InboxRow, read: boolean) => void;
  readonly onDelete: (row: InboxRow) => void;
  /** Whether a decision on the next task exists to move to. */
  readonly canGoNext: boolean;
  /**
   * Set in the two-column layout, where this body fills the reading pane instead of a drawer: links to the record go
   * through the page (so Back returns to this row), the title is a link and the step arrows are left out (J and K).
   */
  readonly onGo?: (row: InboxRow, to: string) => void;
}

/**
 * What a row opens: the detail in a drawer docked to the right (docs/design/drawer.md), with ‹ › to step through the
 * list, the read and delete actions of the messages behind the row, and the body of what it is about. The address
 * keeps `?approvalTask=`, `?workItem=` or `?item=`, so a link opens the same drawer.
 */
export function InboxDrawer({
  row,
  closeTo,
  ...props
}: InboxDrawerProps): ReactElement {
  const { t } = useTranslation();
  return (
    <RouteDrawer
      bare
      title={row.title}
      description={t('inboxPage.drawer.description')}
      closeTo={closeTo}
      resizeKey='inbox'
    >
      <DrawerBody row={row} {...props} />
    </RouteDrawer>
  );
}

export function DrawerBody({
  row,
  hasPrevious,
  hasNext,
  position,
  total,
  onStep,
  approved,
  onApprove,
  canGoNext,
  onRead,
  onDelete,
  onGo,
}: Omit<InboxDrawerProps, 'closeTo'>): ReactElement {
  const { t, i18n } = useTranslation();
  const drawer = useDrawerHeadControls();
  const [now] = useState(Date.now);
  const refreshApprovals = useRefreshApprovals();
  const refreshWork = useRefreshWork();
  const hasMessages = row.itemIds.length > 0;
  const docHref = useDocumentHref();
  const docLink = row.doc ? docHref(row.doc.type, row.doc.id) : undefined;
  const origin = useOriginState(t('inboxPage.title'));
  const pane = onGo !== undefined;
  // A link to the record: in a drawer it carries the origin; in the pane the page makes the origin (the row stays
  // selected), and a click with a modifier is left to the browser.
  const recordLink = (to: string, className?: string, children?: ReactNode) => (
    <RecordLink
      to={to}
      row={row}
      origin={origin}
      onGo={onGo}
      className={className}
    >
      {children}
    </RecordLink>
  );
  // The document's own page is one clear button right under the head (owner 2026-12-04): the drawer is where the
  // decision is made, the page is where the document is read in full.
  const openDocument = docLink ? (
    <div
      data-slot='inbox-drawer-open-document'
      className='flex shrink-0 items-center border-b px-3 py-2 md:px-4'
    >
      <Button
        variant='outline'
        className='w-full pointer-coarse:min-h-11 sm:w-auto'
        nativeButton={false}
        render={recordLink(docLink)}
      >
        {t('inboxPage.row.openDocument')}
        <ArrowUpRightIcon data-icon='inline-end' />
      </Button>
    </div>
  ) : null;
  const head = (subtitle: string | null): ReactNode => (
    <>
      <header
        data-slot='inbox-drawer-head'
        className='flex shrink-0 items-center gap-2 border-b px-3 py-3 md:px-4'
      >
        {drawer?.start}
        <span className='max-sm:hidden'>
          <RowTile row={row} />
        </span>
        <div className='flex min-w-0 flex-1 flex-col'>
          <h2 className='truncate text-base leading-snug font-semibold'>
            {pane && (row.href ?? docLink)
              ? recordLink(
                  (row.href ?? docLink)!,
                  'rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring',
                  row.title,
                )
              : row.title}
          </h2>
          <span className='truncate text-xs text-muted-foreground'>
            {subtitle ?? (
              <>
                {t(`inboxPage.kinds.${row.kind}`)}{' '}
                <time dateTime={row.at}>
                  {rowTime(row.at, now, i18n.language, t)}
                </time>
              </>
            )}
          </span>
        </div>
        <div className='flex shrink-0 items-center gap-0.5'>
          {!pane && position > 0 && total > 1 ? (
            <span
              data-testid='inbox-drawer-position'
              className='mr-1 hidden text-xs whitespace-nowrap text-muted-foreground tabular-nums sm:inline'
            >
              {t('inboxPage.drawer.position', { index: position, total })}
            </span>
          ) : null}
          {pane ? null : (
            <>
              <HeadAction
                label={t('inboxPage.drawer.previous')}
                disabled={!hasPrevious}
                onClick={() => onStep(-1)}
              >
                <ChevronUpIcon />
              </HeadAction>
              <HeadAction
                label={t('inboxPage.drawer.next')}
                disabled={!hasNext}
                onClick={() => onStep(1)}
              >
                <ChevronDownIcon />
              </HeadAction>
            </>
          )}
          {hasMessages ? (
            <>
              <HeadAction
                label={
                  row.unread
                    ? t('inboxPage.actions.markRead')
                    : t('inboxPage.actions.markUnread')
                }
                onClick={() => onRead(row, row.unread)}
              >
                {row.unread ? <MailOpenIcon /> : <MailIcon />}
              </HeadAction>
              <HeadAction
                label={t('inboxPage.actions.delete')}
                onClick={() => onDelete(row)}
              >
                <Trash2Icon />
              </HeadAction>
            </>
          ) : null}
          {drawer?.end}
        </div>
      </header>
      {openDocument}
    </>
  );
  if (row.selection.kind === 'task')
    return (
      <ApprovalDrawerContent
        key={row.selection.id}
        row={row}
        approved={approved}
        hasNext={canGoNext}
        onApprove={onApprove}
        onDecided={refreshApprovals}
        head={head}
      />
    );
  let body: ReactNode;
  if (row.selection.kind === 'work')
    body = (
      <WorkPanel
        key={row.selection.id}
        itemId={row.selection.id}
        onChanged={refreshWork}
      />
    );
  else if (row.selection.kind === 'run')
    body = (
      <div className='grid content-start gap-4 p-4'>
        <ApprovalProgress
          type={row.selection.type}
          recordId={row.selection.recordId}
          runId={row.selection.runId}
        />
      </div>
    );
  else if (row.kind === 'mention' && row.href)
    body = <MentionBody key={row.key} row={row} onGo={onGo} />;
  else body = <MessageBody row={row} onGo={onGo} />;
  return (
    <div className='flex h-full min-h-0 flex-col'>
      {head(null)}
      <div className='min-h-0 flex-1 overflow-y-auto'>{body}</div>
    </div>
  );
}

function HeadAction({
  label,
  disabled,
  onClick,
  children,
}: {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            className='pointer-coarse:size-11'
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side='bottom'>{label}</TooltipContent>
    </Tooltip>
  );
}

/** A plain notification: what it says, the way to what it is about, and the file card of an export. */
function MessageBody({
  row,
  onGo,
}: {
  readonly row: InboxRow;
  readonly onGo?: (row: InboxRow, to: string) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const origin = useOriginState(t('inboxPage.title'));
  const item = row.item;
  // Notices merged into one row (inbox.md rule 21) each hold a file: the drawer lists them all, newest first.
  const excelIds = (row.members ?? (item ? [item] : []))
    .map((member) => excelTaskOf(member))
    .filter((id): id is string => id !== null)
    .slice(0, 20);
  return (
    <div className='grid min-w-0 grid-cols-1 content-start gap-4 p-5'>
      {row.href ? (
        <Button
          size='lg'
          data-action='open-target'
          className='w-full pointer-coarse:min-h-12 sm:w-fit'
          nativeButton={false}
          render={
            <RecordLink to={row.href} row={row} origin={origin} onGo={onGo} />
          }
        >
          {t(
            `inboxPage.drawer.openTarget.${row.kind === 'mention' ? 'mention' : 'other'}`,
          )}
          <ArrowUpRightIcon data-icon='inline-end' />
        </Button>
      ) : null}
      <p className='text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere'>
        {item?.body && item.body !== item.title ? item.body : row.title}
      </p>
      <dl className='grid gap-x-4 gap-y-1 text-sm text-muted-foreground sm:grid-cols-[auto_1fr]'>
        <dt>{t('inboxPage.drawer.received')}</dt>
        <dd>
          <time dateTime={row.at}>
            {new Date(row.at).toLocaleString(i18n.language)}
          </time>
        </dd>
        {row.count > 1 ? (
          <>
            <dt>{t('inboxPage.drawer.repeated')}</dt>
            <dd>{t('inboxPage.row.times', { count: row.count })}</dd>
          </>
        ) : null}
      </dl>
      {excelIds.map((id) => (
        <FileCard key={id} taskId={id} />
      ))}
    </div>
  );
}

/** An export's file: its name, size in rows and a "Tải tệp" button (the Hộp thư mockup's file card). */
function FileCard({ taskId }: { readonly taskId: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const task = useListData<{ data: ExcelTask }>(
    `excel/tasks/${encodeURIComponent(taskId)}`,
  );
  const data = task.data?.data;
  if (task.error && !data)
    return (
      <p role='alert' className='text-sm text-muted-foreground'>
        {t('inboxPage.drawer.fileFailed')}
      </p>
    );
  if (!data) return <Skeleton className='h-16 w-full' />;
  return (
    <div className='flex min-w-0 items-center gap-3 rounded-lg border p-3'>
      <span
        aria-hidden='true'
        className='inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-tone-teal-surface text-tone-teal-foreground [&_svg]:size-5'
      >
        <FileSpreadsheetIcon />
      </span>
      <div className='flex min-w-0 flex-1 flex-col'>
        <span className='truncate text-sm font-medium'>
          {data.fileName ?? t('inboxPage.drawer.noFileName')}
        </span>
        <span className='text-xs text-muted-foreground'>
          {data.total !== null
            ? t('inboxPage.drawer.rows', { count: data.total })
            : ''}
        </span>
      </div>
      <Button
        disabled={busy || !data.hasFile}
        data-action='download'
        onClick={() => {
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
        {t('inboxPage.row.download')}
      </Button>
    </div>
  );
}
