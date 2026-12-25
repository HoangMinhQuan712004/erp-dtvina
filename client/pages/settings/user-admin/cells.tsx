/**
 * Người dùng changed cell by cell (mock `mo-nguoi-dung`, `fullEntry` off): Phòng, Vị trí and Vai trò are picked where
 * they stand and saved by one Lưu; "Đang giữ" is the work each person holds. Each change is the same call the profile
 * makes (`org/users/:id/units`, `org/units/:id`, a role's person), so the same rules and history apply.
 */
import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { useState, type ReactElement, type ReactNode } from 'react';

import {
  CellSaveBar,
  ChoiceList,
  EditCell,
  useCellEdits,
} from '#components/cell-edit/index';

import { useRolePermission, useSettingsData } from '../hooks.js';
import type { OrgUnitRow } from '../organization/model.js';
import { rolePath } from '../permissions/data.js';
import { useRoleCatalog, useUnitTone } from './hooks.js';
import { RoleChecks } from './role-checks.js';
import { UnitTile } from './unit-tile.js';
import { rolesIn, type ErpUser, type OrgUserUnits } from './model.js';

type Position = 'head' | 'deputy' | 'staff';
const DEFAULT_ROLE = 'member';

export function useUserCells(reload: () => void): {
  readonly columns: (column: ColumnDef<ErpUser>) => ColumnDef<ErpUser>[];
  readonly bar: ReactElement;
  /** The units in effect, for the Phòng filter. */
  readonly units: readonly OrgUnitRow[];
  /** Phòng, Vị trí and Vai trò of one person as label and cell, for the profile on a phone. */
  readonly fields: (
    user: ErpUser,
  ) => readonly { readonly label: string; readonly cell: ReactNode }[];
} {
  const { t } = useTranslation();
  const api = useApiClient();
  const roles = useRoleCatalog();
  const edits = useCellEdits();
  const unitTone = useUnitTone();
  const canOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'update',
  }).can;
  const canReadOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'read',
  }).can;
  const canAssign = useRolePermission('assign');
  const units = useSettingsData<{ data: readonly OrgUnitRow[] }>('org/units', {
    active: canReadOrg,
  });
  const open = (units.data?.data ?? []).filter((unit) => unit.effective);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const word = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.userCells.${key}`, values));
  const unitTitle = (id: string): string =>
    open.find((unit) => unit.id === id)?.title ?? id;
  const rolesOf = (user: ErpUser): string[] =>
    rolesIn(user)
      .filter((key) => key !== DEFAULT_ROLE)
      .sort();

  // Every person with a change, as they were when it was made: the list may page away before Lưu.
  const [held, setHeld] = useState<ReadonlyMap<string, ErpUser>>(new Map());
  const set = <T,>(user: ErpUser, field: string, value: T, saved: T): void => {
    edits.set(`${user.id}:${field}`, value, saved);
    setHeld((old) => new Map(old).set(user.id, user));
  };

  async function savePerson(user: ErpUser): Promise<void> {
    const at = (field: string): boolean => edits.changed(`${user.id}:${field}`);
    const before = user.primaryUnit?.id ?? null;
    const unit = edits.value<string | null>(`${user.id}:unit`, before);
    if (at('unit') && unit) {
      const current = await api.request<{ data: OrgUserUnits }>({
        path: `org/users/${encodeURIComponent(user.id)}`,
      });
      const kept = current.data.units.filter(
        (row) => row.id !== unit && row.id !== before,
      );
      await api.request({
        path: `org/users/${encodeURIComponent(user.id)}/units`,
        method: 'PUT',
        json: {
          units: [
            { unitId: unit, primary: true, title: user.jobTitle ?? null },
            ...kept.map((row) => ({
              unitId: row.id,
              title: row.jobTitle ?? null,
            })),
          ],
        },
      });
    }
    if (at('position') && unit) {
      const position = edits.value<Position>(`${user.id}:position`, 'staff');
      // Read again: the move above, or someone else, may have changed the seats.
      const fresh = await api.request<{ data: readonly OrgUnitRow[] }>({
        path: 'org/units',
      });
      const seat = fresh.data.find((row) => row.id === unit);
      if (seat) {
        const deputies = seat.deputies
          .map((person) => person.id)
          .filter((id) => id !== user.id);
        await api.request({
          path: `org/units/${encodeURIComponent(unit)}`,
          method: 'PATCH',
          json: {
            headId:
              position === 'head'
                ? user.id
                : seat.head?.id === user.id
                  ? null
                  : (seat.head?.id ?? null),
            deputyIds:
              position === 'deputy' ? [...deputies, user.id] : deputies,
          },
        });
      }
    }
    if (at('roles')) {
      const was = rolesOf(user);
      const next = edits.value<string[]>(`${user.id}:roles`, was);
      for (const key of next.filter((key) => !was.includes(key)))
        await api.request({
          path: `${rolePath(key)}/users/${encodeURIComponent(user.id)}`,
          method: 'PUT',
          json: { units: [] },
        });
      for (const key of was.filter((key) => !next.includes(key)))
        await api.request({
          path: `${rolePath(key)}/users/${encodeURIComponent(user.id)}`,
          method: 'DELETE',
        });
    }
  }

  async function save(): Promise<void> {
    setSaving(true);
    setError(undefined);
    const ids = new Set(
      edits.entries.map(([key]) => key.slice(0, key.lastIndexOf(':'))),
    );
    try {
      for (const id of ids) {
        const user = held.get(id);
        if (user) await savePerson(user);
      }
      edits.reset();
    } catch (failure) {
      const found = failure as { message?: string };
      setError(found.message ?? word('failed'));
    }
    setSaving(false);
    reload();
    units.reload();
  }

  const unitColumn = (base: ColumnDef<ErpUser>): ColumnDef<ErpUser> => ({
    ...base,
    header: word('unit'),
    meta: { label: word('unit'), minWidth: 170, fitWidth: 180 },
    cell: ({ row: { original: user } }) => {
      const saved = user.primaryUnit?.id ?? null;
      const value = edits.value<string | null>(`${user.id}:unit`, saved);
      return (
        <EditCell
          label={word('unitOf', { name: user.name })}
          changed={edits.changed(`${user.id}:unit`)}
          readOnly={!canOrg || Boolean(user.disabledAt)}
          content={
            value ? (
              <span className='flex min-w-0 items-center gap-2'>
                <UnitTile
                  title={
                    value === saved
                      ? user.primaryUnit!.title
                      : unitTitle(value)
                  }
                  tone={unitTone(value)}
                />
                <span className='truncate'>
                  {value === saved ? user.primaryUnit!.title : unitTitle(value)}
                  {(user.unitCount ?? 1) > 1 ? ` +${user.unitCount! - 1}` : ''}
                </span>
              </span>
            ) : (
              <span className='font-semibold text-(--status-warning)'>
                {word('pickUnit')}
              </span>
            )
          }
        >
          {(close) => (
            <ChoiceList
              value={value}
              options={open.map((unit) => ({
                value: unit.id,
                title: unit.title,
              }))}
              onPick={(next) => {
                set<string | null>(user, 'unit', next, saved);
                close();
              }}
            />
          )}
        </EditCell>
      );
    },
  });

  const positionColumn: ColumnDef<ErpUser> = {
    id: 'position',
    header: word('position'),
    meta: { label: word('position'), minWidth: 140, fitWidth: 150 },
    cell: ({ row: { original: user } }) => {
      const saved: Position = user.position ?? 'staff';
      const value = edits.value<Position>(`${user.id}:position`, saved);
      const unit = edits.value<string | null>(
        `${user.id}:unit`,
        user.primaryUnit?.id ?? null,
      );
      if (!unit) return <span className='text-muted-foreground'>–</span>;
      return (
        <EditCell
          label={word('positionOf', { name: user.name })}
          changed={edits.changed(`${user.id}:position`)}
          readOnly={!canOrg || Boolean(user.disabledAt)}
          content={
            <span className='truncate'>{word(`positions.${value}`)}</span>
          }
        >
          {(close) => (
            <ChoiceList
              value={value}
              options={(['head', 'deputy', 'staff'] as const).map(
                (position) => {
                  const seat = open.find((row) => row.id === unit);
                  return {
                    value: position,
                    title: word(`positions.${position}`),
                    note: position === 'head' ? seat?.head?.name : undefined,
                  };
                },
              )}
              onPick={(next) => {
                set<Position>(user, 'position', next as Position, saved);
                close();
              }}
            />
          )}
        </EditCell>
      );
    },
  };

  const rolesColumn = (base: ColumnDef<ErpUser>): ColumnDef<ErpUser> => ({
    ...base,
    meta: { label: word('roles'), minWidth: 170, fitWidth: 180, wrap: true },
    cell: ({ row: { original: user } }) => {
      const saved = rolesOf(user);
      const value = edits.value<string[]>(`${user.id}:roles`, saved);
      const options = (roles.scope?.options ?? []).filter(
        (option) => option.value !== DEFAULT_ROLE,
      );
      return (
        <EditCell
          label={word('rolesOf', { name: user.name })}
          changed={edits.changed(`${user.id}:roles`)}
          readOnly={!canAssign || Boolean(user.disabledAt)}
          content={
            // Several role names wrap inside their cell (rule 22, bug #165).
            <span className='min-w-0 break-words whitespace-normal'>
              {value.length ? (
                value.map((key) => roles.title(key)).join(', ')
              ) : (
                <span className='text-muted-foreground'>–</span>
              )}
            </span>
          }
        >
          {() => (
            <RoleChecks
              options={options.map((option) => ({
                value: option.value,
                title: roles.title(option.value),
              }))}
              values={new Set(value)}
              onToggle={(key, on) =>
                set<string[]>(
                  user,
                  'roles',
                  (on
                    ? [...value, key]
                    : value.filter((item) => item !== key)
                  ).sort(),
                  saved,
                )
              }
            />
          )}
        </EditCell>
      );
    },
  });

  const workColumn: ColumnDef<ErpUser> = {
    id: 'openWork',
    header: word('holding'),
    meta: { label: word('holding'), minWidth: 100, fitWidth: 110 },
    cell: ({ row: { original: user } }) =>
      user.openWork ? (
        <span className='whitespace-nowrap'>
          {word('work', { count: user.openWork })}
          {user.lateWork ? (
            <b className='font-semibold text-destructive'>
              , {word('late', { count: user.lateWork })}
            </b>
          ) : null}
        </span>
      ) : (
        <span className='text-muted-foreground'>–</span>
      ),
  };

  const draw = (column: ColumnDef<ErpUser>, user: ErpUser): ReactNode =>
    (column.cell as (context: { row: { original: ErpUser } }) => ReactNode)({
      row: { original: user },
    });

  return {
    units: open,
    fields: (user) => [
      {
        label: word('unit'),
        cell: draw(unitColumn({} as ColumnDef<ErpUser>), user),
      },
      { label: word('position'), cell: draw(positionColumn, user) },
      {
        label: word('roles'),
        cell: draw(rolesColumn({} as ColumnDef<ErpUser>), user),
      },
    ],
    columns: (column) =>
      column.id === 'primaryUnit'
        ? [unitColumn(column), positionColumn]
        : column.id === 'roles'
          ? [rolesColumn(column), workColumn]
          : column.id === 'name'
            ? [
                {
                  ...column,
                  meta: { ...column.meta, minWidth: 200, fitWidth: 220 },
                },
              ]
            : column.id === 'lastSignInAt'
              ? [
                  {
                    ...column,
                    meta: { ...column.meta, minWidth: 150, fitWidth: 160 },
                    cell: (context) =>
                      context.row.original.lastSignInAt ? (
                        (column.cell as (value: typeof context) => ReactNode)(
                          context,
                        )
                      ) : (
                        <span className='text-muted-foreground'>
                          {word('neverIn')}
                        </span>
                      ),
                  },
                ]
              : column.id === 'email'
                ? [{ ...column, meta: { ...column.meta, defaultHidden: true } }]
                : [column],
    bar: (
      <CellSaveBar
        count={edits.count}
        saving={saving}
        error={error}
        onDiscard={() => {
          edits.reset();
          setError(undefined);
        }}
        onSave={() => void save()}
      />
    ),
  };
}
