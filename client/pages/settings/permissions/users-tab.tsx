import { useTranslation } from '@nocobase/i18n/client';
import type {
  ColumnDef,
  PaginationState,
  SortingState,
} from '@tanstack/react-table';
import { useEffect, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { DataTable } from '#components/data-table';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Input } from '#components/ui/input';

import { useSettingsData } from '../hooks.js';
import { SettingsError } from '../shared.js';
import type { IdentityTone } from '#components/tone';
import { queryOf, useRoleTone, useTitle } from './data.js';
import { useUnitTone } from '../user-admin/hooks.js';
import { RoleChips, UnitChip, UserCell } from '../user-admin/parts.js';
import type { PageControls } from './index.js';
import type { AssignmentVia, Title } from './model.js';

export interface PermissionUserRow {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly disabled: boolean;
  readonly position: 'head' | 'deputy' | 'staff' | null;
  readonly primaryUnit: { id: string; title: string } | null;
  readonly roles: readonly {
    key: string;
    title: Title;
    via: readonly AssignmentVia[];
  }[];
}

interface UsersPage {
  readonly items: PermissionUserRow[];
  readonly total: number;
}

/**
 * Người dùng (permissions.md, mục 4): the access view of people (primary unit, position, roles); a row opens the
 * person's drawer with their effective permissions. Accounts are managed on the existing Users page (review response 2).
 */
