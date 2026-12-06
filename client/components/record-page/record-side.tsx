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
  hoverReveal,
  PropertyList,
  PropertyRow,
  SideSection,
} from './side-section.js';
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

function QuickActionButton({
  action,
}: {
  readonly action: RecordQuickAction;
}): ReactElement {
  const Icon: LucideIcon = action.icon;
  // The name is written on the button: an icon alone says nothing on a touch screen, where a tooltip never shows.
  return (
    <Button
      variant='outline'
      onClick={action.onSelect}
      disabled={action.disabled}
      className='h-auto min-h-8 py-1 whitespace-normal pointer-coarse:min-h-11'
    >
      <Icon />
      <span className='min-w-0 break-words'>{action.label}</span>
    </Button>
  );
}

/**
 * "Thao tác nhanh": each action with its name, only what the viewer may do. The block is left out when the page offers no
 * action of its own: "Sao chép liên kết" is in the ⋮ menu already, and a lone button for it told nobody what it was for.
 */
function QuickActionsBlock(): ReactElement | null {
  const { t } = useTranslation();
  const toaster = useToaster();
  const { quickActions } = useRecordPage();
  if (!quickActions.length) return null;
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
    <SideSection title={t('recordPage.blocks.quickActions')}>
      <div className='flex flex-wrap gap-2'>
        {[copyLink, ...quickActions].map((action) => (
          <QuickActionButton key={action.key} action={action} />
        ))}
      </div>
    </SideSection>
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
    <SideSection title={t('recordPage.blocks.progress')}>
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
    </SideSection>
  );
}

/** "Tiến trình duyệt": the approval session's component, once the document has been through a flow. */
function ApprovalBlock(): ReactElement | null {
  const { t } = useTranslation();
  const { bundle, refreshKey } = useRecordPage();
  if (!bundle.approval.hasRuns) return null;
  return (
    <SideSection title={t('recordPage.blocks.approval')}>
      <ApprovalProgress
        type={bundle.type.key}
        recordId={String(bundle.record.id)}
        refreshKey={refreshKey}
      />
    </SideSection>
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
    <SideSection title={t('recordPage.blocks.related')}>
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
    </SideSection>
  );
}

/** Who is responsible, and whether the viewer may hand the record to someone else now. */
function useOwnerState(): {
  readonly ownerId: string | null;
  readonly name: string | null;
  readonly canChange: boolean;
  readonly show: boolean;
} {
  const { t } = useTranslation();
  const { bundle, blocks } = useRecordPage();
  const ownerId =
    typeof bundle.record.ownerId === 'string' ? bundle.record.ownerId : null;
  const status = bundle.record.status;
  const canChange =
    bundle.permissions.changeOwner &&
    !(isStatus(status) && FINISHED_STATUSES.includes(status));
  const declared = !blocks || blocks.includes('owner');
  return {
    ownerId,
    name: ownerId
      ? (bundle.refs?.users?.[ownerId] ?? t('recordPage.someone'))
      : null,
    canChange,
    show: declared && (ownerId !== null || canChange),
  };
}

/**
 * The "Người phụ trách" row of the properties: the person, and while the viewer may change it the whole value is a
 * button opening "Đổi người phụ trách" (record-side.md, "Thuộc tính").
 */
