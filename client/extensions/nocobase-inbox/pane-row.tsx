import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowUpRightIcon,
  CheckIcon,
  ClockIcon,
  DownloadIcon,
  HandIcon,
} from 'lucide-react';
import {
  memo,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import { operationKey } from '#lib/server-clock';
import { formatMoney } from '#components/approval/money';
import { workRefusal } from '#components/assignment/model';
import { downloadTaskFile, type ExcelTask } from '#components/excel/model';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { cn } from 'cn';

import { useDecideRefusals } from '#components/approval/decide-refused';
import { MetaChip, RowTile, type InboxRowViewProps } from './inbox-row.js';
import { dueWords, plainClick, rowTime } from './row-format.js';
import { excelTaskOf, type InboxRow } from './rows.js';
import { momentText } from '#lib/day-text';

/** A small icon button of the two-column row: it shows only on hover, selection or keyboard focus (inbox.md rule 21). */
function RowIconButton({
  label,
  children,
  ...rest
}: {
  readonly label: string;
  readonly children: ReactNode;
} & Omit<
  ComponentProps<typeof Button>,
  'children' | 'size' | 'variant' | 'aria-label' | 'title'
>): ReactElement {
  return (
    <Button
      size='icon-sm'
      variant='outline'
      className='size-7 bg-background'
      aria-label={label}
      title={label}
      {...rest}
    >
      {children}
    </Button>
  );
}

/**
 * The icon buttons of a two-column row, drawn only on hover, on the selected row and while a button has the keyboard
 * (Duyệt, Nhận việc, Tải tệp, Mở); each has its label read aloud and as a tooltip (`title`: a Tooltip per row would
 * mount a provider for every row of a long list). Nothing else is permanent on the row.
 */
function PaneActions({
  row,
  target,
  onGo,
  onApprove,
  onChanged,
}: {
  readonly row: InboxRow;
  readonly target: string | undefined;
  readonly onGo: (row: InboxRow, to: string) => void;
  readonly onApprove: (row: InboxRow) => void;
  readonly onChanged: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const open = target ? (
    <RowIconButton
      label={t('inboxPage.row.open')}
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
      <ArrowUpRightIcon />
    </RowIconButton>
  ) : null;
  let leading: ReactNode = null;
  if (
    row.kind === 'approval' &&
    row.decision !== 'approved' &&
    row.needsAction &&
    row.task?.kind !== 'consult'
  )
    leading = (
      <RowIconButton
        label={t('approval.decide.approve')}
        data-action='approve'
        onClick={() => onApprove(row)}
      >
        <CheckIcon />
      </RowIconButton>
    );
  else if (
    row.kind === 'work' &&
    row.work?.status === 'queued' &&
    row.work.queueKind === 'pool'
  ) {
    const work = row.work;
    leading = (
      <RowIconButton
        label={t('inboxPage.row.claim')}
        data-action='claim'
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void api
            .request({
              path: `work/items/${encodeURIComponent(work.id)}/claim`,
              method: 'POST',
              json: {},
              headers: { 'Idempotency-Key': operationKey() },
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
        <HandIcon />
      </RowIconButton>
    );
  } else {
    const excel = row.item ? excelTaskOf(row.item) : null;
    if (excel)
      leading = (
        <RowIconButton
          label={t('inboxPage.row.download')}
          data-action='download'
          disabled={busy}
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
          <DownloadIcon />
        </RowIconButton>
      );
  }
  if (!leading && !open) return null;
  return (
    <>
      {leading}
      {open}
    </>
  );
}

/**
 * One row of the two-column list as the v3 mockup draws it (docs/design/inbox-redo.md, section 12): about 56 px, a
 * title and one line under it (who or what, then the amount and the deadline), the unread dot, a 32 px tile, the time
 * at the right and, in the time's place on hover, on the selected row or under the keyboard, the icon buttons. The check
 * box takes the tile's place the same way (as Gmail does) so no column stays empty. A plain click shows the row in the
 * pane; Ctrl/Cmd-click opens its record in a new tab because the row is a real link to it. Hover changes only the
 * background (no `:has()`).
 */
function PaneRow({
  row,
  selected,
  checked,
  onOpen,
  onFollow,
  onGo,
  docHref,
  onCheck,
  onApprove,
  onChanged,
}: InboxRowViewProps): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const handled = row.statusKey !== null || row.decision === 'approved';
  const refused = useDecideRefusals().get(row.task?.taskId ?? '');
  const [now] = useState(Date.now);
  const due = dueWords(row.dueAt, row.overdue, now, language, t);
  const docLink = row.doc ? docHref(row.doc.type, row.doc.id) : undefined;
  const target = row.href ?? docLink;
  // A row with nothing to press (a plain system notice, a customer's answer the pane already shows whole) keeps its
  // time on hover.
  const hasActions =
    row.kind !== 'reply' &&
    (target !== undefined ||
      (row.item ? excelTaskOf(row.item) !== null : false));
  const overlay =
    "after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset";
  const mainClass = cn(
    'grid min-w-0 flex-1 cursor-pointer gap-px text-left outline-none',
    overlay,
  );
  const body = (
    <>
      <span
        title={row.title}
        className={cn(
          'truncate text-15 leading-5',
          row.unread ? 'font-semibold' : 'font-normal',
          handled && 'text-muted-foreground',
        )}
      >
        {row.title}
        {row.unread ? (
          <span className='sr-only'> {t('inboxPage.row.unread')}</span>
        ) : null}
      </span>
      <span className='flex min-w-0 items-center gap-1.5 text-[0.8125rem] leading-[1.125rem] text-muted-foreground'>
        {row.sentence ? (
          <span className='min-w-0 shrink truncate' title={row.sentence}>
            {row.sentence}
          </span>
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
      {/* An approval the server refused says why on the row it came back to (#316). */}
      {refused ? (
        <span
          className='line-clamp-2 text-[0.8125rem] leading-[1.125rem] text-destructive'
          title={refused}
        >
          {refused}
        </span>
      ) : null}
    </>
  );
  // A row with a record is a real link to it (Ctrl/Cmd-click and the middle button open a new tab, counting the row as
  // read); a plain click only shows it in the pane. A row with none is a button.
  const main = target ? (
    <Link
      to={target}
      data-slot='row-link'
      aria-current={selected ? 'true' : undefined}
      className={mainClass}
      onClick={(event) => {
        if (!plainClick(event)) {
          onFollow(row);
          return;
        }
        event.preventDefault();
        onOpen(row);
      }}
    >
      {body}
    </Link>
  ) : (
    <button
      type='button'
      data-slot='row-select'
      data-return-focus-target=''
      aria-current={selected ? 'true' : undefined}
      className={mainClass}
      onClick={() => onOpen(row)}
    >
      {body}
    </button>
  );
  return (
    <li
      data-inbox-row={row.key}
      data-return-focus={row.key}
      data-selected={selected ? 'true' : undefined}
      data-unread={row.unread ? 'true' : undefined}
      data-checked={checked ? 'true' : undefined}
      className={cn(
        // Mockup dv-q8: a taller row, a 36 px tile, the time under at the right.
        'group relative mx-1.5 flex min-h-16 items-center gap-3 rounded-[10px] py-3 pr-3 pl-3 [content-visibility:auto] [contain-intrinsic-size:auto_64px]',
        selected || checked ? 'bg-accent' : 'hover:bg-hover',
      )}
    >
      <span
        aria-hidden='true'
        data-slot='unread-dot'
        className={cn(
          'absolute top-1/2 left-0.5 size-[0.4375rem] -translate-y-1/2 rounded-full',
          row.unread ? 'bg-primary' : 'bg-transparent',
        )}
      />
      <span className='relative size-9 shrink-0 [&_[data-slot=row-tile]>*]:size-9'>
        <span
          data-slot='row-tile'
          className='absolute inset-0 group-hover:opacity-0 group-data-[checked=true]:opacity-0 group-data-[picking=true]/list:opacity-0'
        >
          <RowTile row={row} bare />
        </span>
        <span
          data-slot='row-check'
          className='absolute inset-0 grid place-items-center opacity-0 group-hover:opacity-100 group-data-[checked=true]:opacity-100 group-data-[picking=true]/list:opacity-100 focus-within:opacity-100'
        >
          <Checkbox
            checked={checked}
            aria-label={t('inboxPage.row.select', { title: row.title })}
            className='relative z-10'
            onCheckedChange={(value) => onCheck(row, value === true)}
          />
        </span>
      </span>
      {main}
      <span className='flex shrink-0 flex-col items-end justify-end gap-1 self-stretch'>
        <span className='grid justify-items-end'>
          <time
            className={cn(
              'col-start-1 row-start-1 text-xs leading-5 whitespace-nowrap text-muted-foreground tabular-nums',
              hasActions &&
                'group-hover:invisible group-focus-within:invisible group-data-[selected=true]:invisible',
            )}
            dateTime={row.at}
            title={momentText(row.at)}
          >
            {rowTime(row.at, now, language, t, true)}
          </time>
          {hasActions ? (
            <span
              data-slot='row-actions'
              className='invisible relative z-10 col-start-1 row-start-1 -mt-0.5 flex items-center gap-1 group-hover:visible group-focus-within:visible group-data-[selected=true]:visible'
            >
              <PaneActions
                row={row}
                target={target}
                onGo={onGo}
                onApprove={onApprove}
                onChanged={onChanged}
              />
            </span>
          ) : null}
        </span>
        {row.count > 1 ? (
          <MetaChip strong className='h-4 rounded-[5px] px-1.5 text-12'>
            {t('inboxPage.row.times', { count: row.count })}
          </MetaChip>
        ) : null}
      </span>
    </li>
  );
}

export const PaneRowView = memo(PaneRow);
