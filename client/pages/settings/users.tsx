import { cn } from 'cn';
import { useListLocation } from '#hooks/use-list-location';
import { RecordLink } from '#components/record-link';
import { BackButton } from '#components/back-button';
import { safeReturnTo } from '../../lib/return-to.js';
import {
  readTableUrlState,
  useTableFilterUrlState,
  useTableUrlState,
  writeListQuery,
} from '#hooks/use-table-url-state';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableSearch,
  type DataTableBulkAction,
  type DataTableFilterField,
  type FilterCondition,
  serializeConditions,
} from '#components/data-table';
import type { ColumnDef, Row } from '@tanstack/react-table';
import {
  useRolePermission,
  useSettingsData,
  useUserPermission,
} from './hooks.js';
import {
  resolveListState,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  UsersClient,
  type UsersOptions,
} from '@nocobase/app-plugin-users/client/user-client';
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useEffect,
  type ReactElement,
} from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useResolvedPath,
} from 'react-router';
import {
  Building2,
  LogOut,
  Plus,
  ShieldMinus,
  ShieldPlus,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { useMediaQuery } from '#components/list-detail';
import { EmptyState } from '#components/empty-state';
import { Button } from '#components/ui/button';
import { RowActions } from '#components/row-actions';
import { SettingsError } from './shared.js';
import { DangerDialog, PersonLead } from '#components/overlay';
import {
  BulkResultDialog,
  BulkRoleDialog,
  BulkUnitDialog,
  DeleteUsersDialog,
} from './user-admin/bulk.js';
import {
  runBulk,
  useRoleCatalog,
  useSelfId,
  useUnitTone,
  type BulkPerson,
  type ResultRow,
} from './user-admin/hooks.js';
import { useRoleTone } from './permissions/data.js';
import {
  formatDate,
  refusalKey,
  rolesIn,
  withoutDefaultRole,
  type ErpUser,
  type UsersSummary,
} from './user-admin/model.js';
import {
  LastActive,
  PositionChip,
  RoleChips,
  UnitChip,
  UserCell,
  UserStateBadge,
} from './user-admin/parts.js';
import {
  choicesOf,
  USER_PAGE_SIZE,
  USER_PAGE_SIZES,
  USER_SORT_COLUMNS,
  userListParams,
} from './user-admin/list-query.js';
import { LockAccountDialog } from './user-admin/lock-dialog.js';
import { HandoverDialog } from './user-admin/handover-dialog.js';
import { NoUnitHint } from './user-admin/no-unit-hint.js';
import { ResetPasswordDialog } from './user-admin/password.js';
import {
  AddPersonDialog,
  type AddPersonWay,
} from './user-admin/add-person-dialog.js';
import type { InvitationRow } from './user-admin/invitations-model.js';
import { UsersTabs } from './user-admin/users-tabs.js';
import { InvitationsPopover } from './user-admin/invitations-popover.js';
import { StatusBadge } from '#components/status-badge';
import { useFeatureOff } from '#lib/features';
import { useUserCells } from './user-admin/cells.js';
import { QuickFilters, type QuickFilter } from './user-admin/quick-filters.js';
import { NewPeople } from './user-admin/new-people.js';

/**
 * The Filter menu's fields that `GET /api/erp/users` takes as parameters of its own (docs/design/table.md, "Lọc nâng
 * cao"; the owner dropped presets on 2026-11-22): the account state, "no unit" and "never signed in". With no state
 * condition the list keeps to active accounts: the disabled ones are the archive.
 */
const USER_FILTER_FIELDS = ['status', 'unit', 'signIn'] as const;

/** What the Users list's presets of an older link stand for now. */
const LEGACY_PRESETS: Readonly<Record<string, readonly FilterCondition[]>> = {
  noUnit: [{ field: 'unit', op: 'in', value: ['none'] }],
  neverSignedIn: [{ field: 'signIn', op: 'in', value: ['never'] }],
  disabled: [{ field: 'status', op: 'in', value: ['disabled'] }],
  withDisabled: [{ field: 'status', op: 'in', value: ['enabled', 'disabled'] }],
};

type SingleAction = 'disable' | 'enable' | 'revokeSessions';

/** The row's own menu (components.md, RowActions): every action the viewer may run on this person. */
function UserActions({
  user,
  self,
  onDone,
  onResetPassword,
  onDelete,
}: {
  readonly user: ErpUser;
  readonly self: boolean;
  readonly onDone: () => void;
  readonly onResetPassword: (user: ErpUser) => void;
  readonly onDelete: (user: ErpUser) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const location = useLocation();
  const client = useMemo(() => new UsersClient(api), [api]);
  const canUpdate = useUserPermission('update', user.id);
  const canDisable = useUserPermission('disable', user.id);
  const canEnable = useUserPermission('enable', user.id);
  const canRevoke = useUserPermission('revoke-sessions', user.id);
  const canReset = useUserPermission('reset-password', user.id);
  const canDelete = useUserPermission('delete', user.id);
  const [action, setAction] = useState<SingleAction>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const submission = useSubmission();
  const run = async () => {
    if (!action) return;
    setBusy(true);
    setError(undefined);
    try {
      const outcome = await submission.run(
        { action, id: user.id },
        async (key) => {
          await client[action](user.id, key);
          return true;
        },
      );
      if (!outcome) return;
      toaster.show({
        type: 'success',
        title: t(`settings.userActionSaved.${action}`, { name: user.name }),
      });
      setAction(undefined);
      onDone();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };
  const refusal = refusalKey(error);
  return (
    <>
      <RowActions
        label={t('settings.actionsFor', { name: user.name })}
        actions={[
          canUpdate && {
            key: 'edit',
            label: t('userAdmin.actions.edit'),
            render: (
              <Link
                to={{ pathname: `${user.id}/edit`, search: location.search }}
              />
            ),
          },
          canReset && {
            key: 'resetPassword',
            label: t('userAdmin.actions.resetPassword'),
            onClick: () => onResetPassword(user),
          },
          canRevoke && {
            key: 'revokeSessions',
            label: t('settings.revokeSessions'),
            onClick: () => setAction('revokeSessions'),
          },
          Boolean(user.disabledAt) &&
            canEnable && {
              key: 'enable',
              label: t('userAdmin.actions.enable'),
              onClick: () => setAction('enable'),
            },
          !user.disabledAt &&
            canDisable &&
            !self && {
              key: 'disable',
              label: t('userAdmin.actions.disable'),
              destructive: true,
              onClick: () => setAction('disable'),
            },
          canDelete &&
            !self && {
              key: 'delete',
              label: t('userAdmin.actions.delete'),
              destructive: true,
              onClick: () => onDelete(user),
            },
        ]}
      />
      {action === 'disable' ? (
        <LockAccountDialog
          user={user}
          onClose={() => setAction(undefined)}
          onDone={() => {
            setAction(undefined);
            onDone();
          }}
        />
      ) : null}
      <DangerDialog
        open={Boolean(action) && action !== 'disable'}
        tone={action === 'enable' ? 'neutral' : 'danger'}
        lead={
          action === 'enable' ? (
            <PersonLead id={user.id} name={user.name} />
          ) : undefined
        }
        title={t(
          `settings.${action === 'disable' ? 'disableTitle' : action === 'enable' ? 'enableTitle' : 'revokeTitle'}`,
          { name: user.name },
        )}
        meta={<UserStateBadge user={user} size='sm' />}
        consequences={[
          t(
            action === 'disable'
              ? 'settings.disableHint'
              : action === 'enable'
                ? 'settings.enableHint'
                : self
                  ? 'userAdmin.actions.revokeSelfHint'
                  : 'settings.revokeHint',
          ),
        ]}
        error={
          error ? (
            refusal ? (
              <p role='alert' className='text-sm text-destructive'>
                {t(refusal)}
              </p>
            ) : (
              <SettingsError error={error} inline />
            )
          ) : undefined
        }
        options={[
          {
            value: action ?? 'disable',
            action: t(
              action === 'enable'
                ? 'userAdmin.actions.enable'
                : action === 'disable'
                  ? 'userAdmin.actions.disable'
                  : 'settings.revokeSessions',
            ),
            label: '',
          },
        ]}
        busy={busy || submission.submitting}
        onClose={() => {
          setAction(undefined);
          setError(undefined);
        }}
        onConfirm={() => void run()}
      />
    </>
  );
}

/** The name as a link to the profile, which needs the read permission on that person; otherwise plain text. */
function ProfileName({ user }: { readonly user: ErpUser }): ReactElement {
  const location = useLocation();
  const canRead = useUserPermission('read', user.id);
  if (!canRead) return <>{user.name}</>;
  return (
    <RecordLink
      // Its 44px hit area under a finger comes from the shared touch rules in client/styles.css.
      to={{ pathname: user.id, search: location.search }}
    >
      {user.name}
    </RecordLink>
  );
}

type Dialog =
  | { kind: 'unit'; people: BulkPerson[] }
  | { kind: 'role'; mode: 'add' | 'remove'; people: BulkPerson[] }
  | { kind: 'delete'; people: BulkPerson[] };

/**
 * System settings → Người dùng (redo 2026-11-21, storage/ui-workflow/redo-users-permissions/design.md): the module
 * header, the person rows (UX review F4), bulk actions on selected rows (F2), deletion by the "never used" policy (F1)
 * and the profile as a child page (F5). Disabled accounts are the archive and stay out of the default view.
 *
 * No figures over the list (docs/design/table.md, "Số liệu trên trang danh sách", 2026-11-22): the four filter tiles
 * became fields of the "Filter" menu (`USER_FILTER_FIELDS`), the state of each account is its badge on the row.
 */
export default function UsersPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { params, setParams, active } = useListLocation();
  const location = useLocation();
  const listPath = useResolvedPath('.').pathname;
  const searchRef = useRef<HTMLDivElement>(null);
  const selfId = useSelfId();
  const roles = useRoleCatalog();
  const unitTone = useUnitTone();
  const roleTone = useRoleTone();
  const options = useSettingsData<{ data: UsersOptions }>('users/options');
  // The hint over the list counts the people in no unit.
  const summary = useSettingsData<{ data: UsersSummary }>(
    'erp/users/summary',
    true,
  );
  const roleScopes = useMemo(
    () => options.data?.data.roleScopes ?? [],
    [options.data],
  );
  const returnTo = safeReturnTo(params.get('returnTo'));
  const roleScope = params.get('roleScope') ?? '';
  const role = params.get('role') ?? '';
  const ownFields = useMemo<DataTableFilterField[]>(
    () => [
      {
        name: 'status',
        label: t('userAdmin.filters.status'),
        kind: 'string',
        options: [
          { value: 'enabled', label: t('userAdmin.filters.enabled') },
          { value: 'disabled', label: t('userAdmin.filters.disabled') },
        ],
        operators: ['in'],
      },
      {
        name: 'unit',
        label: t('userAdmin.filters.unit'),
        kind: 'string',
        options: [{ value: 'none', label: t('userAdmin.filters.noUnit') }],
        operators: ['in'],
        maxChoices: 1,
      },
      {
        name: 'signIn',
        label: t('userAdmin.filters.signIn'),
        kind: 'string',
        options: [
          { value: 'never', label: t('userAdmin.filters.neverSignedIn') },
        ],
        operators: ['in'],
        maxChoices: 1,
      },
    ],
    [t],
  );
  const filter = useTableFilterUrlState({
    fields: ownFields,
    legacyPresets: { conditions: LEGACY_PRESETS },
  });
  const query = params.get('q') ?? '';
  const { paginationState, sortingState } = readTableUrlState(params, {
    defaultPageSize: USER_PAGE_SIZE,
    pageSizeOptions: USER_PAGE_SIZES,
    sortColumns: USER_SORT_COLUMNS,
  });
  const page = paginationState.pageIndex + 1;
  const pageSize = paginationState.pageSize;
  const setFilter = useCallback(
    (changes: Record<string, string | undefined>) =>
      setParams(
        (old) => {
          const next = new URLSearchParams(old);
          for (const [key, value] of Object.entries(changes))
            if (value) next.set(key, value);
            else next.delete(key);
          next.delete('page');
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const remote = userListParams({
    conditions: filter.conditions,
    query,
    page,
    pageSize,
    roleScope,
    role,
    sorting: sortingState,
  });
  // `erp/users` is application-owned: the Users plugin's list plus organisation and sign-in columns, every column
  // sortable, accent-insensitive search (.agents/rules/users-permissions.md).
  const requestPath = `erp/users?${remote}`;
  const request = useSettingsData<{
    data: readonly ErpUser[];
    meta: { total: number };
  }>(requestPath, { keepPreviousData: true, active });
  const hasCurrentResponse = request.path === requestPath;
  // A search of the accounts in use that finds nobody still says who matches among those turned off.
  const nobody =
    hasCurrentResponse && !request.loading && request.data?.meta.total === 0;
  const askTurnedOff =
    nobody && Boolean(query) && !choicesOf(filter.conditions, 'status').length;
  const turnedOffParams = new URLSearchParams(remote);
  turnedOffParams.set('status', 'disabled');
  turnedOffParams.set('page', '1');
  const turnedOff = useSettingsData<{ meta: { total: number } }>(
    `erp/users?${turnedOffParams}`,
    { active: active && askTurnedOff },
  );
  const turnedOffMatches = askTurnedOff
    ? (turnedOff.data?.meta.total ?? 0)
    : 0;
  const tableState = useTableUrlState({
    active,
    revision: request.revision,
    defaultPageSize: USER_PAGE_SIZE,
    pageSizeOptions: USER_PAGE_SIZES,
    sortColumns: USER_SORT_COLUMNS,
    rowCount:
      hasCurrentResponse && !request.loading && !request.error
        ? request.data?.meta.total
        : undefined,
  });
  const clearFilters = () =>
    setFilter({
      q: undefined,
      filter: undefined,
      roleScope: undefined,
      role: undefined,
    });
  const refreshUsers = request.reload;
  const reload = useCallback(() => refreshUsers(), [refreshUsers]);
  const canCreate = useUserPermission('create');
  // "Mời" (2026-11-21): the Users plugin's `invite` action, which its invitation routes check again.
  const canInvite = useUserPermission('invite');
  const invitations = useSettingsData<{ data: readonly InvitationRow[] }>(
    'erp/users/invitations',
    { active: canInvite },
  );
  // The tab's number is the one of the chip "Còn mở" inside it: links still to be used, waiting and expired (kc4, so
  // the tab and the chip never disagree).
  const openInvitations = (invitations.data?.data ?? []).filter(
    (row) => row.status === 'pending' || row.status === 'expired',
  );
  const waitingInvitations = openInvitations.length;
  const pendingEmails = useMemo(
    () =>
      new Set(
        (invitations.data?.data ?? [])
          .filter((row) => row.status === 'pending')
          .map((row) => row.email.toLowerCase()),
      ),
    [invitations.data],
  );
  const canDisable = useUserPermission('disable');
  const canEnable = useUserPermission('enable');
  const canRevoke = useUserPermission('revoke-sessions');
  const canDelete = useUserPermission('delete');
  const canOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'update',
  }).can;
  const canRoleAssign = useRolePermission('assign');
  const rows = request.data?.data ?? [];
  const filtered =
    Boolean(query || roleScope || role) || filter.conditions.length > 0;
  const listState = resolveListState(
    {
      data: hasCurrentResponse ? request.data : undefined,
      error: tableState.error ?? request.error,
      isPending: request.loading && !hasCurrentResponse,
    },
    hasCurrentResponse ? (request.data?.meta.total ?? rows.length) : 0,
    filtered,
  );

  // Dialogs opened from a row or from the selection bar. A bulk action's promise settles when its dialog closes, so
  // the rows stay selected while the dialog is open and clear once the work is done.
  const [dialog, setDialog] = useState<Dialog>();
  const settleRef = useRef<(() => void) | undefined>(undefined);
  const open = (next: Dialog) =>
    new Promise<void>((resolve) => {
      settleRef.current?.();
      settleRef.current = resolve;
      setDialog(next);
    });
  const closeDialog = (changed: boolean) => {
    setDialog(undefined);
    settleRef.current?.();
    settleRef.current = undefined;
    if (changed) reload();
  };
  const [resetFor, setResetFor] = useState<ErpUser>();
  const [results, setResults] = useState<{
    title: string;
    rows: ResultRow[];
  }>();
  const people = (list: readonly Row<ErpUser>[]): BulkPerson[] =>
    list.map((row) => ({
      id: row.original.id,
      name: row.original.name,
      disabledAt: row.original.disabledAt,
    }));
  const bulk = async (
    action: 'disable' | 'enable' | 'revokeSessions',
    list: readonly Row<ErpUser>[],
  ) => {
    try {
      const outcome = await runBulk(
        (path, json) => api.request({ path, method: 'POST', json }),
        action,
        people(list),
      );
      const failed = outcome.filter((row) => !row.ok).length;
      if (failed)
        setResults({
          title: t(`userAdmin.bulk.${action}Result`),
          rows: outcome,
        });
      else
        toaster.show({
          type: 'success',
          title: t(`userAdmin.bulk.${action}Done`, { count: outcome.length }),
        });
    } catch (error) {
      toaster.show({
        type: 'error',
        title: t(refusalKey(error) ?? 'settings.failed'),
      });
    } finally {
      reload();
    }
  };
  const short = useFeatureOff('fullEntry');
  // Several leaving at once with `fullEntry` off: the one-person dialog, a block each.
  const [leavingMany, setLeavingMany] = useState<readonly BulkPerson[]>();
  const canReadOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'read',
  }).can;
  const askHandover = short && canReadOrg;
  const selfIn = (list: readonly Row<ErpUser>[]) =>
    list.some((row) => row.original.id === selfId);
  const bulkActions = (
    list: readonly Row<ErpUser>[],
  ): readonly DataTableBulkAction<ErpUser>[] => {
    const count = list.length;
    const anyDisabled = list.some((row) => row.original.disabledAt);
    const anyEnabled = list.some((row) => !row.original.disabledAt);
    return [
      ...(canOrg
        ? [
            {
              key: 'unit',
              label: short
                ? t('shortForms.handover.bulkUnit')
                : t('userAdmin.bulk.unit'),
              icon: Building2,
              onSelect: (selected: readonly Row<ErpUser>[]) =>
                open({ kind: 'unit', people: people(selected) }),
            },
          ]
        : []),
      ...(canRoleAssign
        ? [
            {
              key: 'roleAdd',
              label: t('userAdmin.bulk.roleAdd'),
              icon: ShieldPlus,
              onSelect: (selected: readonly Row<ErpUser>[]) =>
                open({ kind: 'role', mode: 'add', people: people(selected) }),
            },
            {
              key: 'roleRemove',
              label: t('userAdmin.bulk.roleRemove'),
              icon: ShieldMinus,
              // The short edition's bar keeps Đổi phòng, Gán vai trò, Cho nghỉ (mockup `mo-chon-nhieu`).
              menu: short,
              onSelect: (selected: readonly Row<ErpUser>[]) =>
                open({
                  kind: 'role',
                  mode: 'remove',
                  people: people(selected),
                }),
            },
          ]
        : []),
      ...(canEnable && anyDisabled
        ? [
            {
              key: 'enable',
              label: t('userAdmin.bulk.enable'),
              icon: UserCheck,
              onSelect: (selected: readonly Row<ErpUser>[]) =>
                bulk(
                  'enable',
                  selected.filter((row) => row.original.disabledAt),
                ),
            },
          ]
        : []),
      ...(canDelete
        ? [
            {
              key: 'delete',
              label: t('userAdmin.bulk.delete'),
              icon: Trash2,
              // The short edition's bar keeps Đổi phòng, Gán vai trò, Cho nghỉ (mockup `mo-chon-nhieu`).
              menu: short,
              onSelect: (selected: readonly Row<ErpUser>[]) =>
                open({ kind: 'delete', people: people(selected) }),
            },
          ]
        : []),
      ...(canRevoke
        ? [
            {
              key: 'revokeSessions',
              label: t('settings.revokeSessions'),
              icon: LogOut,
              // The short edition's bar keeps Đổi phòng, Gán vai trò, Cho nghỉ (mockup `mo-chon-nhieu`).
              menu: short,
              onSelect: (selected: readonly Row<ErpUser>[]) =>
                bulk('revokeSessions', selected),
              destructive: {
                title: t('userAdmin.bulk.revokeTitle', { count }),
                description: t(
                  selfIn(list)
                    ? 'userAdmin.bulk.revokeSelfHint'
                    : 'userAdmin.bulk.revokeHint',
                ),
                confirmLabel: t('settings.revokeSessions'),
              },
            },
          ]
        : []),
      ...(canDisable && anyEnabled
        ? [
            {
              key: 'disable',
              label: short
                ? t('shortForms.handover.bulkLeave')
                : t('userAdmin.bulk.disable'),
              icon: UserX,
              onSelect: (selected: readonly Row<ErpUser>[]) => {
                const staying = selected.filter(
                  (row) => !row.original.disabledAt,
                );
                if (!askHandover) return void bulk('disable', staying);
                // Nobody locks their own account: they are left out of the dialog.
                const others = people(staying).filter(
                  (person) => person.id !== selfId,
                );
                if (others.length) setLeavingMany(others);
              },
              destructive: askHandover
                ? undefined
                : {
                    title: t('userAdmin.bulk.disableTitle', { count }),
                    // The lock moves the approvals waiting for each of them (the same rule as the one-account dialog).
                    description: `${t(
                      selfIn(list)
                        ? 'userAdmin.bulk.disableSelfHint'
                        : 'userAdmin.bulk.disableHint',
                    )} ${t('usersRedo.lock.bulkNote')}`,
                    confirmLabel: t('userAdmin.bulk.disable'),
                  },
            },
          ]
        : []),
    ];
  };

  const roleText = useCallback(
    (option: { label: string; labelI18nKey?: string; labelI18nNs?: string }) =>
      option.labelI18nKey
        ? t(option.labelI18nKey, {
            ns: option.labelI18nNs,
            defaultValue: option.label,
          })
        : option.label,
    [t],
  );
  const roleChoices = roleScopes.flatMap((scope) =>
    scope.options.map((option) => ({
      value: JSON.stringify([scope.key, option.value]),
      label: roleText(option),
    })),
  );
  const selectedRole =
    roleScope && role ? JSON.stringify([roleScope, role]) : 'all';
  if (
    selectedRole !== 'all' &&
    !roleChoices.some((option) => option.value === selectedRole)
  )
    roleChoices.push({ value: selectedRole, label: role });
  // The role is a field of the Filter menu too (docs/design/table.md, "Lọc nâng cao", 2026-11-22). It stays on the URL
  // as `roleScope` and `role`, which other pages link with; one role at a time, as `GET /api/erp/users` takes one.
  const tableFields: DataTableFilterField[] = [
    ...ownFields,
    {
      name: 'role',
      label: t('userAdmin.filters.role'),
      kind: 'string',
      options: roleChoices,
      operators: ['in'],
      maxChoices: 1,
    },
  ];
  const tableConditions: FilterCondition[] = [
    ...filter.conditions,
    ...(selectedRole === 'all'
      ? []
      : [{ field: 'role', op: 'in' as const, value: [selectedRole] }]),
  ];
  // One history entry for the role and the other conditions together, as "Clear all" changes both.
  const setTableConditions = (next: readonly FilterCondition[]) => {
    const [scope, key] = choicesOf(next, 'role')[0]
      ? (JSON.parse(choicesOf(next, 'role')[0]) as [string, string])
      : [];
    const own = serializeConditions(
      next.filter((item) =>
        (USER_FILTER_FIELDS as readonly string[]).includes(item.field),
      ),
    );
    writeListQuery(setParams, (result) => {
      result.delete('page');
      if (own) result.set('filter', own);
      else result.delete('filter');
      if (scope && key) {
        result.set('roleScope', scope);
        result.set('role', key);
      } else {
        result.delete('roleScope');
        result.delete('role');
      }
    });
  };

  const cells = useUserCells(reload);
  const phone = useMediaQuery('(max-width: 767px)');
  /** One field of the conditions replaced by one value, or dropped. */
  const pickCondition = (field: string, value: string) =>
    setTableConditions([
      ...tableConditions.filter((item) => item.field !== field),
      ...(value ? [{ field, op: 'in' as const, value: [value] }] : []),
    ]);
  // No state chosen is the accounts in use; "Tất cả" asks for both, so a person turned off is found too.
  const statuses = choicesOf(filter.conditions, 'status');
  const stateChoice =
    statuses.length > 1
      ? 'all'
      : statuses[0] === 'disabled'
        ? 'disabled'
        : (choicesOf(filter.conditions, 'signIn')[0] ?? '');
  const quickFilters: readonly QuickFilter[] = [
    {
      key: 'unit',
      label: t('shortForms.userCells.unit'),
      value: choicesOf(filter.conditions, 'unit')[0] ?? '',
      options: [
        ...cells.units.map((unit) => ({ value: unit.id, label: unit.title })),
        { value: 'none', label: t('shortForms.userCells.noRoomShort') },
      ],
      onPick: (value) => pickCondition('unit', value),
    },
    {
      key: 'role',
      label: t('shortForms.userCells.roles'),
      value: choicesOf(tableConditions, 'role')[0] ?? '',
      options: roleChoices.map((choice) => ({
        value: String(choice.value),
        label: String(choice.label),
      })),
      onPick: (value) => pickCondition('role', value),
    },
    {
      key: 'state',
      fixed: true,
      label: t('shortForms.userCells.state'),
      value: stateChoice,
      allLabel: t('userAdmin.filters.inUse'),
      options: [
        { value: 'all', label: t('userAdmin.filters.everyone') },
        { value: 'disabled', label: t('userAdmin.filters.disabled') },
        { value: 'never', label: t('userAdmin.filters.neverSignedIn') },
      ],
      onPick: (value) =>
        setTableConditions([
          ...tableConditions.filter(
            (item) => item.field !== 'status' && item.field !== 'signIn',
          ),
          ...(value
            ? [
                {
                  field: value === 'never' ? 'signIn' : 'status',
                  op: 'in' as const,
                  value: value === 'all' ? ['enabled', 'disabled'] : [value],
                },
              ]
            : []),
        ]),
    },
  ];
  const baseColumns = useMemo<ColumnDef<ErpUser>[]>(
    () => [
      {
        id: 'name',
        accessorFn: (user) => user.name,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('userAdmin.columns.person')}
          />
        ),
        // The person cell holds the avatar, the name and the "(bạn)" or state label; the email has its own column
        // beside it (cai-dat-5-man-v2, 03-nguoi-dung), so a row is one line (rule 22: a table that has no room scrolls
        // sideways, it does not squeeze or cut the name). A phone card still shows the email under the name.
        meta: {
          label: t('userAdmin.columns.person'),
          // The name column: it is the one that takes the room left over on a wide screen (DataTable, "Bề rộng dư").
          // The short edition keeps the address on one line.
          wrap: !short,
          minWidth: short ? 270 : 240,
          fitWidth: short ? 290 : 260,
        },
        enableHiding: false,
        cell: ({ row }) => (
          <UserCell
            id={row.original.id}
            name={row.original.name}
            username={null}
            // Short edition (mock `mo-nguoi-dung`): the email sits under the name and has no column of its own.
            email={short ? row.original.email : null}
            face={short}
            nameSlot={<ProfileName user={row.original} />}
            stacked
          >
            {row.original.id === selfId ? (
              <span className='text-xs font-normal text-muted-foreground'>
                {t('userAdmin.you')}
              </span>
            ) : null}
            {/* Only a person with something to act on carries a chip: a normal account carries none. */}
            {row.original.disabledAt ? (
              <UserStateBadge user={row.original} size='sm' />
            ) : null}
          </UserCell>
        ),
      },
      {
        id: 'username',
        accessorFn: (user) => user.username ?? '',
        header: t('settings.username'),
        meta: { label: t('settings.username'), defaultHidden: true },
        cell: ({ row }) => row.original.username ?? '',
      },
      {
        id: 'email',
        accessorFn: (user) => user.email,
        header: t('settings.email'),
        // Its own column, shown by default (cai-dat-5-man-v2, 03-nguoi-dung): 35 characters is the longest address seen.
        meta: { label: t('settings.email'), minWidth: 220, fitWidth: 260 },
        cell: ({ row }) => row.original.email,
      },
      {
        id: 'primaryUnit',
        accessorFn: (user) => user.primaryUnit?.title ?? '',
        header: t('userAdmin.columns.unit'),
        // The unit chip over the position line, and the chips of the roles and the status, are not cut: the table scrolls sideways
        // rather than squeeze them (rule 22).
        meta: {
          label: t('userAdmin.columns.unit'),
          minWidth: 280,
          fitWidth: 300,
        },
        cell: ({ row }) => {
          const user = row.original;
          if (!user.primaryUnit)
            return (
              <StatusBadge tone='warning' size='sm'>
                {t('userAdmin.noUnit')}
              </StatusBadge>
            );
          const more = (user.unitCount ?? 1) - 1;
          return (
            <span className='flex min-w-0 flex-col items-start gap-0.5'>
              <span className='flex min-w-0 items-center gap-1'>
                <UnitChip
                  id={user.primaryUnit.id}
                  title={user.primaryUnit.title}
                  tone={unitTone}
                />
                {more > 0 ? (
                  <span
                    className='text-xs text-muted-foreground'
                    title={t('userAdmin.moreUnits', { count: more })}
                  >
                    +{more}
                  </span>
                ) : null}
              </span>
              {user.jobTitle ||
              user.position === 'head' ||
              user.position === 'deputy' ? (
                <span className='flex min-w-0 items-center gap-1 text-xs text-muted-foreground'>
                  {user.jobTitle ? (
                    <span className='truncate'>{user.jobTitle}</span>
                  ) : null}
                  <PositionChip position={user.position} />
                </span>
              ) : null}
            </span>
          );
        },
      },
      {
        id: 'roles',
        accessorFn: (user) => withoutDefaultRole(rolesIn(user)).length,
        header: t('userAdmin.columns.roles'),
        meta: {
          label: t('userAdmin.columns.roles'),
          // `wrap` makes this a squeezing column with a floor of 230px (room for the longest role chip seen, 168px, plus
          // "+N"); without it the column was measured at 112px and cut the chip (UI audit 2026-12-13, rule 22).
          wrap: true,
          minWidth: 230,
          fitWidth: 290,
        },
        cell: ({ row }) => (
          // One chip and "+N" keep the seven columns inside a 1440px screen; the popover lists the rest. A role name
          // longer than the column wraps inside its chip: a table cell is never cut with "…" (rule 22).
          <RoleChips
            keys={rolesIn(row.original)}
            title={roles.title}
            tone={roleTone}
            max={1}
            wrap
          />
        ),
      },
      {
        id: 'status',
        accessorFn: (user) => (user.disabledAt ? 1 : 0),
        header: t('settings.status'),
        // Hidden by default: a disabled account shows its chip beside the name, and the others have nothing to say here.
        // The column (and the status filter) stay for whoever wants them.
        meta: {
          label: t('settings.status'),
          minWidth: 176,
          fitWidth: 180,
          defaultHidden: true,
        },
        cell: ({ row }) => <UserStateBadge user={row.original} />,
      },
      {
        id: 'lastSignInAt',
        accessorFn: (user) => user.lastSignInAt ?? '',
        header: t(
          short
            ? 'shortForms.userCells.lastSignIn'
            : 'userAdmin.columns.lastSignIn',
        ),
        meta: {
          label: t(
            short
              ? 'shortForms.userCells.lastSignIn'
              : 'userAdmin.columns.lastSignIn',
          ),
        },
        cell: ({ row }) => <LastActive iso={row.original.lastSignInAt} />,
      },
      {
        id: 'createdAt',
        accessorFn: (user) => user.createdAt,
        header: t('userAdmin.columns.created'),
        // In the profile's facts; shown here on demand from the column settings.
        meta: { label: t('userAdmin.columns.created'), defaultHidden: true },
        cell: ({ row }) => (
          <span className='whitespace-nowrap tabular-nums'>
            {formatDate(row.original.createdAt, i18n.language)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: () => <span className='sr-only'>{t('settings.actions')}</span>,
        enableSorting: false,
        cell: ({ row }) => (
          <UserActions
            user={row.original}
            self={row.original.id === selfId}
            onDone={() => {
              restoreFocusRef.current = true;
              reload();
            }}
            onResetPassword={setResetFor}
            onDelete={(user) =>
              void open({
                kind: 'delete',
                people: [
                  { id: user.id, name: user.name, disabledAt: user.disabledAt },
                ],
              })
            }
          />
        ),
      },
    ],
    // `open` is stable in behaviour (it only sets state and keeps the resolver in a ref).
    [t, i18n.language, reload, roles.title, unitTone, roleTone, selfId, short],
  );
  // Changed cell by cell with `fullEntry` off; the cells are drawn from the current edits, so never memoised.
  const columns = short ? baseColumns.flatMap(cells.columns) : baseColumns;

  // One "Thêm người" (cai-dat-5-man-v2, 03-them-nguoi): one dialog holding both ways of adding someone, switched by two
  // cards inside it. With only one of the two allowed the dialog still opens, straight on that way.
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  // With `fullEntry` off people are typed as rows above the list; the dialog stays behind "Mở form đầy đủ".
  const [typing, setTyping] = useState(false);
  const ways: readonly AddPersonWay[] = [
    ...(canInvite ? (['invite'] as const) : []),
    ...(canCreate ? (['create'] as const) : []),
  ];
  const create = ways.length
    ? {
        label: t('userAdmin.addPerson.title'),
        icon: short ? Plus : UserPlus,
        onClick: () => (short ? setTyping(true) : setAdding(true)),
      }
    : undefined;
  const filterNames = [
    query ? t('userAdmin.filters.search', { q: query }) : null,
    ...filter.conditions.flatMap((condition) => {
      const field = ownFields.find((entry) => entry.name === condition.field);
      return choicesOf([condition], condition.field).map(
        (value) =>
          field?.options?.find((option) => option.value === value)?.label ??
          value,
      );
    }),
    role
      ? (roleChoices.find((item) => item.value === selectedRole)?.label ?? role)
      : null,
  ].filter(Boolean);

  // A row action that removes its row from the filtered list (disable under "Active") would drop focus on the page
  // body; once the refreshed rows arrive, focus goes to the search box instead.
  const restoreFocusRef = useRef(false);
  const answer = request.data;
  useEffect(() => {
    if (!restoreFocusRef.current) return;
    const frame = requestAnimationFrame(() => {
      restoreFocusRef.current = false;
      if (
        document.activeElement === document.body ||
        !document.activeElement?.isConnected
      )
        searchRef.current?.querySelector('input')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [answer]);

  // Back from the invitation page: its sends and revocations change the count on the "Lời mời" button.
  const reloadInvitations = invitations.reload;
  const invitationsPathRef = useRef(location.pathname);
  useEffect(() => {
    const from = invitationsPathRef.current;
    invitationsPathRef.current = location.pathname;
    if (
      canInvite &&
      from !== location.pathname &&
      from.endsWith('/invitations')
    )
      reloadInvitations();
  }, [canInvite, location.pathname, reloadInvitations]);

  // Back on the list after closing a profile or a form: focus returns to the search box.
  const previousPathRef = useRef(location.pathname);
  useEffect(() => {
    const returned =
      previousPathRef.current !== location.pathname &&
      location.pathname === listPath;
    previousPathRef.current = location.pathname;
    if (!returned) return;
    const frame = requestAnimationFrame(() => {
      if (
        document.activeElement === document.body ||
        !document.activeElement?.isConnected
      )
        searchRef.current?.querySelector('input')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [listPath, location.pathname]);

  return (
    <>
      <PageContainer>
        {returnTo && (
          <BackButton to={returnTo}>{t('settings.backToSource')}</BackButton>
        )}
        <PageHeader
          title={
            short && summary.data ? (
              <>
                {t('settings.users')}
                <span className='ml-2 text-15 font-normal text-muted-foreground'>
                  {t('shortForms.invites.people', {
                    count: summary.data.data.enabled,
                  })}
                </span>
              </>
            ) : (
              t('settings.users')
            )
          }
          primaryAction={create}
          inlineActions={short}
          actions={
            short && canInvite ? (
              // On a phone the "+" stands at the corner: the invitations keep clear of it.
              <span className='max-sm:mr-12'>
                <InvitationsPopover
                  rows={openInvitations}
                  allPath={{
                    pathname: `${listPath}/invitations`,
                    search: location.search,
                  }}
                  onChanged={invitations.reload}
                />
              </span>
            ) : undefined
          }
        />
        {/* With `fullEntry` off invitations open under their button: no tabs. */}
        {short ? null : (
          <UsersTabs
            active='users'
            canInvite={canInvite}
            usersPath={{ pathname: listPath, search: location.search }}
            invitationsPath={{
              pathname: `${listPath}/invitations`,
              search: location.search,
            }}
            usersCount={summary.data?.data.total}
            invitationsCount={waitingInvitations}
          />
        )}
        <SettingsError error={options.error} retry={options.reload} />
        <NoUnitHint
          compact={short}
          summary={summary.data?.data}
          onChanged={() => {
            summary.reload();
            reload();
          }}
        />
        {Boolean(role) !== Boolean(roleScope) ? (
          // A link with only half of the role filter: say so rather than quietly dropping it.
          <p role='alert' className='text-sm text-destructive'>
            {t('settings.roleFilterIncomplete')}
          </p>
        ) : null}
        <NewPeople
          active={typing}
          canInvite={canInvite}
          canCreate={canCreate}
          onClose={() => setTyping(false)}
          onAdded={() => {
            reload();
            if (canInvite) invitations.reload();
          }}
          onFullForm={() => {
            setTyping(false);
            setAdding(true);
          }}
        >
          {(drafts) => (
            <DataTable<ErpUser>
              // A new id for the redesigned columns (2026-11-21): widths saved for the old name/email columns would squeeze
              // the person column, which now carries two lines.
              tableId={
                short ? 'settings.users.people.v4' : 'settings.users.people.v2'
              }
              // Seven columns do not fit a tablet beside the sidebar: cards up to `xl`.
              // The row chosen is washed with the primary colour, not grey (mock `mo-chon-nhieu`).
              className={
                short
                  ? cn(
                      '[&_tr[data-state=selected]]:bg-card! [&_tr[data-state=selected]>td]:bg-[color-mix(in_oklab,var(--primary)_7%,var(--card))]!',
                      // Cards: the search and the three filters take their own width, so "Chọn nhiều" ends the line or
                      // wraps under it instead of floating beside two lines.
                      !phone &&
                        'max-xl:[&_[data-slot=data-table-toolbar-main]>div:first-child]:max-w-none max-xl:[&_[data-slot=data-table-toolbar-main]>div:first-child]:basis-auto',
                    )
                  : undefined
              }
              cardsBelow='xl'
              // A card carries a checkbox only after "Chọn nhiều" (as the list of people in no unit does); the table keeps its column.
              selectOnDemand
              // The short edition's bar stands at the bottom (mockup `mo-chon-nhieu`).
              bulkDocked={short}
              // While new people are typed the last sign-in steps aside, so the drafts fit without scrolling sideways.
              columns={
                drafts?.length
                  ? columns.filter((column) => column.id !== 'lastSignInAt')
                  : columns
              }
              topLines={drafts}
              data={rows}
              getRowId={(row) => row.id}
              manualPagination
              rowCount={request.data?.meta.total ?? 0}
              {...tableState}
              manualSorting
              sortableColumns={USER_SORT_COLUMNS}
              loading={active && request.loading}
              loadingIdentity={requestPath}
              listState={listState}
              onRetry={request.reload}
              // The short edition's quick filters each have "Tất cả"; a second "Bỏ lọc" would sit over them.
              onClearFilters={short && !phone ? undefined : clearFilters}
              // Selection only for a viewer who may run at least one bulk action; a reader gets no checkboxes.
              bulkActions={
                canOrg ||
                canRoleAssign ||
                canDisable ||
                canEnable ||
                canRevoke ||
                canDelete
                  ? bulkActions
                  : undefined
              }
              search={
                <div className='flex w-full flex-wrap items-center gap-2 xl:w-auto xl:flex-nowrap'>
                  <div
                    ref={searchRef}
                    className={short ? 'w-full sm:w-64' : 'w-full sm:w-96'}
                  >
                    <DataTableSearch
                      value={query}
                      onSearch={(value) =>
                        setFilter({ q: value.trim() || undefined })
                      }
                      label={t('settings.userSearch')}
                      placeholder={t('userAdmin.search')}
                    />
                  </div>
                  {short && !phone ? (
                    <QuickFilters filters={quickFilters} />
                  ) : null}
                </div>
              }
              conditions={
                short && !phone
                  ? undefined
                  : {
                      fields: tableFields,
                      value: tableConditions,
                      onChange: setTableConditions,
                    }
              }
              filtered={filtered}
              emptyState={
                <EmptyState
                  icon={Users}
                  tone='blue'
                  title={t('userAdmin.empty.title')}
                  description={t('userAdmin.empty.description')}
                />
              }
              noResultsState={
                <EmptyState
                  variant='filtered'
                  icon={Users}
                  tone='blue'
                  description={t('userAdmin.empty.filtered', {
                    filters: filterNames.join(', '),
                  })}
                  onClearFilters={clearFilters}
                  actions={
                    turnedOffMatches ? (
                      <>
                        <Button
                          variant='link'
                          onClick={() =>
                            setTableConditions([
                              ...tableConditions.filter(
                                (item) => item.field !== 'signIn',
                              ),
                              {
                                field: 'status',
                                op: 'in',
                                value: ['enabled', 'disabled'],
                              },
                            ])
                          }
                        >
                          {t('userAdmin.filters.turnedOffMatches', {
                            count: turnedOffMatches,
                          })}
                        </Button>
                        <Button variant='outline' onClick={clearFilters}>
                          {t('identity.clearFilters')}
                        </Button>
                      </>
                    ) : undefined
                  }
                />
              }
              // A phone shows each person as a card, the row menu at its corner (mobile.md M3.1).
              renderCard={(row, parts) =>
                short ? (
                  // One line per person (mock mo-dt-nguoi-vai-tro): name, unit and roles, last sign-in.
                  <div className='flex items-center gap-3 rounded-lg border bg-card p-3 text-sm'>
                    {parts.select}
                    <div className='min-w-0 flex-1'>
                      <UserCell
                        id={row.original.id}
                        name={row.original.name}
                        nameSlot={<ProfileName user={row.original} />}
                        face
                        stacked
                        email={[
                          row.original.primaryUnit?.title ??
                            t('shortForms.userCells.noRoomShort'),
                          ...withoutDefaultRole(rolesIn(row.original)).map(
                            roles.title,
                          ),
                        ].join(', ')}
                      />
                      {row.original.disabledAt ? (
                        <UserStateBadge user={row.original} size='sm' />
                      ) : null}
                    </div>
                    <span className='shrink-0 text-12 text-muted-foreground'>
                      <LastActive iso={row.original.lastSignInAt} />
                    </span>
                    {parts.actions}
                  </div>
                ) : (
                  <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
                    <div className='flex items-start gap-2'>
                      <div className='min-w-0 flex-1'>
                        <UserCell
                          id={row.original.id}
                          name={row.original.name}
                          nameSlot={<ProfileName user={row.original} />}
                        />
                        {/* The email is its own line under the avatar-and-name row, never beside the name. */}
                        <p className='text-13 text-muted-foreground mt-0.5 min-w-0 break-words'>
                          {row.original.email}
                        </p>
                      </div>
                      {parts.actions}
                    </div>
                    <div className='flex flex-wrap items-center gap-1.5'>
                      {row.original.disabledAt ? (
                        <UserStateBadge user={row.original} size='sm' />
                      ) : null}
                      {row.original.primaryUnit ? (
                        <UnitChip
                          id={row.original.primaryUnit.id}
                          title={row.original.primaryUnit.title}
                          tone={unitTone}
                        />
                      ) : null}
                      <RoleChips
                        keys={rolesIn(row.original)}
                        title={roles.title}
                        tone={roleTone}
                        max={1}
                      />
                    </div>
                    <span className='text-xs text-muted-foreground'>
                      {t('userAdmin.columns.lastSignIn')}{' '}
                      <LastActive iso={row.original.lastSignInAt} />
                    </span>
                  </div>
                )
              }
            />
          )}
        </NewPeople>
        {short ? cells.bar : null}
      </PageContainer>
      <BulkUnitDialog
        people={dialog?.kind === 'unit' ? dialog.people : undefined}
        onClose={closeDialog}
      />
      {/* Mounted only while open: it reads the roles' holders, which a viewer who may not read Vai trò is refused
          (a 403 on every visit to the list otherwise). */}
      {dialog?.kind === 'role' ? (
        <BulkRoleDialog
          people={dialog.people}
          mode={dialog.mode}
          onClose={closeDialog}
        />
      ) : null}
      {leavingMany ? (
        <HandoverDialog
          people={leavingMany}
          onClose={() => {
            setLeavingMany(undefined);
            reload();
          }}
          onDone={() => {
            setLeavingMany(undefined);
            reload();
          }}
        />
      ) : null}
      <DeleteUsersDialog
        people={dialog?.kind === 'delete' ? dialog.people : undefined}
        onClose={closeDialog}
      />
      <BulkResultDialog
        title={results?.title ?? ''}
        rows={results?.rows}
        onClose={() => setResults(undefined)}
      />
      {resetFor ? (
        <ResetPasswordDialog
          user={resetFor}
          open
          onClose={() => setResetFor(undefined)}
        />
      ) : null}
      {adding ? (
        <AddPersonDialog
          ways={ways}
          pendingEmails={pendingEmails}
          profileHref={(userId) => `${listPath}/${userId}`}
          listHref={`${listPath}/invitations${location.search}`}
          onClose={(changed) => {
            setAdding(false);
            if (changed) invitations.reload();
          }}
          onCreated={(created, unitFailed) => {
            setAdding(false);
            reload();
            toaster.show({
              type: unitFailed ? 'warning' : 'success',
              title: t('settings.created', { name: created.name }),
              ...(unitFailed
                ? { description: t('userAdmin.form.unitFailed') }
                : {}),
            });
            // A new account opens on its profile's Quyền tab, where its roles are given.
            const next = new URLSearchParams(location.search);
            next.set('userTab', 'access');
            void navigate({
              pathname: `${listPath}/${encodeURIComponent(created.id)}`,
              search: `?${next.toString()}`,
            });
          }}
        />
      ) : null}
      <Outlet context={{ reload }} />
    </>
  );
}
