import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Row } from '@tanstack/react-table';
import { cn } from 'cn';
import { ChevronRight, UserPlus } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { DataTable } from '#components/data-table';
import { PersonAvatar } from '#components/person-avatar';
import { Button, buttonVariants } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { openState } from '#lib/subsystem';

import { useUserPermission } from '../hooks.js';
import { useRoleCatalog } from '../user-admin/hooks.js';
import type { ErpUser } from '../user-admin/model.js';
import { ResetPasswordDialog } from '../user-admin/password.js';
import { PANEL, PanelHead, ShowLater } from './jobs.js';
import { JOB_BUTTON } from './letterhead-state.js';

const SHOWN = 5;
const HEAD = 'flex h-[22px] items-center';
const CELL = 'flex h-[44px] items-center whitespace-nowrap';

/** "07:52 hôm nay", "16:58 hôm qua", otherwise the date. */
function useWhen() {
  const { t, i18n } = useTranslation();
  return (iso: string): string => {
    const at = new Date(iso);
    const day = new Date();
    const time = new Intl.DateTimeFormat(i18n.language, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(at);
    if (at.toDateString() === day.toDateString())
      return t('settingsFront.users.today', { time });
    day.setDate(day.getDate() - 1);
    if (at.toDateString() === day.toDateString())
      return t('settingsFront.users.yesterday', { time });
    return new Intl.DateTimeFormat(i18n.language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(at);
  };
}

function ResetLink({
  user,
  onReset,
}: {
  readonly user: ErpUser;
  readonly onReset: (user: ErpUser) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!useUserPermission('reset-password', user.id)) return null;
  return (
    <Button
      variant='link'
      className='h-[36px] px-0 font-semibold pointer-coarse:h-[44px]'
      aria-label={t('settingsFront.users.resetNamed', { name: user.name })}
      onClick={() => onReset(user)}
    >
      {t('settingsFront.users.reset')}
    </Button>
  );
}

/** What the page shows when there is nothing left to do: who has not signed in yet, then who did last. */
export function RecentUsers({
  to,
  canCreate,
  wide,
  later,
  onShowLater,
}: {
  /** The Users page. */
  readonly to: string;
  readonly canCreate: boolean;
  /** The place is wide enough for the columns' set widths; narrower, the table shares it out itself. */
  readonly wide: boolean;
  readonly later: number;
  readonly onShowLater: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const when = useWhen();
  const roles = useRoleCatalog();
  const never = useListData<{ data: ErpUser[] }>(
    `erp/users?pageSize=${SHOWN}&signIn=never`,
  );
  const latest = useListData<{ data: ErpUser[] }>(
    `erp/users?order=desc&pageSize=${SHOWN}&sort=lastSignInAt`,
  );
  const [reset, setReset] = useState<ErpUser>();
  const rows = useMemo(() => {
    const first = never.data?.data ?? [];
    const seen = new Set(first.map((user) => user.id));
    return [
      ...first,
      ...(latest.data?.data ?? []).filter((user) => !seen.has(user.id)),
    ].slice(0, SHOWN);
  }, [never.data, latest.data]);
  const scope = roles.scope?.key;
  const roleTitle = roles.title;
  const roleNames = useCallback(
    (user: ErpUser): string => {
      const held = scope ? user.roleScopes?.[scope] : undefined;
      const keys = held === undefined ? [] : [held].flat();
      return keys.map((key) => roleTitle(String(key))).join(', ');
    },
    [scope, roleTitle],
  );
  const lastSignIn = useCallback(
    (user: ErpUser): ReactElement =>
      user.lastSignInAt ? (
        <span>{when(user.lastSignInAt)}</span>
      ) : (
        <span className='font-semibold text-(--status-warning)'>
          {t('settingsFront.users.never')}
        </span>
      ),
    [when, t],
  );
  // A new list each draw would have the table measure its columns again. On a wide place the widths are the
  // mock's: each column but the unit is as wide as its box (`tight`), and the unit takes what is left.
  const columns = useMemo<ColumnDef<ErpUser>[]>(
    () => [
      {
        id: 'name',
        accessorKey: 'name',
        header: () => (
          <span className={cn(HEAD, wide && 'w-[240px]')}>
            {t('settingsFront.users.name')}
          </span>
        ),
        enableSorting: false,
        meta: { tight: wide, minWidth: wide ? 260 : 200, fitWidth: 260 },
        cell: ({ row }) => (
          <span className={cn(CELL, 'gap-[9px]', wide && 'w-[240px]')}>
            <PersonAvatar
              id={row.original.id}
              name={row.original.name}
              className='size-[28px]'
              decorative
            />
            <b className='truncate font-semibold'>{row.original.name}</b>
          </span>
        ),
      },
      {
        id: 'unit',
        header: t('settingsFront.users.unit'),
        enableSorting: false,
        meta: { wrap: true, minWidth: 140, fitWidth: 220 },
        cell: ({ row }) => row.original.primaryUnit?.title ?? '',
      },
      {
        id: 'role',
        header: t('settingsFront.users.role'),
        enableSorting: false,
        meta: { tight: wide, minWidth: wide ? 230 : 120, fitWidth: 230 },
        cell: ({ row }) => (
          <span className={cn(CELL, wide && 'w-[210px]')}>
            <span className='truncate'>{roleNames(row.original)}</span>
          </span>
        ),
      },
      {
        id: 'lastSignIn',
        header: t('settingsFront.users.lastSignIn'),
        enableSorting: false,
        meta: { tight: wide, minWidth: wide ? 190 : 130, fitWidth: 190 },
        cell: ({ row }) => (
          <span className={cn(CELL, wide && 'w-[170px]')}>
            {lastSignIn(row.original)}
          </span>
        ),
      },
      {
        // Not `actions`: that id is the table's narrow pinned menu column, and this one holds a named link.
        id: 'reset',
        header: () => (
          <span className='sr-only'>{t('settingsFront.users.actions')}</span>
        ),
        enableSorting: false,
        meta: { tight: wide, minWidth: wide ? 176 : 140, fitWidth: 176 },
        cell: ({ row }) => (
          <span className={cn(CELL, wide && 'w-[156px]')}>
            <ResetLink user={row.original} onReset={setReset} />
          </span>
        ),
      },
    ],
    [t, roleNames, lastSignIn, wide],
  );
  const card = useCallback(
    (row: Row<ErpUser>) => (
      <div className='flex flex-col gap-[4px] border-t border-border px-[14px] py-[10px]'>
        <b className='font-semibold'>{row.original.name}</b>
        <span className='text-muted-foreground'>
          {[row.original.primaryUnit?.title, roleNames(row.original)]
            .filter(Boolean)
            .join(' / ')}
        </span>
        <span className='flex items-center justify-between gap-[8px]'>
          {lastSignIn(row.original)}
          <ResetLink user={row.original} onReset={setReset} />
        </span>
      </div>
    ),
    [roleNames, lastSignIn],
  );
  const failed = never.error !== undefined || latest.error !== undefined;
  return (
    <section
      aria-label={t('settingsFront.users.title')}
      data-slot='settings-recent-users'
      className={PANEL}
    >
      <PanelHead art='people' title={t('settingsFront.users.title')}>
        <span className='ml-auto flex flex-wrap items-center gap-[16px]'>
          <ShowLater count={later} onShow={onShowLater} />
          <Link
            to={to}
            state={openState(null)}
            className='flex items-center gap-[4px] font-semibold text-primary underline-offset-[3px] hover:underline pointer-coarse:min-h-[44px]'
          >
            {t('settingsFront.users.open')}
            <ChevronRight aria-hidden className='size-[16px]' />
          </Link>
          {canCreate ? (
            <Link
              to={`${to}/create`}
              state={openState(null)}
              className={cn(
                buttonVariants({ variant: 'outline' }),
                JOB_BUTTON,
                'px-[19px]',
              )}
            >
              <UserPlus aria-hidden />
              {t('settingsFront.users.add')}
            </Link>
          ) : null}
        </span>
      </PanelHead>
      {failed ? (
        <p role='status' className='border-t border-border px-[14px] py-[12px]'>
          {t('settingsFront.failed.users')}{' '}
          <Button
            variant='link'
            className='px-[4px]'
            onClick={() => {
              never.reload();
              latest.reload();
            }}
          >
            {t('settingsFront.failed.retry')}
          </Button>
        </p>
      ) : (
        <DataTable
          tableId={null}
          tableLabel={t('settingsFront.users.title')}
          columns={columns}
          data={rows}
          pagination={false}
          actionsColumnId={null}
          loading={!never.data || !latest.data}
          renderCard={card}
          getRowId={(user) => user.id}
        />
      )}
      {reset ? (
        <ResetPasswordDialog
          user={{ id: reset.id, name: reset.name }}
          open
          onClose={() => setReset(undefined)}
        />
      ) : null}
    </section>
  );
}
