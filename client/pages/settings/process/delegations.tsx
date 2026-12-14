import { useTranslation } from '@nocobase/i18n/client';
import { Plus } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Outlet, useNavigate, useSearchParams } from 'react-router';

import { Button } from '#components/ui/button';
import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';
import { useListData } from '#hooks/use-list-data';

import {
  DelegationDialog,
  DelegationList,
} from '../../approval/delegations.js';
import type { OrgPerson } from '../organization/model.js';
import { UserPicker } from '../organization/user-picker.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { useProcessCan, useProcessTypes } from './data.js';
import { HintBar } from './hint-bar.js';
import { APPROVER_REPLACED } from './runs-model.js';

/** A locked account that is still counted on (`GET /approvals/admin/lockedApprovers`). */
interface LockedApprover {
  readonly userId: string;
  readonly name: string;
  readonly tasks: number;
  readonly steps: readonly { readonly type: string; readonly title: string }[];
}

/**
 * Tab Uỷ quyền (approval.md, "Uỷ quyền duyệt"): every delegation, who hands their approvals to whom, when, for which
 * types and its state; an administrator sets one on someone's behalf and cancels one not yet ended. Its own tab because
 * it has its own permission (`settings:process` › delegations).
 */
export default function ProcessDelegationsPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const types = useProcessTypes();
  const [creating, setCreating] = useState(false);
  const [revision, setRevision] = useState(0);
  const [person, setPerson] = useState<OrgPerson[]>([]);
  const navigate = useNavigate();
  const canReplace = useProcessCan('approvalFlows');
  const locked = useListData<{ data: readonly LockedApprover[] }>(
    'approvals/admin/lockedApprovers',
    { keepPreviousData: true },
  );
  // The page's one suggestion (design 5.8): the locked account that still holds the most.
  const lockedFirst = locked.data?.data[0];
  const { reload: reloadLocked } = locked;
  useEffect(() => {
    const again = () => {
      reloadLocked();
      setRevision((value) => value + 1);
    };
    window.addEventListener(APPROVER_REPLACED, again);
    return () => window.removeEventListener(APPROVER_REPLACED, again);
  }, [reloadLocked]);
  const includeEnded = params.get('includeEnded') === 'true';
  const titles = new Map(
    (types.data?.data ?? []).map((item) => [
      item.type,
      t(item.title, { defaultValue: item.type }),
    ]),
  );
  const query = new URLSearchParams({
    ...(includeEnded ? { includeEnded: 'true' } : {}),
    ...(person[0] ? { userId: person[0].id } : {}),
  });
  return (
    <SettingsModulePage
      actions={
        canReplace ? (
          <Button
            variant='outline'
            onClick={() => void navigate({ pathname: 'replace' })}
          >
            {t('luotChay.replace.open')}
          </Button>
        ) : undefined
      }
      primaryAction={{
        label: t('approval.delegation.newFor'),
        icon: Plus,
        onClick: () => setCreating(true),
      }}
      toolbar={
        <>
          <div className='w-full sm:w-72'>
            <UserPicker
              label={t('process.admin.delegations.person')}
              value={person}
              onChange={(next) => setPerson(next.slice(-1))}
              source='approvals/userOptions'
              clearLabel={t('process.admin.delegations.everyone')}
              placeholder={t('process.admin.delegations.everyone')}
            />
          </div>
          <div className='flex min-h-9 items-center gap-2 pointer-coarse:min-h-11'>
            <Switch
              id='delegations-ended'
              checked={includeEnded}
              onCheckedChange={(checked) => {
                const next = new URLSearchParams(params);
                if (checked) next.set('includeEnded', 'true');
                else next.delete('includeEnded');
                setParams(next, { replace: true });
              }}
            />
            <Label htmlFor='delegations-ended'>
              {t('process.admin.delegations.includeEnded')}
            </Label>
          </div>
        </>
      }
    >
      <div className='grid gap-4'>
        {lockedFirst ? (
          <HintBar
            label={t('luotChay.locked.label')}
            action={
              canReplace ? (
                <Button
                  variant='outline'
                  onClick={() =>
                    void navigate({
                      pathname: 'replace',
                      search: `?from=${encodeURIComponent(lockedFirst.userId)}`,
                    })
                  }
                >
                  {t('luotChay.locked.action')}
                </Button>
              ) : undefined
            }
          >
            <strong className='font-semibold'>{lockedFirst.name}</strong>{' '}
            {t('luotChay.locked.sentence', {
              steps: lockedFirst.steps.length,
              tasks: lockedFirst.tasks,
            })}
          </HintBar>
        ) : null}
        <DelegationList
          key={`${revision}:${query.toString()}`}
          path={`approvals/admin/delegations${query.size ? `?${query.toString()}` : ''}`}
          cancelPath={(id) =>
            `approvals/delegations/${encodeURIComponent(id)}/cancel`
          }
          showFrom
          asTable
          typeTitle={(type) => titles.get(type) ?? type}
        />
      </div>
      <DelegationDialog
        open={creating}
        onOpenChange={setCreating}
        path='approvals/admin/delegations'
        admin
        drawer
        types={(types.data?.data ?? []).map((item) => ({
          key: item.type,
          title: titles.get(item.type) ?? item.type,
        }))}
        onSaved={() => setRevision((value) => value + 1)}
      />
      <Outlet />
    </SettingsModulePage>
  );
}
