import { useTranslation } from '@nocobase/i18n/client';
import { Plus } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { Label } from '#components/ui/label';
import { Switch } from '#components/ui/switch';

import {
  DelegationDialog,
  DelegationList,
} from '../../approval/delegations.js';
import type { OrgPerson } from '../organization/model.js';
import { UserPicker } from '../organization/user-picker.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { useProcessTypes } from './data.js';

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
    </SettingsModulePage>
  );
}
