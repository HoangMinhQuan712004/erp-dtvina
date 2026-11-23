import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil, Plus, ShieldCheck, X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';

import { DataTable, type DataTableCardParts } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { EmptyLine, TabBody } from '#components/list-detail';
import { ToneChip } from '#components/tone-chip';
import type { IdentityTone } from '#components/tone';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';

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
  useViaChipLabel,
  VIA_TONES,
} from '../permissions/data.js';
import {
  errorKey,
  type AssignmentVia,
  type RoleSummary,
  type Title,
  type UnitRef,
  type UserRoleUnits,
} from '../permissions/model.js';
import { PrivilegedTile } from '../permissions/role-nav.js';
import { UnitsDialog, type UnitChoice } from '../permissions/role-units.js';
import { useUndoableChange } from '../permissions/undo-change.js';
import { SettingsError } from '../shared.js';
import { AddRolesDialog, type RoleOption } from './add-roles-dialog.js';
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

/** Where a role held through a unit, a position or everyone is changed: the role's Người nhận. */
const recipientsOf = (key: string) => ({
  pathname: '/settings/permissions',
  search: `?role=${encodeURIComponent(key)}&sub=assignees`,
});

const viaKey = (via: AssignmentVia) =>
  via.kind === 'unit' ? `unit-${via.unitId}` : via.kind;

/** One row of the table: a role and every way the person holds it. */
interface RoleRow {
  readonly key: string;
  readonly title: string;
  readonly tone: IdentityTone;
  readonly unrestricted: boolean;
  /** Held directly and removable here. */
  readonly direct: boolean;
  /** Held directly but not removable (a protected role): its chip shows, without ✎ and ✕. */
  readonly fixed: boolean;
  /** The direct assignment's units, when known; undefined: read them from the role route. */
  readonly units?: readonly UnitRef[];
  /** The direct units do not narrow anything, since another way holds the role at every unit. */
  readonly widened: boolean;
  readonly others: readonly AssignmentVia[];
}

interface RoleCells {
  readonly roleCell: (row: RoleRow) => ReactNode;
  readonly chips: (row: RoleRow) => ReactNode;
  readonly removeButton: (row: RoleRow) => ReactNode;
}

const RoleCellsContext = createContext<RoleCells | null>(null);

/** One part of a row, drawn by the table's owner with its current state. */
function RoleCellOf({
  row,
  part,
}: {
  readonly row: RoleRow;
  readonly part: 'role' | 'via' | 'remove';
}): ReactNode {
  const cells = useContext(RoleCellsContext);
  if (!cells) return null;
  if (part === 'role') return cells.roleCell(row);
  if (part === 'via') return cells.chips(row);
  return cells.removeButton(row);
}

/** A phone shows each role as a card: its name, then how it is held, the row actions (✕) at its corner. */
function renderRoleCard(
  row: { original: RoleRow },
  card: DataTableCardParts,
): ReactNode {
  return (
    <div className='flex items-start gap-2'>
      <div className='flex min-w-0 flex-1 flex-col gap-1.5'>
        <RoleCellOf row={row.original} part='role' />
        <div className='pl-8'>
          <RoleCellOf row={row.original} part='via' />
        </div>
      </div>
      {card.actions}
    </div>
  );
}

/**
 * "Trực tiếp, tại …" of one direct role when the effective-permissions answer is not readable (no Roles view): the
 * units read from `GET …/roles/:key/users/:userId`, which `user:*` view also opens.
 */
function FetchedDirectChip({
  path,
  render,
}: {
  readonly path: string;
  readonly render: (units: readonly UnitRef[]) => ReactElement;
}): ReactElement {
  const answer = useListData<{ data: UserRoleUnits }>(path);
  return render(answer.data?.data.units ?? NO_UNITS);
}

/**
 * Vai trò đang có, the first part of the profile's Quyền tab (roles-page-ui.md, mục 4, "Người dùng theo khuôn"): a
 * toolbar with "Thêm vai trò", then one table of every role the person holds with how (Cách nhận, a chip per way in
 * the tones of a role's Người nhận). A direct role is changed in place: ✎ on its chip sets the units it is held at, ✕
 * removes it, each saved at once with Hoàn tác, through `…/roles/:key/users/:userId` (the Roles assign permission or
 * `user:*` assign-role). A role held through a unit, as head or deputy, or by everyone links to the role's Người nhận,
 * where that is changed. `children` follow the table in the same scrolling body (Quyền thực tế, Kiểm tra).
 */
