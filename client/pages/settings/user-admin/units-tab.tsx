import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Building2, Plus } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { useFeatureOff } from '#lib/features';
import { EmptyState } from '#components/empty-state';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { PendingButton } from '#components/pending-button';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

import { useSettingsData } from '../hooks.js';
import { useMembershipEditor } from '../organization/membership.js';
import { orgErrorKey } from '../organization/model.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import type { OrgUserUnits } from './model.js';
import { useUnitTone } from './hooks.js';
import { UnitChip } from './parts.js';

interface UnitLine {
  readonly id: string;
  readonly title: string;
  readonly member: boolean;
  readonly isPrimary: boolean;
  readonly effective: boolean;
  readonly jobTitle: string | null;
  readonly head: boolean;
  readonly deputy: boolean;
  readonly dispatcher: boolean;
}

/** Where a position is set: the unit's Thành viên in Tổ chức. */
const membersOf = (unitId: string) => ({
  pathname: '/settings/organization',
  search: `?unit=${encodeURIComponent(unitId)}&tab=members`,
});

/**
 * Đơn vị (access-redesign.md, "Hồ sơ"): the units this person belongs to, the primary one and the job title in each,
 * changed with the same membership editor as Tổ chức › Thành viên, each change saved at once with Hoàn tác. Head,
 * deputy and dispatcher show as labels with a "Sửa ở Tổ chức" link to that unit's Thành viên, where positions are set.
 */
