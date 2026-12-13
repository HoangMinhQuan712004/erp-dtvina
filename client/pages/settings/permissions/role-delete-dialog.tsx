import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { useState } from 'react';

import { ConfirmDialog, TileLead } from '#components/overlay';
import { toneOf } from '#components/tone';
import { ShieldCheck } from 'lucide-react';

import { useRolePermission, useSettingsData } from '../hooks.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import { rolePath } from './data.js';
import {
  errorKey,
  type RoleAssignments,
  type RoleDeleteImpact,
} from './model.js';

const ONLY_MEMBER_SHOWN = 20;

/**
 * Xoá vai trò (UX review F21): a role nobody holds is deleted after one confirmation. A role that is still assigned
 * lists who holds it (people, units, heads, deputies, everyone) and offers "Gỡ hết và xoá", which removes those
 * assignments and the role in one request (`DELETE …?removeAssignments=true`) for a viewer who may also assign roles.
 * The lists sit outside the dialog's description paragraph (F27).
 */
export function RoleDeleteDialog({
  roleKey,
  name,
  open,
  onClose,
  onDeleted,
}: {
  readonly roleKey: string;
  readonly name: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDeleted: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const canAssign = useRolePermission('assign');
  const assignments = useSettingsData<{ data: RoleAssignments }>(
    `${rolePath(roleKey)}/assignments`,
    { active: open },
  );
  // Who loses what, and who is left with only "Thành viên" (04-xoa): read while the dialog is open.
  const impactRead = useSettingsData<{ data: RoleDeleteImpact }>(
    `${rolePath(roleKey)}/deleteImpact`,
    { active: open },
  );
  const impact = impactRead.data?.data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const data = assignments.data?.data;
  const held = data
    ? data.users.length > 0 ||
      data.units.length > 0 ||
      data.heads ||
      data.deputies ||
      data.everyone
    : false;
  const remove = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api.request({
        path: `${rolePath(roleKey)}${held ? '?removeAssignments=true' : ''}`,
        method: 'DELETE',
      });
      toaster.show({
        type: 'success',
        title: t('permissionAdmin.role.deleted'),
      });
      onDeleted();
    } catch (next) {
      setError(next);
      assignments.reload();
      impactRead.reload();
    } finally {
      setBusy(false);
    }
  };
  // Items keyed by id: names repeat (several people share one), so a name cannot key the list.
  const groups: {
    key: string;
    label: string;
    items: { key: string; label: string }[];
  }[] = data
    ? [
        {
          key: 'users',
          label: t('permissionAdmin.deleteRole.users', {
            count: data.users.length,
          }),
          items: data.users.map((user) => ({ key: user.id, label: user.name })),
        },
        {
          key: 'units',
          label: t('permissionAdmin.deleteRole.units', {
            count: data.units.length,
          }),
          items: data.units.map((unit) => ({
            key: unit.id,
            label: unit.title,
          })),
        },
        {
          key: 'positions',
          label: t('permissionAdmin.deleteRole.positions'),
          items: [
            ...(data.heads
              ? [{ key: 'heads', label: t('permissionAdmin.deleteRole.heads') }]
              : []),
            ...(data.deputies
              ? [
                  {
                    key: 'deputies',
                    label: t('permissionAdmin.deleteRole.deputies'),
                  },
                ]
              : []),
            ...(data.everyone
              ? [
                  {
                    key: 'everyone',
                    label: t('permissionAdmin.deleteRole.everyone'),
                  },
                ]
              : []),
          ],
        },
      ].filter((group) => group.items.length)
    : [];
  const message = errorKey(error);
  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      size='md'
      lead={<TileLead icon={ShieldCheck} tone={toneOf(roleKey)} />}
      eyebrow={t('permissionAdmin.role.dialog.deleteEyebrow')}
      title={t('permissionAdmin.role.deleteTitle', { name })}
      description={
        held
          ? t('permissionAdmin.deleteRole.held', {
              count: data?.recipientCount ?? 0,
            })
          : t('permissionAdmin.role.deleteDescription')
      }
      confirmLabel={
        held
          ? t('permissionAdmin.deleteRole.removeAll')
          : t('permissionAdmin.role.delete')
      }
      busy={busy}
      // A role still held can only be deleted by someone who may also take it away from those who hold it.
      disabled={!data || (held && !canAssign)}
      note={t('permissionAdmin.role.dialog.deleteNote')}
      onConfirm={() => void remove()}
      error={
        error ? (
          message ? (
            <p role='alert' className='text-sm text-destructive'>
              {t(message)}
            </p>
          ) : (
            <SettingsError error={error} inline />
          )
        ) : undefined
      }
    >
      {assignments.error ? (
        <SettingsError
          error={assignments.error}
          retry={assignments.reload}
          inline
        />
      ) : !data ? (
        <SettingsLoading />
      ) : held ? (
        <div className='flex flex-col gap-3 text-sm'>
          {impact ? (
            <section
              data-slot='delete-impact'
              className='flex flex-col gap-1.5 rounded-lg border bg-muted/40 p-3'
            >
              <p>
                {t('permissionAdmin.deleteRole.impact', {
                  count: impact.recipientCount,
                })}
              </p>
              {impact.onlyMemberCount ? (
                <>
                  <p className='font-medium'>
                    {t('permissionAdmin.deleteRole.onlyMember', {
                      count: impact.onlyMemberCount,
                    })}
                  </p>
                  <ul className='flex flex-wrap gap-1.5'>
                    {impact.people
                      .filter((person) => person.onlyMember)
                      .slice(0, ONLY_MEMBER_SHOWN)
                      .map((person) => (
                        <li
                          key={person.userId}
                          className='rounded-[calc(var(--radius)*0.45)] border bg-background px-2.5 py-0.5'
                        >
                          {person.name}
                        </li>
                      ))}
                    {impact.onlyMemberCount > ONLY_MEMBER_SHOWN ? (
                      <li className='py-0.5 text-muted-foreground'>
                        {t('permissionAdmin.deleteRole.andMore', {
                          count: impact.onlyMemberCount - ONLY_MEMBER_SHOWN,
                        })}
                      </li>
                    ) : null}
                  </ul>
                </>
              ) : (
                <p className='text-muted-foreground'>
                  {t('permissionAdmin.deleteRole.noneOnlyMember')}
                </p>
              )}
            </section>
          ) : null}
          {groups.map((group) => (
            <section key={group.key} className='flex flex-col gap-1'>
              <h3 className='font-semibold'>{group.label}</h3>
              <ul className='flex flex-wrap gap-1.5'>
                {group.items.map((item) => (
                  <li
                    key={item.key}
                    className='rounded-[calc(var(--radius)*0.45)] border px-2.5 py-0.5 text-sm'
                  >
                    {item.label}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!canAssign ? (
            <p className='text-muted-foreground'>
              {t('permissionAdmin.deleteRole.needAssign')}
            </p>
          ) : null}
        </div>
      ) : null}
    </ConfirmDialog>
  );
}