export function PersonRoles({
  user,
  held,
  onSaved,
  children,
}: {
  readonly user: ErpUser;
  /** From the effective-permissions answer; without Roles view only the direct roles are known, without units. */
  readonly held?: readonly HeldRole[];
  readonly onSaved: () => void;
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const catalog = useRoleCatalog();
  const title = useTitle();
  const chipLabel = useViaChipLabel();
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
  const saved = useCallback(() => {
    setRound((value) => value + 1);
    onSaved();
  }, [onSaved]);
  const canAssign = byUsers || byRoles;
  // Units are picked from the unit list, which needs Roles view.
  const canEditUnits = canAssign && canReadRoles;
  const change = useUndoableChange();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{
    key: string;
    name: string;
    units: readonly UnitRef[];
  } | null>(null);
  const scope = catalog.scope;
  const direct = rolesIn(user, scope?.key);
  const summaryOf = useCallback(
    (key: string) => summaries.data?.data.find((role) => role.key === key),
    [summaries.data],
  );
  const userPath = useCallback(
    (key: string) => `${rolePath(key)}/users/${encodeURIComponent(user.id)}`,
    [user.id],
  );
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
  const removable = (key: string) =>
    scope?.options.find((option) => option.value === key)?.removable !== false;

  const rows: RoleRow[] = [];
  const seen = new Set<string>();
  for (const role of held ?? []) {
    seen.add(role.key);
    const own = role.via.find((via) => via.kind === 'direct');
    const isDirect = direct.includes(role.key);
    const units = own?.kind === 'direct' ? (own.units ?? NO_UNITS) : NO_UNITS;
    rows.push({
      key: role.key,
      title: title(role.title, role.key),
      tone: toneOf(role.key),
      unrestricted: Boolean(role.unrestricted),
      direct: isDirect && removable(role.key),
      fixed: isDirect && !removable(role.key),
      units,
      widened: units.length > 0 && role.unitLimit === null,
      others: role.via.filter((via) => via.kind !== 'direct'),
    });
  }
  for (const key of direct)
    if (!seen.has(key))
      rows.push({
        key,
        title: catalog.title(key),
        tone: toneOf(key),
        unrestricted: Boolean(summaryOf(key)?.unrestricted),
        direct: removable(key),
        fixed: !removable(key),
        widened: false,
        others: [],
      });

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
  const remove = (row: RoleRow) => {
    let before: readonly string[] = [];
    void run(
      async () => {
        before = await unitsNow(row.key);
        await drop(row.key)();
      },
      async () => holdAt(row.key, before)(),
      t('permissionAdmin.assign.removed', { role: row.title, name: user.name }),
      t('permissionAdmin.assign.removeUndone', {
        role: row.title,
        name: user.name,
      }),
    );
  };
  /** Gives the picked roles at once; a refusal part-way takes back the ones already given and throws to the dialog. */
  const add = async (keys: readonly string[], units: readonly UnitChoice[]) => {
    const ids = units.map((unit) => unit.id);
    const unitsOf = (key: string) =>
      summaryOf(key)?.unitScoped === false ? [] : ids;
    const names = keys.map((key) => catalog.title(key)).join(', ');
    setError(undefined);
    await change({
      apply: async () => {
        const done: string[] = [];
        try {
          for (const key of keys) {
            await holdAt(key, unitsOf(key))();
            done.push(key);
          }
        } catch (failure) {
          await Promise.allSettled(done.map((key) => drop(key)()));
          throw failure;
        }
      },
      undo: async () => {
        for (const key of keys) await drop(key)();
      },
      title: t('userAdmin.access.added', {
        count: keys.length,
        roles: names,
        name: user.name,
      }),
      undone: t('userAdmin.access.addUndone', {
        count: keys.length,
        roles: names,
        name: user.name,
      }),
      onDone: saved,
      onUndoError: setError,
    });
  };

  const options: RoleOption[] = (scope?.options ?? [])
    .filter(
      (option) => option.assignable !== false && !direct.includes(option.value),
    )
    .map((option) => ({
      key: option.value,
      title: catalog.title(option.value),
      tone: toneOf(option.value),
      unitScoped: summaryOf(option.value)?.unitScoped,
    }));

  /** The chip of the direct assignment: "Trực tiếp, tại …", with ✎ for its units when they can be changed here. */
  const directChip = (row: RoleRow, units: readonly UnitRef[]) => {
    const label = chipLabel({ kind: 'direct', units });
    const tone = VIA_TONES.direct;
    if (!row.direct || row.unrestricted || !canEditUnits)
      return <ToneChip tone={tone}>{label}</ToneChip>;
    const name = t('permissionAdmin.units.editFor', { name: row.title });
    return (
      <button
        type='button'
        disabled={busy}
        aria-label={name}
        title={name}
        className='rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 pointer-coarse:min-h-11'
        onClick={() =>
          setEditing({ key: row.key, name: row.title, units: units })
        }
      >
        <ToneChip tone={tone} className='cursor-pointer'>
          <span className='inline-flex items-center gap-1'>
            {label}
            <Pencil aria-hidden='true' className='size-3' />
          </span>
        </ToneChip>
      </button>
    );
  };

  const chips = (row: RoleRow) => (
    <span className='flex flex-wrap items-center gap-1'>
      {row.direct || row.fixed ? (
        row.units ? (
          directChip(row, row.units)
        ) : canReadRoles || canReadUsers ? (
          <FetchedDirectChip
            key={`${row.key}:${round}`}
            path={userPath(row.key)}
            render={(units) => directChip(row, units)}
          />
        ) : (
          directChip(row, NO_UNITS)
        )
      ) : null}
      {row.others.map((via) => {
        const chip = (
          <ToneChip tone={VIA_TONES[via.kind]}>{chipLabel(via)}</ToneChip>
        );
        return canReadRoles ? (
          <Link
            key={viaKey(via)}
            to={recipientsOf(row.key)}
            title={t('userAdmin.access.changeAtRole', { role: row.title })}
            className='rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring'
          >
            {chip}
          </Link>
        ) : (
          <span key={viaKey(via)}>{chip}</span>
        );
      })}
      {row.widened ? (
        <span className='text-xs text-muted-foreground'>
          {t('permissionAdmin.units.widened')}
        </span>
      ) : null}
    </span>
  );

  const removeButton = (row: RoleRow) => {
    if (!row.direct || !canAssign) return null;
    const label = t('permissionAdmin.assign.remove', { name: row.title });
    return (
      <Button
        variant='ghost'
        size='icon-sm'
        className='pointer-coarse:size-11'
        disabled={busy}
        aria-label={label}
        title={label}
        onClick={() => remove(row)}
      >
        <X />
      </Button>
    );
  };

  const roleCell = (row: RoleRow) => (
    <span className='flex min-w-0 items-center gap-2'>
      {row.unrestricted ? (
        <PrivilegedTile size={24} />
      ) : (
        <IconTile icon={ShieldCheck} tone={row.tone} size={24} />
      )}
      <span className='min-w-0 font-medium break-words'>{row.title}</span>
    </span>
  );

  // The cells read the latest state through the context: the column definitions stay the same between renders, since
  // a new `cell` function is a new component type and would mount its cell afresh, losing the button under a click.
  const cells: RoleCells = { roleCell, chips, removeButton };
  const columns = useMemo<ColumnDef<RoleRow>[]>(
    () => [
      {
        id: 'role',
        accessorFn: (row) => row.title,
        header: t('userAdmin.access.role'),
        enableSorting: false,
        cell: ({ row }) => <RoleCellOf row={row.original} part='role' />,
      },
      {
        id: 'via',
        accessorFn: (row) => row.others.map((via) => via.kind).join(','),
        header: t('userAdmin.access.via'),
        enableSorting: false,
        meta: { plain: true },
        cell: ({ row }) => <RoleCellOf row={row.original} part='via' />,
      },
      {
        id: 'actions',
        header: () => (
          <span className='sr-only'>
            {t('permissionAdmin.recipients.actions')}
          </span>
        ),
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => <RoleCellOf row={row.original} part='remove' />,
      },
    ],
    [t],
  );

  const refusal = refusalKey(error) ?? errorKey(error);
  const heading = t('permissionAdmin.users.sheet.roles');

  return (
    <>
      {/* The tab's toolbar, as `TabToolbar` draws it, with the tab's title where a search would be. `TabToolbar` puts
          its children on a line of their own under the main button on a phone, which suits filters but not a title. */}
      <div
        data-slot='tab-toolbar'
        className='flex shrink-0 items-center gap-2 border-b px-3 py-2.5 md:min-h-13 md:px-5'
      >
        <h3 className='min-w-0 flex-1 text-sm font-semibold'>{heading}</h3>
        {canAssign && scope ? (
          <Button
            className='shrink-0'
            disabled={busy || !options.length}
            title={options.length ? undefined : t('userAdmin.access.noChoices')}
            onClick={() => setAdding(true)}
          >
            <Plus />
            {t('userAdmin.access.add')}
          </Button>
        ) : null}
      </div>
      <TabBody className='flex flex-col gap-6'>
        <section aria-label={heading} className='flex flex-col gap-2'>
          {rows.length ? (
            <RoleCellsContext.Provider value={cells}>
              <DataTable<RoleRow>
                tableId={null}
                columns={columns}
                data={rows}
                getRowId={(row) => row.key}
                pagination={false}
                renderCard={renderRoleCard}
              />
            </RoleCellsContext.Provider>
          ) : (
            <EmptyLine>{t('permissionAdmin.users.noRoles')}</EmptyLine>
          )}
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
        {children}
      </TabBody>
      {adding ? (
        <AddRolesDialog
          personName={user.name}
          userId={user.id}
          options={options}
          canPickUnits={canReadRoles}
          onClose={() => setAdding(false)}
          onAdd={add}
        />
      ) : null}
      {editing ? (
        <UnitsDialog
          open
          roleName={editing.name}
          personName={user.name}
          userId={user.id}
          units={editing.units}
          unitScoped={summaryOf(editing.key)?.unitScoped}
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
    </>
  );
}
