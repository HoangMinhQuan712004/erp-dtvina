import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useId, useState, type ReactElement } from 'react';

import { useListData } from '#hooks/use-list-data';

import { Label } from '#components/ui/label';

import {
  useRolePermission,
  useSettingsData,
  useUserPermission,
} from '../hooks.js';
import {
  ROLES_PATH,
  rolePath,
  useRoleTone,
  useTitle,
  useViaLabel,
} from '../permissions/data.js';
import {
  errorKey,
  type AssignmentVia,
  type RoleSummary,
  type Title,
  type UnitRef,
  type UserRoleUnits,
} from '../permissions/model.js';
import {
  AssignmentList,
  RolePicker,
  type AssignmentItem,
} from '../permissions/role-assign.js';
import { HeldAt, UnitsDialog } from '../permissions/role-units.js';
import { useUndoableChange } from '../permissions/undo-change.js';
import { SettingsError } from '../shared.js';
import { useRoleCatalog } from './hooks.js';
import { refusalKey, rolesIn, type ErpUser } from './model.js';

/** A role the person holds, as the effective-permissions answer lists it. */
export interface HeldRole {
  readonly key: string;
  readonly title: Title;
  readonly unrestricted?: boolean;
  readonly via: readonly AssignmentVia[];
  /** The units "Cùng đơn vị" is narrowed to in effect; null when another way leaves it unlimited. */
  readonly unitLimit?: readonly UnitRef[] | null;
}

const NO_UNITS: readonly UnitRef[] = [];

/**
 * "Tại …" of one direct role when the effective-permissions answer is not readable (no Roles view): read from
 * `GET …/roles/:key/users/:userId`, which `user:*` view also opens.
 */
function FetchedHeldAt({
  path,
  name,
  canEdit,
  onEdit,
}: {
  readonly path: string;
  readonly name: string;
  readonly canEdit: boolean;
  readonly onEdit: (units: readonly UnitRef[]) => void;
}): ReactElement | null {
  const answer = useListData<{ data: UserRoleUnits }>(path);
  const units = answer.data?.data.units;
  if (!units) return null;
  return (
    <HeldAt
      units={units}
      name={name}
      onEdit={canEdit ? () => onEdit(units) : undefined}
    />
  );
}

/** Where a role held through a unit, a position or everyone is changed: the role's Người nhận. */
const recipientsOf = (key: string) => ({
  pathname: '/settings/permissions',
  search: `?role=${encodeURIComponent(key)}&sub=assignees`,
});

/**
 * Vai trò đang có, the first block of the profile's Quyền tab (access-redesign.md, "Hồ sơ"): every role the person holds
 * with how. Direct roles are added, removed and given their units ("tại đơn vị") here, each saved at once with Hoàn
 * tác, through `…/roles/:key/users/:userId` (the Roles assign permission or `user:*` assign-role). Roles held through a
 * unit, as head or deputy, or by everyone show their way of holding with a link to the role's Người nhận.
 */
