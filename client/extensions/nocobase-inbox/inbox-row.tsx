import { createUuid, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  BellIcon,
  CheckIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  SendIcon,
} from 'lucide-react';
import { memo, useState, type ReactElement } from 'react';

import { formatMoney } from '#components/approval/money';
import { workRefusal } from '#components/assignment/model';
import { downloadTaskFile, type ExcelTask } from '#components/excel/model';
import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { TONE_CLASSES, type Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { cn } from 'cn';

import { relativeTime } from './model.js';
import { excelTaskOf, type InboxRow } from './rows.js';

/** The tone and icon of a row's type: Duyệt amber, Phân việc blue, Excel teal, the rest violet, "Đã gửi" lime. */
function rowIdentity(row: InboxRow): {
  readonly tone: Tone;
  readonly icon: ReactElement;
} {
  switch (row.kind) {
    case 'approval':
      return { tone: 'amber', icon: <ClipboardCheckIcon /> };
    case 'work':
      return { tone: 'blue', icon: <ClipboardListIcon /> };
    case 'sent':
      return { tone: 'lime', icon: <SendIcon /> };
    case 'info':
      return row.item && excelTaskOf(row.item)
        ? { tone: 'teal', icon: <FileSpreadsheetIcon /> }
        : { tone: 'violet', icon: <BellIcon /> };
  }
}

/** The square icon of a row, with the sender's initials at its corner when a person sent it. */
export function RowTile({ row }: { readonly row: InboxRow }): ReactElement {
  const { tone, icon } = rowIdentity(row);
  return (
    <span className='relative shrink-0'>
      <span
        aria-hidden='true'
        className={cn(
          'inline-flex size-11 items-center justify-center rounded-lg [&_svg]:size-5',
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
  readonly onCheck: (row: InboxRow, checked: boolean) => void;
  readonly onApprove: (row: InboxRow) => void;
  readonly onChanged: () => void;
}

/**
 * One row of the list (docs/design/inbox-redo.md, direction A): the checkbox and unread dot, the type's icon, the
 * title with its particulars (amount, due, how many times), the time and the one action the row offers on a desktop
 * (Duyệt, Nhận việc, Tải tệp). Hover only changes the background; a phone has no action here, the row opens the
 * detail where the buttons are.
 */
function InboxRowViewBase({
  row,
  selected,
  checked,
  onOpen,
  onCheck,
  onApprove,
  onChanged,
}: InboxRowViewProps): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const handled = row.statusKey !== null || row.decision === 'approved';
  const emphasised = row.unread || row.needsAction;
  return (
    <li
      data-inbox-row={row.key}
      data-selected={selected ? 'true' : undefined}
      data-unread={row.unread ? 'true' : undefined}
      className={cn(
        'group relative flex min-h-[4.5rem] items-center gap-3 px-3 py-2.5 [content-visibility:auto] [contain-intrinsic-size:auto_72px] md:px-5',
        selected ? 'bg-hover' : 'hover:bg-hover',
        checked && !selected && 'bg-hover',
      )}
    >
      <span className='hidden w-5 shrink-0 md:block'>
        <Checkbox
          checked={checked}
          aria-label={t('inboxPage.row.select', { title: row.title })}
          className={cn(
            'relative z-10',
            // Anything checked (`data-picking` on the list) keeps every checkbox visible, without a prop that would redraw each row.
            checked
              ? undefined
              : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 group-data-[picking=true]/list:opacity-100',
          )}
          onCheckedChange={(value) => onCheck(row, value === true)}
        />
      </span>
      <span
        aria-hidden='true'
        className={cn(
          'size-2 shrink-0 rounded-full',
          row.unread ? 'bg-primary' : 'bg-transparent',
        )}
      />
      <RowTile row={row} />
      <button
        type='button'
        aria-current={selected ? 'true' : undefined}
        className="grid min-w-0 flex-1 cursor-pointer gap-1 text-left outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
        onClick={() => onOpen(row)}
      >
        <span className='flex min-w-0 items-baseline gap-2'>
          <span
            className={cn(
              'line-clamp-2 min-w-0 text-[0.9375rem] leading-snug wrap-anywhere',
              emphasised ? 'font-semibold' : 'font-medium',
              handled && 'text-muted-foreground',
            )}
          >
            {row.title}
            {row.unread ? (
              <span className='sr-only'>
                {' '}
                {t('inboxPage.row.unread')}
              </span>
            ) : null}
          </span>
          {row.count > 1 ? (
            <span
              className='shrink-0 text-xs text-muted-foreground tabular-nums'
              title={t('inboxPage.row.times', { count: row.count })}
            >
              {t('inboxPage.row.times', { count: row.count })}
            </span>
          ) : null}
        </span>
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
            <StatusBadge
              tone={row.task ? 'neutral' : 'neutral'}
              size='sm'
            >
              {t(row.statusKey)}
            </StatusBadge>
          ) : null}
          {row.amount !== null ? (
            <StatusBadge tone='neutral' size='sm' className='tabular-nums'>
              {formatMoney(row.amount, language)}
            </StatusBadge>
          ) : null}
          {row.overdue ? (
            <StatusBadge tone='danger' size='sm'>
              {t('inboxPage.row.overdue')}
            </StatusBadge>
          ) : row.dueAt && row.needsAction ? (
            <StatusBadge tone='warning' size='sm'>
              {t('inboxPage.row.due', {
                when: new Date(row.dueAt).toLocaleDateString(language),
              })}
            </StatusBadge>
          ) : null}
          {row.work?.status === 'queued' ? (
            <StatusBadge tone='info' size='sm'>
              {t('inboxPage.row.queue')}
            </StatusBadge>
          ) : null}
        </span>
      </button>
      <time
        className='shrink-0 self-start pt-0.5 text-xs text-muted-foreground tabular-nums'
        dateTime={row.at}
        title={new Date(row.at).toLocaleString(language)}
      >
        {relativeTime(row.at, language)}
      </time>
      <span className='relative z-10 hidden shrink-0 md:block md:min-w-[5.5rem] md:text-right'>
        <RowAction row={row} onApprove={onApprove} onChanged={onChanged} />
      </span>
    </li>
  );
}

export const InboxRowView = memo(InboxRowViewBase);

/** The row's one action on a desktop: Duyệt, Nhận việc or Tải tệp; nothing for the rest (the row opens the detail). */
function RowAction({
  row,
  onApprove,
  onChanged,
}: {
  readonly row: InboxRow;
  readonly onApprove: (row: InboxRow) => void;
  readonly onChanged: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  if (
    row.kind === 'approval' &&
    row.needsAction &&
    row.decision !== 'approved' &&
    row.task?.kind !== 'consult'
  )
    return (
      <Button size='sm' data-action='approve' onClick={() => onApprove(row)}>
        <CheckIcon data-icon='inline-start' />
        {t('approval.decide.approve')}
      </Button>
    );
  if (
    row.kind === 'work' &&
    row.work?.status === 'queued' &&
    row.work.queueKind === 'pool'
  )
    return (
      <Button
        size='sm'
        variant='outline'
        disabled={busy}
        data-action='claim'
        onClick={() => {
          setBusy(true);
          void api
            .request({
              path: `work/items/${encodeURIComponent(row.work!.id)}/claim`,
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
        {t('assignment.actions.claim')}
      </Button>
    );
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