export function OwnerRow(): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { bundle, reload } = useRecordPage();
  const { ownerId, name, canChange, show } = useOwnerState();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<OrgPerson[]>([]);
  const [busy, setBusy] = useState(false);
  if (!show) return null;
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
  const person = ownerId ? (
    <>
      <PersonAvatar
        id={ownerId}
        name={name ?? undefined}
        size={24}
        decorative
      />
      <span className='min-w-0 break-words'>{name}</span>
    </>
  ) : (
    <span className='text-muted-foreground'>{t('recordPage.owner.none')}</span>
  );
  return (
    <PropertyRow label={t('recordPage.blocks.owner')}>
      {canChange ? (
        <button
          type='button'
          data-slot='record-owner-change'
          aria-label={
            name
              ? t('recordPage.owner.changeNamed', { name })
              : t('recordPage.owner.title')
          }
          className='group/item -mx-2 flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-(--radius-control) px-2 text-left outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
          onClick={() => {
            setPicked([]);
            setOpen(true);
          }}
        >
          {person}
          <UserRoundPen
            aria-hidden
            className={cn(
              'ms-auto size-3.5 shrink-0 text-muted-foreground',
              hoverReveal,
            )}
          />
        </button>
      ) : (
        <span className='flex min-w-0 items-center gap-2'>{person}</span>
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
              disabled: !picked.length || picked[0]?.id === ownerId,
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
            source={`${recordPath(type, id)}/ownerOptions`}
            hiddenNote={t('recordPage.owner.pickerHidden')}
          />
        </FormSection>
      </FormDialog>
    </PropertyRow>
  );
}

/**
 * "Thuộc tính": the numbers the type declares and the owner, as "label  value" rows with no heading. The record's name,
 * type and status are not repeated: the sticky header shows them (components.md, rule 4).
 */
function PropertiesSection(): ReactElement | null {
  const { t } = useTranslation();
  const { summary } = useRecordPage();
  // The owner is a row of the "Người" group (rule 25), drawn once, there.
  if (!summary.length) return null;
  return (
    <SideSection aria-label={t('recordPage.blocks.properties')}>
      <PropertyList>
        {summary.map((item) => (
          <PropertyRow key={item.label} label={item.label}>
            {item.value}
          </PropertyRow>
        ))}
      </PropertyList>
    </SideSection>
  );
}

/** "Tệp đính kèm": the shared attachment component owns the whole block; adding and removing follow the edit rule. */
export function AttachmentsBlock({
  placement = 'side',
}: {
  readonly placement?: 'side' | 'main' | 'tab';
}): ReactElement {
  const { bundle, editable } = useRecordPage();
  return (
    <RecordAttachments
      placement={placement}
      type={bundle.type.key}
      recordId={String(bundle.record.id)}
      canEdit={editable}
    />
  );
}

const BLOCKS: readonly (readonly [RecordBlock, () => ReactElement | null])[] = [
  ['quickActions', QuickActionsBlock],
  ['progress', ProgressBlock],
  ['approval', ApprovalBlock],
  ['related', RelatedBlock],
];

/**
 * The blocks after "Thuộc tính", in the order of record-page.md; a type may keep only some (`blocks`). Files and comments
 * are tabs and "Được giao" is a row of the "Người" group (record-layout.md rule 25), so none of them is a block here.
 */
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

/**
 * The side column of a wide page (320px, 288px under 60rem of page width: record-page.tsx sets the width): sticky under
 * the header. With comments it is exactly as tall as the screen below the header; everything above the comments stays
 * put (at most 55% of the height, scrolling only past that) and only the comment list scrolls (components.md, rule 10).
 * Without comments, or on a low screen, the column scrolls as one.
 */
export function RecordSideColumn({
  className,
  children,
  footer,
}: {
  readonly className?: string;
  /** Drawn after the blocks and kept in view while they scroll: nothing today (the comments are a tab). */
  readonly children?: ReactNode;
  /** The last group of the column: "Người". */
  readonly footer?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <aside
      data-slot='record-side'
      aria-label={t('recordPage.side')}
      className={cn(
        'sticky top-(--record-sticky-height,0px) flex flex-col self-start overscroll-contain border-l',
        children
          ? 'h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px)-0.5rem)] [@media(max-height:35rem)]:overflow-y-auto'
          : 'max-h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px)-0.5rem)] overflow-y-auto',
        className,
      )}
    >
      <div
        data-slot='record-side-top'
        className={cn(
          'shrink-0',
          children &&
            'max-h-[55%] overflow-y-auto overscroll-contain [@media(max-height:35rem)]:max-h-none [@media(max-height:35rem)]:overflow-visible',
        )}
      >
        <PropertiesSection />
        <OtherBlocks />
        {footer ? <div className='border-t px-4'>{footer}</div> : null}
      </div>
      {children}
    </aside>
  );
}

/**
 * Below 48rem of page width the side column folds into one block under the header (record-page.md, "Màn hình hẹp"):
 * closed, it shows the first numbers and the owner; opened, the properties, quick actions, progress, approval and
 * related documents. The files and comments are blocks of the main column, not of the fold.
 */
export function RecordSummaryFold({
  className,
  footer,
}: {
  readonly className?: string;
  readonly footer?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { summary } = useRecordPage();
  const owner = useOwnerState();
  const [open, setOpen] = useState(false);
  const parts = [
    ...summary
      .slice(0, 2)
      .map(
        (item) =>
          `${item.label}: ${item.text ?? (typeof item.value === 'string' || typeof item.value === 'number' ? item.value : '')}`,
      ),
    // The owner is always named, even when the type declares no numbers (a simple catalog's drawer).
    ...(owner.show && owner.name
      ? [`${t('recordPage.blocks.owner')}: ${owner.name}`]
      : []),
  ];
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
          {!open && parts.length ? (
            <span className='mt-0.5 block text-xs font-normal text-muted-foreground'>
              {parts.join('; ')}
            </span>
          ) : null}
        </span>
        <ChevronDown
          className='size-4 shrink-0 text-muted-foreground transition-transform'
          aria-hidden
        />
      </CollapsibleTrigger>
      <CollapsibleContent className='border-t'>
        <PropertiesSection />
        <OtherBlocks />
        {footer ? <div className='border-t px-4'>{footer}</div> : null}
      </CollapsibleContent>
    </Collapsible>
  );
}
