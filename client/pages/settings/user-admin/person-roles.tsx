import { useApiClient, useSubmission } from '@nocobase/app-client';
import {
  UsersClient,
  type UserRoleValue,
} from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useId, useMemo, useState, type ReactElement } from 'react';

import { Label } from '#components/ui/label';

import { useUserPermission } from '../hooks.js';
import { useRoleTone, useTitle, useViaLabel } from '../permissions/data.js';
import type { AssignmentVia, Title } from '../permissions/model.js';
import {
  AssignmentList,
  RolePicker,
  type AssignmentItem,
} from '../permissions/role-assign.js';
import { useUndoableChange } from '../permissions/undo-change.js';
import { SettingsError } from '../shared.js';
import { useRoleCatalog } from './hooks.js';
import { refusalKey, rolesIn, type ErpUser } from './model.js';

/** A role the person holds, as the effective-permissions answer lists it. */
export interface HeldRole {
  readonly key: string;
  readonly title: Title;
  readonly via: readonly AssignmentVia[];
}

/** Where a role held through a unit, a position or everyone is changed: the role's Người nhận. */
const recipientsOf = (key: string) => ({
  pathname: '/settings/permissions',
  search: `?role=${encodeURIComponent(key)}&sub=assignees`,
});

/**
 * Vai trò đang có, the first block of the profile's Quyền tab (access-redesign.md, "Hồ sơ"): every role the person holds
 * with how. Direct roles are added and removed here, saved at once with Hoàn tác, through the Users plugin's role-scope
 * route (the `user:*` assign-role permission, as before). Roles held through a unit, as head or deputy, or by everyone
 * show their way of holding with a link to the role's Người nhận, where they are changed.
 */
export function PersonRoles({
  user,
  held,
  onSaved,
}: {
  readonly user: ErpUser;
  /** From the effective-permissions answer; without Roles view only the direct roles are known. */
  readonly held?: readonly HeldRole[];
  readonly onSaved: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const client = useMemo(() => new UsersClient(api), [api]);
  const submission = useSubmission();
  const catalog = useRoleCatalog();
  const title = useTitle();
  const viaLabel = useViaLabel();
  const toneOf = useRoleTone();
  const canAssign = useUserPermission('assign-role', user.id);
  const change = useUndoableChange();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const scope = catalog.scope;
  const direct = rolesIn(user, scope?.key);

  const items: AssignmentItem[] = [];
  const seen = new Set<string>();
  for (const role of held ?? []) {
    seen.add(role.key);
    items.push({
      id: role.key,
      kind: 'role',
      title: title(role.title, role.key),
      tone: toneOf(role.key),
      direct: direct.includes(role.key),
      sources: role.via
        .filter((via) => via.kind !== 'direct')
        .map((via) => ({ label: viaLabel(via), to: recipientsOf(role.key) })),
    });
  }
  for (const key of direct)
    if (!seen.has(key))
      items.push({
        id: key,
        kind: 'role',
        title: catalog.title(key),
        tone: toneOf(key),
        direct: true,
      });

  const valueOf = (keys: readonly string[]): UserRoleValue =>
    scope?.selection === 'single' ? (keys[0] ?? '') : [...keys];
  const save = (keys: readonly string[]) => async () => {
    if (!scope) return;
    const value = valueOf(keys);
    await submission.run({ action: 'roles', id: user.id, value }, (key) =>
      client.replaceRoleScope(user.id, scope.key, value, key),
    );
  };
  const run = async (
    next: readonly string[],
    toast: string,
    undone: string,
  ) => {
    setBusy(true);
    setError(undefined);
    try {
      await change({
        apply: save(next),
        undo: save(direct),
        title: toast,
        undone,
        onDone: onSaved,
        onUndoError: setError,
      });
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  };
  const add = (key: string) =>
    void run(
      scope?.selection === 'single' ? [key] : [...direct, key],
      t('permissionAdmin.assign.added', {
        role: catalog.title(key),
        name: user.name,
      }),
      t('permissionAdmin.assign.addUndone', {
        role: catalog.title(key),
        name: user.name,
      }),
    );
  const remove = (item: AssignmentItem) =>
    void run(
      direct.filter((key) => key !== item.id),
      t('permissionAdmin.assign.removed', {
        role: item.title,
        name: user.name,
      }),
      t('permissionAdmin.assign.removeUndone', {
        role: item.title,
        name: user.name,
      }),
    );

  const removable = (key: string) =>
    scope?.options.find((option) => option.value === key)?.removable !== false;
  const choices = (scope?.options ?? [])
    .filter(
      (option) => option.assignable !== false && !direct.includes(option.value),
    )
    .map((option) => ({
      value: option.value,
      label: catalog.title(option.value),
    }));
  const refusal = refusalKey(error);

  return (
    <section className='flex flex-col gap-2'>
      <h3 className='text-sm font-semibold'>
        {t('permissionAdmin.users.sheet.roles')}
      </h3>
      <AssignmentList
        label={t('permissionAdmin.users.sheet.roles')}
        items={items.map((item) =>
          item.direct && !removable(item.id)
            ? {
                ...item,
                direct: false,
                sources: [
                  { label: t('permissionAdmin.via.direct') },
                  ...(item.sources ?? []),
                ],
              }
            : item,
        )}
        canChange={canAssign && Boolean(scope)}
        busy={busy}
        empty={t('permissionAdmin.users.noRoles')}
        onRemove={remove}
      />
      {canAssign && scope ? (
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor={`${id}-add`} className='sr-only'>
            {t('permissionAdmin.assign.addRole')}
          </Label>
          <RolePicker
            id={`${id}-add`}
            label={t('permissionAdmin.assign.addRole')}
            placeholder={t('permissionAdmin.assign.addRole')}
            choices={choices}
            disabled={busy}
            onPick={(key) => {
              if (key) add(key);
            }}
          />
        </div>
      ) : null}
      <p className='text-xs text-muted-foreground'>
        {t('permissionAdmin.users.sheet.sum')}
      </p>
      {error ? (
        refusal ? (
          <p role='alert' className='text-sm text-destructive'>
            {t(refusal)}
          </p>
        ) : (
          <SettingsError error={error} inline />
        )
      ) : null}
    </section>
  );
}