export function PersonRoles({
  user,
  held,
  onSaved,
}: {
  readonly user: ErpUser;
  /** From the effective-permissions answer; without Roles view only the direct roles are known, without units. */
  readonly held?: readonly HeldRole[];
  readonly onSaved: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const catalog = useRoleCatalog();
  const title = useTitle();
  const viaLabel = useViaLabel();
  const toneOf = useRoleTone();
  const byUsers = useUserPermission('assign-role');
  const byRoles = useRolePermission('assign');
  const canReadRoles = useRolePermission('read');
  const canReadUsers = useUserPermission('read');
  const summaries = useSettingsData<{ data: RoleSummary[] }>(ROLES_PATH, {
    active: canReadRoles,
  });
  /** Bumped after a save, so the units read per role are read again. */
  const [round, setRound] = useState(0);
  const saved = () => {
    setRound((value) => value + 1);
    onSaved();
  };
  const canAssign = byUsers || byRoles;
  const change = useUndoableChange();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [editing, setEditing] = useState<{
    key: string;
    name: string;
    units: readonly UnitRef[];
  } | null>(null);
  const scope = catalog.scope;
  const direct = rolesIn(user, scope?.key);
  const userPath = (key: string) =>
    `${rolePath(key)}/users/${encodeURIComponent(user.id)}`;
  /** The direct assignment at these units (empty: every unit); gives the role first when the person lacks it. */
  const holdAt = (key: string, units: readonly string[]) => async () => {
    await api.request({ path: userPath(key), method: 'PUT', json: { units } });
  };
  const drop = (key: string) => async () => {
    await api.request({ path: userPath(key), method: 'DELETE' });
  };
  /** The units the direct assignment is held at now, read just before it is removed so Hoàn tác restores them. */
  const unitsNow = async (key: string) => {
    const answer = await api.request<{ data: UserRoleUnits }>({
      path: userPath(key),
    });
    return answer.data.units.map((unit) => unit.id);
  };

  const items: AssignmentItem[] = [];
  const seen = new Set<string>();
  const directUnits = (role: HeldRole) =>
    role.via.find((via) => via.kind === 'direct')?.units ?? NO_UNITS;
  for (const role of held ?? []) {
    seen.add(role.key);
    const isDirect = direct.includes(role.key);
    const units = directUnits(role);
    const name = title(role.title, role.key);
    items.push({
      id: role.key,
      kind: 'role',
      title: name,
      tone: toneOf(role.key),
      direct: isDirect,
      sources: role.via
        .filter((via) => via.kind !== 'direct')
        .map((via) => ({ label: viaLabel(via), to: recipientsOf(role.key) })),
      detail:
        isDirect && !role.unrestricted ? (
          <HeldAt
            units={units}
            name={name}
            note={
              units.length && role.unitLimit === null
                ? t('permissionAdmin.units.widened')
                : undefined
            }
            onEdit={
              canAssign && canReadRoles
                ? () => setEditing({ key: role.key, name, units })
                : undefined
            }
          />
        ) : undefined,
    });
  }
  for (const key of direct)
    if (!seen.has(key)) {
      const name = catalog.title(key);
      const unrestricted = summaries.data?.data.find(
        (role) => role.key === key,
      )?.unrestricted;
      items.push({
        id: key,
        kind: 'role',
        title: name,
        tone: toneOf(key),
        direct: true,
        detail:
          !held && (canReadRoles || canReadUsers) && !unrestricted ? (
            <FetchedHeldAt
              key={`${key}:${round}`}
              path={userPath(key)}
              name={name}
              canEdit={canAssign && canReadRoles}
              onEdit={(units) => setEditing({ key, name, units })}
            />
          ) : undefined,
      });
    }

  const run = async (
    apply: () => Promise<void>,
    undo: () => Promise<void>,
    toast: string,
    undone: string,
  ) => {
    setBusy(true);
    setError(undefined);
    try {
      await change({
        apply,
        undo,
        title: toast,
        undone,
        onDone: saved,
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
      holdAt(key, []),
      drop(key),
      t('permissionAdmin.assign.added', {
        role: catalog.title(key),
        name: user.name,
      }),
      t('permissionAdmin.assign.addUndone', {
        role: catalog.title(key),
        name: user.name,
      }),
    );
  const remove = (item: AssignmentItem) => {
    let before: readonly string[] = [];
    void run(
      async () => {
        before = await unitsNow(item.id);
        await drop(item.id)();
      },
      async () => holdAt(item.id, before)(),
      t('permissionAdmin.assign.removed', {
        role: item.title,
        name: user.name,
      }),
      t('permissionAdmin.assign.removeUndone', {
        role: item.title,
        name: user.name,
      }),
    );
  };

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
  const refusal = refusalKey(error) ?? errorKey(error);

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
        canChange={canAssign}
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
      {editing ? (
        <UnitsDialog
          open
          roleName={editing.name}
          personName={user.name}
          userId={user.id}
          units={editing.units}
          unitScoped={
            summaries.data?.data.find((role) => role.key === editing.key)
              ?.unitScoped
          }
          onClose={() => setEditing(null)}
          onSave={async (next) => {
            await change({
              apply: holdAt(
                editing.key,
                next.map((unit) => unit.id),
              ),
              undo: holdAt(
                editing.key,
                editing.units.map((unit) => unit.id),
              ),
              title: t('permissionAdmin.assign.unitsSaved', {
                role: editing.name,
                name: user.name,
              }),
              undone: t('permissionAdmin.assign.undone'),
              onDone: saved,
              onUndoError: setError,
            });
          }}
        />
      ) : null}
    </section>
  );
}