export function UsersTab({ params }: PageControls): ReactElement {
  const { t } = useTranslation();
  const title = useTitle();
  const roleToneOf = useRoleTone();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  // Every column sorts on the server (owner's request, 2026-11-21); the column ids are the API's `sort` values.
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 20,
  });
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query.trim());
      setPagination((old) => ({ ...old, pageIndex: 0 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  const path = `erp/permissions/users${queryOf({
    search,
    sort: sorting[0]?.id,
    order: sorting[0] ? (sorting[0].desc ? 'desc' : 'asc') : undefined,
    page: pagination.pageIndex + 1,
    pageSize: pagination.pageSize,
  })}`;
  const request = useSettingsData<{ data: UsersPage }>(path, true);
  // The person's profile, on its "Vai trò và quyền" tab (one profile per person, F5).
  const profile = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('userTab', 'access');
    return {
      pathname: `users/${encodeURIComponent(id)}`,
      search: `?${next.toString()}`,
    };
  };
  const open = (id: string) => void navigate(profile(id));

  const unitTone = useUnitTone();
  const columns: ColumnDef<PermissionUserRow>[] = [
    {
      id: 'name',
      // Sortable needs a value accessor; the server orders the rows (`manualSorting`).
      accessorFn: (row) => row.name,
      header: t('permissionAdmin.users.name'),
      meta: { label: t('permissionAdmin.users.name') },
      enableHiding: false,
      cell: ({ row }) => (
        <UserCell
          id={row.original.id}
          name={row.original.name}
          email={row.original.email}
          // The name is a real link so the table rows open from the keyboard too; the row click stays for the mouse.
          nameSlot={
            <RecordLink
              to={profile(row.original.id)}
              onClick={(event) => event.stopPropagation()}
            >
              {row.original.name}
            </RecordLink>
          }
        >
          {row.original.disabled ? (
            <StatusBadge tone='danger' size='sm'>
              {t('permissionAdmin.users.disabled')}
            </StatusBadge>
          ) : null}
        </UserCell>
      ),
    },
    {
      id: 'primaryUnit',
      accessorFn: (row) => row.primaryUnit?.title ?? '',
      header: t('permissionAdmin.users.primaryUnit'),
      meta: { label: t('permissionAdmin.users.primaryUnit') },
      cell: ({ row }) =>
        row.original.primaryUnit ? (
          <UnitChip
            id={row.original.primaryUnit.id}
            title={row.original.primaryUnit.title}
            tone={unitTone}
          />
        ) : (
          <span className='text-muted-foreground'>{t('userAdmin.noUnit')}</span>
        ),
    },
    {
      id: 'position',
      accessorFn: (row) => row.position ?? '',
      header: t('permissionAdmin.users.position'),
      meta: { label: t('permissionAdmin.users.position') },
      cell: ({ row }) =>
        row.original.position
          ? t(`permissionAdmin.users.positions.${row.original.position}`)
          : '',
    },
    {
      id: 'roles',
      accessorFn: (row) => row.roles.length,
      header: t('permissionAdmin.users.roles'),
      meta: { label: t('permissionAdmin.users.roles') },
      cell: ({ row }) => (
        <Roles row={row.original} title={title} tone={roleToneOf} />
      ),
    },
  ];

  return (
    <div className='flex flex-col gap-3'>
      <Input
        type='search'
        className='sm:max-w-80'
        value={query}
        placeholder={t('permissionAdmin.users.search')}
        aria-label={t('permissionAdmin.users.search')}
        onChange={(event) => setQuery(event.target.value)}
      />
      {request.error ? (
        <SettingsError error={request.error} retry={request.reload} />
      ) : null}
      <DataTable<PermissionUserRow>
        tableId='settings.permissions.users'
        columns={columns}
        data={request.data?.data.items ?? []}
        getRowId={(row) => row.id}
        loading={request.loading}
        loadingIdentity={path}
        manualPagination
        manualSorting
        sortingState={sorting}
        onSortingChange={(updater) => {
          setSorting(updater);
          setPagination((old) => ({ ...old, pageIndex: 0 }));
        }}
        rowCount={request.data?.data.total ?? 0}
        paginationState={pagination}
        onPaginationChange={setPagination}
        pageSizeOptions={[20, 50, 100]}
        showSelectedCount={false}
        filtered={Boolean(search)}
        onClearFilters={() => setQuery('')}
        emptyMessage={t('permissionAdmin.users.empty')}
        actionsColumnId={null}
        onRowClick={(row) => open(row.original.id)}
        // Four columns plus chips do not fit a tablet beside the sidebar: cards up to `xl`, one tap opens the profile.
        cardsBelow='xl'
        renderCard={(row) => (
          <button
            type='button'
            className='flex min-h-11 w-full flex-col items-start gap-2 rounded-lg border bg-card p-3 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
            onClick={() => open(row.original.id)}
          >
            <UserCell
              id={row.original.id}
              name={row.original.name}
              email={row.original.email}
            >
              {row.original.disabled ? (
                <StatusBadge tone='danger' size='sm'>
                  {t('permissionAdmin.users.disabled')}
                </StatusBadge>
              ) : null}
            </UserCell>
            <span className='flex flex-wrap items-center gap-1.5'>
              {row.original.primaryUnit ? (
                <UnitChip
                  id={row.original.primaryUnit.id}
                  title={row.original.primaryUnit.title}
                  tone={unitTone}
                />
              ) : null}
              {row.original.position ? (
                <span className='text-muted-foreground'>
                  {t(
                    `permissionAdmin.users.positions.${row.original.position}`,
                  )}
                </span>
              ) : null}
            </span>
            <Roles row={row.original} title={title} tone={roleToneOf} />
          </button>
        )}
      />
    </div>
  );
}

function Roles({
  row,
  title,
  tone,
}: {
  readonly row: PermissionUserRow;
  readonly title: (title: Title, fallback: string) => string;
  readonly tone: (key: string) => IdentityTone;
}): ReactElement {
  const { t } = useTranslation();
  if (!row.roles.length)
    return (
      <span className='text-sm text-muted-foreground'>
        {t('permissionAdmin.users.noRoles')}
      </span>
    );
  return (
    // Roles keep their identity tone, as on the Users list; status colours stay for states (acceptance review).
    <RoleChips
      keys={row.roles.map((role) => role.key)}
      title={(key) => {
        const role = row.roles.find((item) => item.key === key);
        return role ? title(role.title, key) : key;
      }}
      tone={tone}
      className='flex-wrap'
    />
  );
}