export function UnitsTab({
  userId,
  userName,
  onSaved,
}: {
  readonly userId: string;
  readonly userName: string;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const short = useFeatureOff('fullEntry');
  // The short edition calls a unit a "phòng".
  const u = (key: string, values?: Record<string, unknown>): string =>
    String(
      t(short ? `shortForms.units.${key}` : `userAdmin.units.${key}`, values),
    );
  const id = useId();
  const unitTone = useUnitTone();
  const canEdit = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'update',
  }).can;
  const request = useSettingsData<{ data: OrgUserUnits }>(
    `org/users/${encodeURIComponent(userId)}`,
  );
  const editor = useMembershipEditor({
    onChanged: () => {
      request.reload();
      onSaved();
    },
  });
  const [adding, setAdding] = useState<{ id: string; title: string } | null>(
    null,
  );
  const [jobTitle, setJobTitle] = useState('');
  const [primary, setPrimary] = useState(false);
  const current = request.data?.data;
  if (request.error)
    return <SettingsError error={request.error} retry={request.reload} />;
  if (!current) return <SettingsLoading />;

  const dispatcherOf = current.dispatcherOf ?? [];
  const positions = (unitId: string) => ({
    head: current.headOf.some((item) => item.id === unitId),
    deputy: current.deputyOf.some((item) => item.id === unitId),
    dispatcher: dispatcherOf.some((item) => item.id === unitId),
  });
  const lines: UnitLine[] = current.units.map((unit) => ({
    id: unit.id,
    title: unit.title,
    member: true,
    isPrimary: unit.isPrimary,
    effective: unit.effective,
    jobTitle: unit.jobTitle ?? null,
    ...positions(unit.id),
  }));
  for (const unit of [...current.headOf, ...current.deputyOf, ...dispatcherOf])
    if (!lines.some((line) => line.id === unit.id))
      lines.push({
        id: unit.id,
        title: unit.title,
        member: false,
        isPrimary: false,
        effective: true,
        jobTitle: null,
        ...positions(unit.id),
      });
  const message = orgErrorKey(editor.error);

  return (
    <div className='flex flex-col gap-4'>
      {lines.length ? (
        <ul
          aria-label={u('listLabel')}
          className='flex flex-col divide-y rounded-lg border'
        >
          {lines.map((line) => (
            <li
              key={line.id}
              className='flex min-h-12 items-start gap-3 px-3 py-2 text-sm'
            >
              <div className='flex min-w-0 flex-1 flex-col gap-1'>
                <span className='flex flex-wrap items-center gap-2'>
                  <UnitChip id={line.id} title={line.title} tone={unitTone} />
                  {line.isPrimary ? (
                    <StatusBadge tone='info' size='sm'>
                      {short ? u('primaryBadge') : t('org.members.primaryUnit')}
                    </StatusBadge>
                  ) : null}
                  {line.effective ? null : (
                    <span className='text-xs text-muted-foreground'>
                      {u('inactive')}
                    </span>
                  )}
                </span>
                <span className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground'>
                  {line.member ? (
                    <span>{line.jobTitle ?? t('org.members.noTitle')}</span>
                  ) : (
                    <span>{t('org.positions.notMember')}</span>
                  )}
                  {line.head || line.deputy || line.dispatcher ? (
                    <span className='flex flex-wrap items-center gap-2'>
                      {line.head ? (
                        <StatusBadge tone='info' size='sm'>
                          {t('org.positions.names.head')}
                        </StatusBadge>
                      ) : null}
                      {line.deputy ? (
                        <StatusBadge tone='info' size='sm'>
                          {t('org.positions.names.deputy')}
                        </StatusBadge>
                      ) : null}
                      {line.dispatcher ? (
                        <StatusBadge tone='info' size='sm'>
                          {t('org.positions.names.dispatcher')}
                        </StatusBadge>
                      ) : null}
                      <Link
                        to={membersOf(line.id)}
                        className='text-primary underline-offset-4 hover:underline'
                      >
                        {u('editInOrg')}
                      </Link>
                    </span>
                  ) : null}
                </span>
              </div>
              {canEdit && line.member ? (
                <RowActions
                  label={t('org.members.actionsFor', { name: line.title })}
                  actions={editor.menu({
                    unitId: line.id,
                    unitTitle: line.title,
                    userId,
                    name: userName,
                    isPrimary: line.isPrimary,
                    title: line.jobTitle,
                  })}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={Building2}
          tone='teal'
          className='rounded-lg border py-8'
          title={u('emptyTitle')}
          description={u(canEdit ? 'emptyHint' : 'emptyReadOnly')}
        />
      )}
      {message ? (
        <p role='alert' className='text-sm text-destructive'>
          {t(message)}
        </p>
      ) : (
        <SettingsError error={editor.error} inline />
      )}
      {canEdit ? (
        <div className='flex flex-col gap-3 rounded-lg border p-3'>
          <div className='grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end'>
            <div className='flex min-w-0 flex-col gap-1.5'>
              <Label htmlFor={`${id}-add`}>{u('add')}</Label>
              <OrgUnitPicker
                id={`${id}-add`}
                label={u('add')}
                placeholder={u('pick')}
                value={adding?.id ?? null}
                valueLabel={adding?.title}
                onChange={(next, option) =>
                  setAdding(
                    next ? { id: next, title: option?.title ?? next } : null,
                  )
                }
                disabled={editor.busy}
              />
            </div>
            <div className='flex min-w-0 flex-col gap-1.5'>
              <Label htmlFor={`${id}-title`}>
                {u('jobTitle')}
              </Label>
              <Input
                id={`${id}-title`}
                value={jobTitle}
                maxLength={100}
                disabled={editor.busy}
                onChange={(event) => setJobTitle(event.target.value)}
              />
            </div>
            <PendingButton
              variant='outline'
              busy={editor.busy}
              disabled={
                !adding || current.units.some((unit) => unit.id === adding.id)
              }
              onClick={() => {
                if (!adding) return;
                void editor
                  .add(adding, [{ id: userId, name: userName }], {
                    primary: primary || !current.units.length,
                    title: jobTitle,
                  })
                  .then((added) => {
                    if (!added) return;
                    setAdding(null);
                    setJobTitle('');
                    setPrimary(false);
                  });
              }}
            >
              <Plus />
              {u('addButton')}
            </PendingButton>
          </div>
          {current.units.length ? (
            <div className='flex items-center gap-2'>
              <Checkbox
                id={`${id}-primary`}
                checked={primary}
                disabled={editor.busy}
                onCheckedChange={(checked) => setPrimary(checked === true)}
              />
              <Label htmlFor={`${id}-primary`} className='font-normal'>
                {short ? u('asPrimary') : t('org.members.asPrimary')}
              </Label>
            </div>
          ) : null}
        </div>
      ) : null}
      {editor.dialogs}
    </div>
  );
}
