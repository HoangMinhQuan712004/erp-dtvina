import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Clock, UserCheck } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { refusalOf } from '#components/approval/model';
import { IconTile } from '#components/icon-tile';
import { RouteDrawer } from '#components/route-drawer';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';

import type { OrgPerson } from '../organization/model.js';
import { UserPicker } from '../organization/user-picker.js';
import { PROCESS_TONE, useProcessTypes } from './data.js';
import { APPROVER_REPLACED } from './runs-model.js';

interface Preview {
  readonly steps: readonly {
    readonly type: string;
    readonly flowId: string;
    readonly node: string;
    readonly title: string;
  }[];
  readonly tasks: number;
  readonly taskTypes: readonly string[];
  /** Who approves the same types now, most pending tasks first (mock 25, "Xếp đầu"). */
  readonly peers?: readonly { readonly id: string; readonly name: string }[];
}

interface Locked {
  readonly userId: string;
  readonly name: string;
}

/**
 * "Thay hẳn một người" (docs/design/luong-duyet-dag.md, 5.8, 8; mock-v2 25): for somebody who leaves or changes job, the
 * person is replaced by another in every flow that names them and, if asked, their waiting approvals move too. The
 * drawer first shows what the name sits in (read only, from `…/replaceApprover/preview`), then asks who takes over;
 * the button says what will happen in numbers. Each changed flow becomes a new version with this person as its author.
 * `?from=` pre-fills the person (from the suggestion about locked accounts). Needs `approvalFlows` and `delegations`.
 */
export default function ReplaceApproverDrawer(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const types = useProcessTypes();
  const locked = useListData<{ data: readonly Locked[] }>(
    'approvals/admin/lockedApprovers',
  );
  const [picked, setPicked] = useState<OrgPerson[] | null>(null);
  const [to, setTo] = useState<OrgPerson[]>([]);
  const [move, setMove] = useState(true);
  const [busy, setBusy] = useState(false);
  // The suggestion's person arrives by id; their name comes with the locked list.
  const preset = params.get('from');
  const known = preset
    ? locked.data?.data.find((item) => item.userId === preset)
    : undefined;
  const from: OrgPerson[] =
    picked ?? (known ? [{ id: known.userId, name: known.name }] : []);
  const fromId = from[0]?.id;
  const toId = to[0]?.id;
  const preview = useListData<{ data: Preview }>(
    `approvals/admin/replaceApprover/preview?fromUserId=${encodeURIComponent(fromId ?? '-')}`,
    { active: Boolean(fromId) },
  );
  const found = preview.data?.data;
  const titleOf = (type: string) => {
    const item = types.data?.data.find((entry) => entry.type === type);
    return item ? t(item.title, { defaultValue: type }) : type;
  };
  const stepCount = found?.steps.length ?? 0;
  const taskCount = found?.tasks ?? 0;
  const ready = Boolean(fromId && toId && fromId !== toId && found);

  async function submit(): Promise<void> {
    if (!ready || !fromId || !toId) return;
    setBusy(true);
    try {
      const response = await api.request<{
        data: { flows: number; steps: number; moved: number; kept: number };
      }>({
        path: 'approvals/admin/replaceApprover',
        method: 'POST',
        json: { fromUserId: fromId, toUserId: toId, moveOpen: move },
      });
      const done = response.data;
      toaster.show({
        type: 'success',
        title: t('luotChay.replace.done', {
          from: from[0]?.name,
          to: to[0]?.name,
          steps: done.steps,
          moved: done.moved,
        }),
      });
      window.dispatchEvent(new Event(APPROVER_REPLACED));
      void navigate('/settings/process/delegations');
    } catch (error) {
      toaster.show({
        type: 'error',
        title: t(refusalOf(error).key ?? 'luotChay.replace.failed'),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <RouteDrawer
      title={t('luotChay.replace.title')}
      description={t('luotChay.replace.description')}
      footer={
        <div className='flex w-full flex-wrap items-center justify-between gap-3'>
          <p className='min-w-0 flex-1 basis-60 text-12 text-muted-foreground'>
            {t('luotChay.replace.note')}
          </p>
          <div className='flex items-center gap-2'>
            <Button
              variant='outline'
              onClick={() => void navigate('/settings/process/delegations')}
            >
              {t('luotChay.replace.cancel')}
            </Button>
            <Button disabled={!ready || busy} onClick={() => void submit()}>
              {t('luotChay.replace.submit', {
                steps: stepCount,
                tasks: move ? taskCount : 0,
              })}
            </Button>
          </div>
        </div>
      }
    >
      <div className='grid gap-4'>
        <div className='grid gap-1.5'>
          <p className='text-13 font-medium text-muted-foreground'>
            {t('luotChay.replace.from')}
          </p>
          <UserPicker
            label={t('luotChay.replace.from')}
            value={from}
            onChange={(next) => setPicked(next.slice(-1))}
            source='approvals/userOptions'
            clearLabel={t('luotChay.replace.clear')}
          />
        </div>
        {fromId ? (
          <section
            className='grid gap-2'
            aria-label={t('luotChay.replace.where')}
          >
            <h3 className='text-12 font-semibold text-muted-foreground'>
              {t('luotChay.replace.where')}
            </h3>
            {!found ? (
              <Skeleton className='h-24 w-full' />
            ) : stepCount === 0 ? (
              <p className='text-14 text-muted-foreground'>
                {t('luotChay.replace.noSteps')}
              </p>
            ) : (
              <ul className='divide-y rounded-lg border'>
                {found.steps.map((step) => (
                  <li
                    key={`${step.flowId}:${step.node}`}
                    className='flex items-center gap-3 px-3 py-2 text-14'
                  >
                    <IconTile icon={UserCheck} tone={PROCESS_TONE} size={24} />
                    <span className='min-w-0 flex-1 wrap-anywhere'>
                      {t('luotChay.replace.step', {
                        type: titleOf(step.type),
                        step: step.title,
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {found && taskCount > 0 ? (
              <p className='flex items-center gap-2 text-14'>
                <Clock aria-hidden className='size-4 text-muted-foreground' />
                <span>
                  <strong className='font-semibold'>
                    {t('luotChay.replace.tasks', { count: taskCount })}
                  </strong>{' '}
                  {t('luotChay.replace.tasksOf', {
                    name: from[0]?.name,
                    types: found.taskTypes.length,
                  })}
                </span>
              </p>
            ) : null}
          </section>
        ) : null}
        <div className='grid gap-1.5'>
          <p className='text-13 font-medium text-muted-foreground'>
            {t('luotChay.replace.to')}
          </p>
          <UserPicker
            label={t('luotChay.replace.to')}
            value={to}
            onChange={(next) => setTo(next.slice(-1))}
            exclude={fromId ? [fromId] : []}
            suggested={found?.peers ?? []}
            source='approvals/userOptions'
            clearLabel={t('luotChay.replace.clear')}
          />
          {found?.peers?.length ? (
            <p className='text-12 text-muted-foreground'>
              {t('luotChay.replace.peersFirst')}
            </p>
          ) : null}
        </div>
        {found && taskCount > 0 ? (
          <div className='flex items-center gap-2'>
            <Checkbox
              id='replace-move'
              checked={move}
              onCheckedChange={(checked) => setMove(checked === true)}
            />
            <Label htmlFor='replace-move' className='text-14 font-normal'>
              {t('luotChay.replace.move', {
                count: taskCount,
                name: to[0]?.name ?? t('luotChay.replace.theNew'),
              })}
            </Label>
          </div>
        ) : null}
      </div>
    </RouteDrawer>
  );
}
