import { copyText, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowDownRight,
  ArrowUpLeft,
  ChevronDown,
  Link2,
  Lock,
  UserRoundPen,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { ApprovalProgress } from '#components/approval/approval-progress';
import { documentTypeTone } from '#components/command-palette-model';
import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { PersonAvatar } from '#components/person-avatar';
import { RecordAttachments } from '#components/record-attachments';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { TONE_CLASSES } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { UserPicker } from '../../pages/settings/organization/user-picker.js';
import type { OrgPerson } from '../../pages/settings/organization/model.js';
import {
  FINISHED_STATUSES,
  isStatus,
  pendingWorkSentence,
  recordPath,
  relatedKeys,
  type PendingWork,
  type RelatedItem,
} from './model.js';
import {
  useRecordPage,
  type RecordBlock,
  type RecordQuickAction,
} from './context.js';

/** One block of the side column: a heading and its content, separated from the block above by a full line. */
function Block({
  title,
  action,
  children,
  className,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <section
      data-slot='record-block'
      aria-label={title}
      className={cn(
        'grid gap-2 border-t px-4 py-3 first:border-t-0',
        className,
      )}
    >
      <div className='flex min-h-7 items-center justify-between gap-2'>
        <h2 className='text-sm font-medium text-muted-foreground'>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** "Tóm tắt": the name and number, the status, and the few numbers the type declares. */
function SummaryBlock(): ReactElement {
  const { t } = useTranslation();
  const { bundle, title, summary, badges } = useRecordPage();
  const status = bundle.record.status;
  return (
    <section
      data-slot='record-block'
      aria-label={t('recordPage.blocks.summary')}
      className='grid gap-3 px-4 py-3'
    >
      <div className='grid gap-1'>
        <p className='font-heading text-base font-semibold break-words'>
          {title}
        </p>
        <div className='flex flex-wrap items-center gap-2 text-sm text-muted-foreground'>
          <span>{t(bundle.type.title)}</span>
          {isStatus(status) ? (
            <StatusBadge status={status} size='sm'>
              {t(`docs.statuses.${status}`)}
            </StatusBadge>
          ) : null}
          {badges}
        </div>
      </div>
      {summary.length ? (
        <dl className='grid gap-2'>
          {summary.map((item) => (
            <div key={item.label} className='grid gap-0.5'>
              <dt className='text-xs text-muted-foreground'>{item.label}</dt>
              <dd className='text-sm font-medium tabular-nums break-words'>
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

function QuickActionButton({
  action,
}: {
  readonly action: RecordQuickAction;
}): ReactElement {
  const Icon: LucideIcon = action.icon;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant='outline'
            size='icon'
            aria-label={action.label}
            onClick={action.onSelect}
            disabled={action.disabled}
          />
        }
      >
        <Icon />
      </TooltipTrigger>
      <TooltipContent>{action.label}</TooltipContent>
    </Tooltip>
  );
}

/** "Thao tác nhanh": icons with tooltips; only what the viewer may do. */
function QuickActionsBlock(): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const { quickActions } = useRecordPage();
  const copyLink: RecordQuickAction = {
    key: 'copyLink',
    label: t('recordPage.actions.copyLink'),
    icon: Link2,
    onSelect: () => {
      void copyText(window.location.href).then((copied) =>
        toaster.show(
          copied
            ? { type: 'success', title: t('recordPage.actions.linkCopied') }
            : { type: 'error', title: t('recordPage.actions.copyFailed') },
        ),
      );
    },
  };
  return (
    <Block title={t('recordPage.blocks.quickActions')}>
      <div className='flex flex-wrap gap-2'>
        {[copyLink, ...quickActions].map((action) => (
          <QuickActionButton key={action.key} action={action} />
        ))}
      </div>
    </Block>
  );
}

function ProgressBar({
  label,
  percent,
}: {
  readonly label: string;
  readonly percent: number;
}): ReactElement {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <div className='grid gap-1'>
      <div className='flex items-baseline justify-between gap-2 text-sm'>
        <span className='min-w-0 break-words'>{label}</span>
        <span className='shrink-0 tabular-nums text-muted-foreground'>
          {value}%
        </span>
      </div>
      <div
        role='progressbar'
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className='h-1.5 overflow-hidden rounded-full bg-muted'
      >
        <div
          className='h-full rounded-full bg-primary'
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}

/** "Tiến độ": what is made below this document, part by part (process.md, "Tiến độ tự tính"). */
function ProgressBlock(): ReactElement | null {
  const { t } = useTranslation();
  const { bundle } = useRecordPage();
  const parts = bundle.process?.progress ?? [];
  if (!parts.length) return null;
  return (
    <Block title={t('recordPage.blocks.progress')}>
      <div className='grid gap-3'>
        {parts.map((part) => (
          <ProgressBar
            key={part.key}
            label={t('recordPage.progress.part', {
              title: t(part.title, { defaultValue: part.title }),
            })}
            percent={part.percent}
          />
        ))}
      </div>
    </Block>
  );
}

/** "Tiến trình duyệt": the approval session's component, once the document has been through a flow. */
function ApprovalBlock(): ReactElement | null {
  const { t } = useTranslation();
  const { bundle, refreshKey } = useRecordPage();
  if (!bundle.approval.hasRuns) return null;
  return (
    <Block title={t('recordPage.blocks.approval')}>
      <ApprovalProgress
        type={bundle.type.key}
        recordId={String(bundle.record.id)}
        refreshKey={refreshKey}
      />
    </Block>
  );
}

function RelatedRow({
  item,
  direction,
}: {
  readonly item: RelatedItem;
  readonly direction: 'up' | 'down';
}): ReactElement {
  const { t } = useTranslation();
  const { linkTo } = useRecordPage();
  const Icon = direction === 'up' ? ArrowUpLeft : ArrowDownRight;
  const tone = documentTypeTone(item.type, item.tone);
  const typeTitle = t(item.typeTitle, { defaultValue: item.type });
  const directionLabel = t(
    direction === 'up'
      ? 'recordPage.related.source'
      : 'recordPage.related.next',
  );
  return (
    <li className='flex min-w-0 items-start gap-2 text-sm'>
      <span
        aria-hidden
        className={cn(
          'mt-0.5 grid size-5 shrink-0 place-items-center rounded-sm',
          TONE_CLASSES[tone].soft,
        )}
      >
        <Icon className='size-3.5' />
      </span>
      <span className='sr-only'>{directionLabel}</span>
      <div className='grid min-w-0 flex-1 gap-0.5'>
        <span className='text-xs text-muted-foreground'>{typeTitle}</span>
        {item.forbidden || !item.id ? (
          <span className='flex items-center gap-1 text-muted-foreground'>
            <Lock className='size-3.5' aria-hidden />
            {t('recordPage.related.forbidden')}
          </span>
        ) : (
          <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
            <RecordLink
              to={linkTo(item.type, item.id, item.number)}
              className='break-all'
            >
              {item.number ?? item.id}
            </RecordLink>
            {isStatus(item.status) ? (
              <StatusBadge status={item.status} size='sm'>
                {t(`docs.statuses.${item.status}`)}
              </StatusBadge>
            ) : null}
          </div>
        )}
      </div>
    </li>
  );
}

function PendingRow({ work }: { readonly work: PendingWork }): ReactElement {
  const { t, i18n } = useTranslation();
  const title = t(work.title, { defaultValue: work.title });
  return (
    <li className='grid gap-1 text-sm'>
      <ProgressBar
        label={t('recordPage.progress.part', { title })}
        percent={work.percent}
      />
      {work.work?.length ? (
        <ul className='grid gap-0.5' aria-label={title}>
          {work.work.map((item) => {
            const sentence = pendingWorkSentence(item);
            const due = item.dueAt
              ? new Date(item.dueAt).toLocaleDateString(i18n.language, {
                  day: '2-digit',
                  month: '2-digit',
                })
              : null;
            return (
              <li
                key={item.id}
                data-slot='record-pending-work'
                className='text-xs text-muted-foreground'
              >
                {t(sentence.key, sentence.values)}
                {due ? (
                  <>
                    {', '}
                    <time
                      dateTime={item.dueAt ?? undefined}
                      title={new Date(item.dueAt!).toLocaleString(
                        i18n.language,
                      )}
                      className={cn(
                        item.overdue && 'font-medium text-destructive',
                      )}
                    >
                      {t(
                        item.overdue
                          ? 'recordPage.work.overdue'
                          : 'recordPage.work.due',
                        { date: due },
                      )}
                    </time>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}

/** "Chứng từ liên quan": the chain above and below, and the work below not finished yet. */
function RelatedBlock(): ReactElement | null {
  const { t } = useTranslation();
  const { bundle } = useRecordPage();
  const { ancestors, descendants, pending } = bundle.related;
  const keys = relatedKeys([...ancestors, ...descendants]);
  if (!ancestors.length && !descendants.length && !pending.length) return null;
  return (
    <Block title={t('recordPage.blocks.related')}>
      {ancestors.length ? (
        <ul className='grid gap-2' aria-label={t('recordPage.related.sources')}>
          {ancestors.map((item) => (
            <RelatedRow key={keys.get(item)} item={item} direction='up' />
          ))}
        </ul>
      ) : null}
      {descendants.length ? (
        <ul
          className='grid gap-2'
          aria-label={t('recordPage.related.nextOnes')}
        >
          {descendants.map((item) => (
            <RelatedRow key={keys.get(item)} item={item} direction='down' />
          ))}
        </ul>
      ) : null}
      {bundle.related.truncated ? (
        <p className='text-xs text-muted-foreground'>
          {t('recordPage.related.truncated')}
        </p>
      ) : null}
      {pending.length ? (
        <div className='grid gap-2'>
          <h3 className='text-xs font-medium text-muted-foreground'>
            {t('recordPage.related.pending')}
          </h3>
          <ul className='grid gap-3'>
            {pending.map((work) => (
              <PendingRow key={work.key} work={work} />
            ))}
          </ul>
        </div>
      ) : null}
    </Block>
  );
}

/** "Người phụ trách" with "Đổi" while the document has not finished and the viewer may change it. */
function OwnerBlock(): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { bundle, reload } = useRecordPage();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<OrgPerson[]>([]);
  const [busy, setBusy] = useState(false);
  const ownerId =
    typeof bundle.record.ownerId === 'string' ? bundle.record.ownerId : null;
  const status = bundle.record.status;
  const canChange =
    bundle.permissions.changeOwner &&
    !(isStatus(status) && FINISHED_STATUSES.includes(status));
  if (!ownerId && !canChange) return null;
  const name = ownerId
    ? (bundle.refs?.users?.[ownerId] ?? t('recordPage.someone'))
    : null;
  const type = bundle.type.key;
  const id = String(bundle.record.id);
  async function save(): Promise<void> {
    const next = picked[0];
    if (!next) return;
    setBusy(true);
    try {
      await api.request({
        path: `${recordPath(type, id)}/owner`,
        method: 'PUT',
        json: { ownerId: next.id },
      });
      toaster.show({
        type: 'success',
        title: t('recordPage.owner.changed', { name: next.name }),
      });
      setOpen(false);
      reload();
    } catch {
      toaster.show({ type: 'error', title: t('recordPage.owner.failed') });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Block
      title={t('recordPage.blocks.owner')}
      action={
        canChange ? (
          <Button
            variant='ghost'
            size='sm'
            onClick={() => {
              setPicked([]);
              setOpen(true);
            }}
          >
            <UserRoundPen aria-hidden />
            {t('recordPage.owner.change')}
          </Button>
        ) : null
      }
    >
      {ownerId ? (
        <div className='flex min-w-0 items-center gap-2 text-sm'>
          <PersonAvatar
            id={ownerId}
            name={name ?? undefined}
            size={24}
            decorative
          />
          <span className='min-w-0 break-words'>{name}</span>
        </div>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('recordPage.owner.none')}
        </p>
      )}
      <FormDialog
        open={open}
        onClose={() => setOpen(false)}
        busy={busy}
        size='sm'
        header={
          <OverlayHeader
            lead={<TileLead icon={UserRoundPen} tone='slate' />}
            title={t('recordPage.owner.title')}
          />
        }
        footer={
          <OverlayFooter
            cleanText={t('recordPage.owner.description')}
            primary={{
              label: t('recordPage.owner.save'),
              busy,
              disabled: !picked.length,
              onClick: () => void save(),
            }}
          />
        }
      >
        <FormSection>
          <UserPicker
            label={t('recordPage.owner.picker')}
            value={picked}
            onChange={(people) => setPicked(people.slice(-1))}
            exclude={ownerId ? [ownerId] : []}
            source={`documents/${encodeURIComponent(type)}/options/ownerId`}
          />
        </FormSection>
      </FormDialog>
    </Block>
  );
}

/** "Tệp đính kèm": the shared attachment component; adding and removing follow the edit rule. */
function AttachmentsBlock(): ReactElement {
  const { t } = useTranslation();
  const { bundle, editable } = useRecordPage();
  return (
    <Block title={t('recordPage.blocks.attachments')}>
      <RecordAttachments
        type={bundle.type.key}
        recordId={String(bundle.record.id)}
        canEdit={editable}
      />
    </Block>
  );
}

function Stamp({
  label,
  personId,
  at,
}: {
  readonly label: string;
  readonly personId: unknown;
  readonly at: unknown;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const { bundle } = useRecordPage();
  if (typeof at !== 'string') return null;
  const name =
    typeof personId === 'string'
      ? (bundle.refs?.users?.[personId] ?? t('recordPage.someone'))
      : t('recordPage.activity.system');
  const full = new Date(at).toLocaleString(i18n.language);
  return (
    <div className='grid gap-0.5 text-sm'>
      <dt className='text-xs text-muted-foreground'>{label}</dt>
      <dd className='min-w-0 break-words'>
        {name}{' '}
        <time dateTime={at} title={full} className='text-muted-foreground'>
          {relativeTime(at, i18n.language)}
        </time>
      </dd>
    </div>
  );
}

/** "Người tạo, người sửa cuối" with relative times; the full date and time on hover. */
function StampsBlock(): ReactElement {
  const { t } = useTranslation();
  const { bundle } = useRecordPage();
  const record = bundle.record;
  return (
    <Block title={t('recordPage.blocks.stamps')}>
      <dl className='grid gap-2'>
        <Stamp
          label={t('recordPage.stamps.updated')}
          personId={record.updatedById}
          at={record.updatedAt}
        />
        <Stamp
          label={t('recordPage.stamps.created')}
          personId={record.createdById}
          at={record.createdAt}
        />
      </dl>
    </Block>
  );
}

const BLOCKS: readonly (readonly [RecordBlock, () => ReactElement | null])[] = [
  ['quickActions', QuickActionsBlock],
  ['progress', ProgressBlock],
  ['approval', ApprovalBlock],
  ['related', RelatedBlock],
  ['owner', OwnerBlock],
  ['attachments', AttachmentsBlock],
  ['stamps', StampsBlock],
];

/** The blocks after "Tóm tắt", in the order of record-page.md; a type may keep only some (`blocks`). */
function OtherBlocks(): ReactElement {
  const { blocks } = useRecordPage();
  return (
    <>
      {BLOCKS.map(([name, Component]) =>
        !blocks || blocks.includes(name) ? <Component key={name} /> : null,
      )}
    </>
  );
}

/** The 280px side column of a wide page: sticky under the header, scrolling on its own when taller than the screen. */
export function RecordSideColumn({
  className,
}: {
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <aside
      data-slot='record-side'
      aria-label={t('recordPage.side')}
      className={cn(
        'sticky top-(--record-sticky-height,0px) max-h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px))] self-start overflow-y-auto overscroll-contain border-l',
        className,
      )}
    >
      <SummaryBlock />
      <div className='border-t'>
        <OtherBlocks />
      </div>
    </aside>
  );
}

/**
 * Below 48rem of page width the side column folds into one block under the header (record-page.md, "Màn hình hẹp"):
 * closed, it shows the summary's numbers; opened, every block in the column's order.
 */
export function RecordSummaryFold({
  className,
}: {
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  const { summary } = useRecordPage();
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      data-slot='record-summary-fold'
      className={cn('rounded-lg border bg-card', className)}
    >
      <CollapsibleTrigger className='flex w-full min-h-11 items-center gap-2 rounded-lg px-4 py-2 text-left text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&[data-panel-open]>svg]:rotate-180'>
        <span className='min-w-0 flex-1'>
          {t('recordPage.blocks.summary')}
          {!open && summary.length ? (
            <span className='mt-0.5 block text-xs font-normal text-muted-foreground'>
              {summary
                .slice(0, 2)
                .map(
                  (item) =>
                    `${item.label}: ${item.text ?? (typeof item.value === 'string' || typeof item.value === 'number' ? item.value : '')}`,
                )
                .join('; ')}
            </span>
          ) : null}
        </span>
        <ChevronDown
          className='size-4 shrink-0 text-muted-foreground transition-transform'
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent className='border-t'>
        <SummaryBlock />
        <div className='border-t'>
          <OtherBlocks />
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
