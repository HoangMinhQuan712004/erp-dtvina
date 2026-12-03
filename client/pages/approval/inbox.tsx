import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftIcon, ClipboardCheck, Inbox, ListChecks } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { ApprovalProgress } from '#components/approval/approval-progress';
import {
  tasksPath,
  type SubmittedItem,
  type TaskPage,
} from '#components/approval/model';
import { ApprovalTaskPanel } from '#components/approval/task-panel';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { ConfirmDialog } from '#components/overlay';
import { documentTypeTone } from '#components/command-palette-model';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';

import { DelegationList } from './delegations.js';
import { readSelection, useRefreshApprovals } from './inbox-model.js';

/**
 * What of the old Duyệt inbox remains: the delegations sheet the Hộp thư opens, and the detail of a selection that the
 * record pages and tests still use. The list and cards moved into `client/extensions/nocobase-inbox/`.
 */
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

export function DelegationsSheet({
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
    <ConfirmDialog
      open={open}
      onClose={() => onOpenChange(false)}
      informational
      size='lg'
      title={title}
      description={description}
      confirmLabel=''
      onConfirm={() => undefined}
    >
      {children}
    </ConfirmDialog>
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
        {/* The round's status is the progress block's first line, right below. */}
        <span className='text-sm text-muted-foreground'>
          {t('approval.progress.roundN', { round: item.round })}
        </span>
      </div>
    </div>
  );
}
