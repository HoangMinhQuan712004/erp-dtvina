import { midSentence } from '#lib/day-text';
import {
  resolveListState,
  useApiClient,
  usePageBreadcrumb,
  useToaster,
} from '@nocobase/app-client';
import {
  UsersClient,
  type UserInvitationResult,
} from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { CircleAlert, CircleCheck, Link2, MailPlus, MailX } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Link, useResolvedPath, useSearchParams } from 'react-router';

import {
  DataTable,
  DataTableColumnHeader,
  DataTableSearch,
  type DataTableFilterField,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { RouteChildPage } from '#components/route-child-page';
import { RowActions } from '#components/row-actions';
import { SegmentedButtons } from '#components/segmented-buttons';
import { StatusBadge } from '#components/status-badge';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { Button } from '#components/ui/button';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';

import { useAncestorSearch } from '../../../routing/route-context.js';
import { useSettingsData, useUserPermission } from '../hooks.js';
import { useRoleTone } from '../permissions/data.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import { useRoleCatalog, useSelfId } from './hooks.js';
import { InviteDialog, InviteLink } from './invite-dialog.js';
import {
  INVITATION_STATUSES,
  INVITATION_STATUS_COLOUR,
  canTakeLink,
  invitationRefusalKey,
  invitationRoles,
  type InvitationRow,
  type InvitationStatus,
} from './invitations-model.js';
import {
  USER_LIST_KEYS,
  formatDate,
  relativeTime,
  type UsersSummary,
} from './model.js';
import { ExpiredInvitationsHint } from './expired-invitations-hint.js';
import { UsersTabs } from './users-tabs.js';
import { RoleChips } from './parts.js';

/** The list's own URL keys, apart from the Users list's (`USER_LIST_KEYS`), which stay as they were. */
const FILTER_KEY = 'invitationFilter';
/** Where the state presets of an older link were (the owner dropped presets on 2026-11-22). */
const LEGACY_PRESET_KEY = 'invitationPreset';
const SEARCH_KEY = 'invitationQ';
/** The state buttons above the table (03-loi-moi): `open` is the default and leaves no key; the others write it. */
const VIEW_KEY = 'invitationView';
type InvitationView = 'open' | 'accepted' | 'revoked' | 'all';
/** "Còn mở" is both states in which a link still has to be used: waiting and expired. */
const VIEW_STATUSES: Readonly<
  Record<InvitationView, readonly InvitationStatus[]>
> = {
  open: ['pending', 'expired'],
  accepted: ['accepted'],
  revoked: ['revoked'],
  all: [],
};
const VIEWS: readonly InvitationView[] = ['open', 'accepted', 'revoked', 'all'];

type Pending =
  | { readonly kind: 'resend' | 'link' | 'revoke'; readonly row: InvitationRow }
  | undefined;

export function InvitationStatusBadge({
  status,
  size,
}: {
  readonly status: InvitationStatus;
  readonly size?: 'sm';
}): ReactElement {
  const { t } = useTranslation();
  return (
    <StatusBadge status={INVITATION_STATUS_COLOUR[status]} size={size}>
      {t(`userAdmin.invitations.status.${status}`)}
    </StatusBadge>
  );
}

/** Whether the email went out: the last send, a failure, or "link only". */
function Delivery({ row }: { readonly row: InvitationRow }): ReactElement {
  const { t, i18n } = useTranslation();
  if (row.delivery === 'sent')
    return (
      <span className='flex items-center gap-1.5'>
        <CircleCheck
          aria-hidden
          className='size-4 shrink-0 text-(--status-completed-foreground)'
        />
        <span title={formatDate(row.sentAt, i18n.language, true)}>
          {t('userAdmin.invitations.delivery.sent', {
            when: midSentence(relativeTime(row.sentAt, i18n.language) ?? ''),
          })}
        </span>
      </span>
    );
  if (row.delivery === 'failed')
    return (
      <span className='flex items-center gap-1.5 text-destructive'>
        <MailX aria-hidden className='size-4 shrink-0' />
        {t('userAdmin.invitations.delivery.failed')}
      </span>
    );
  return (
    <span className='flex items-center gap-1.5 text-muted-foreground'>
      <CircleAlert aria-hidden className='size-4 shrink-0' />
      {t('userAdmin.invitations.delivery.notSent')}
    </span>
  );
}

/** The date that matters for the row's state: valid until, expired since, accepted or revoked on. */
function deadlineOf(row: InvitationRow): string {
  return row.closedAt ?? row.expiresAt;
}
function Deadline({ row }: { readonly row: InvitationRow }): ReactElement {
  const { t, i18n } = useTranslation();
  const date = formatDate(deadlineOf(row), i18n.language);
  const relative = midSentence(relativeTime(deadlineOf(row), i18n.language) ?? '');
  return (
    <span
      className='tabular-nums whitespace-normal'
      title={formatDate(deadlineOf(row), i18n.language, true)}
    >
      {t(`userAdmin.invitations.deadline.${row.status}`, { date, relative })}
    </span>
  );
}

/**
 * System settings → Người dùng → Lời mời (2026-11-21): every invitation still open and those closed in the last 90
 * days, with "Gửi lại", "Tạo link mới" (the original inviter only) and "Thu hồi". A child page over the Users list,
 * so the list keeps its filters underneath. Needs the Users plugin's `invite` action, as its routes do.
 */
export default function InvitationsPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const client = useMemo(() => new UsersClient(api), [api]);
  const [params, setParams] = useSearchParams();
  const owner = useResolvedPath('..').pathname;
  const detail = useResolvedPath('.').pathname;
  const ownerSearch = useAncestorSearch(owner, USER_LIST_KEYS);
  const listLevel = {
    label: t('settings.users'),
    to: { pathname: owner, search: ownerSearch },
  };
  // Lời mời is a tab of Người dùng (03-loi-moi), so the trail names the module once, as the list does.
  usePageBreadcrumb([{ ...listLevel, to: { pathname: detail } }]);
  const selfId = useSelfId();
  const roles = useRoleCatalog();
  const roleTone = useRoleTone();
  const canInvite = useUserPermission('invite');
  const canAssign = useUserPermission('assign-role');
  const request = useSettingsData<{ data: readonly InvitationRow[] }>(
    'erp/users/invitations',
  );
  const all = useMemo(() => request.data?.data ?? [], [request.data]);
  // The four state tiles became a field of the Filter menu (docs/design/table.md, "Số liệu trên trang danh sách" and
  // "Lọc nâng cao", 2026-11-22); each row says its state in its badge.
  const fields = useMemo<DataTableFilterField[]>(
    () => [
      {
        name: 'status',
        label: t('userAdmin.invitations.columns.status'),
        kind: 'string',
        options: INVITATION_STATUSES.map((key) => ({
          value: key,
          label: t(`userAdmin.invitations.status.${key}`),
        })),
        operators: ['in'],
      },
    ],
    [t],
  );
  const filter = useTableFilterUrlState({
    fields,
    key: FILTER_KEY,
    legacyPresets: {
      key: LEGACY_PRESET_KEY,
      conditions: Object.fromEntries(
        INVITATION_STATUSES.map((key) => [
          key,
          [{ field: 'status', op: 'in', value: [key] }],
        ]),
      ),
    },
  });
  const statusValue = filter.conditions.find(
    (item) => item.field === 'status',
  )?.value;
  const requestedView = params.get(VIEW_KEY);
  const view: InvitationView = VIEWS.includes(requestedView as InvitationView)
    ? (requestedView as InvitationView)
    : 'open';
  // A state chosen in the Filter menu (or by an older link) wins over the buttons, which then show none selected.
  const explicit = Array.isArray(statusValue)
    ? (statusValue as readonly string[])
    : [];
  const statuses: readonly string[] = explicit.length
    ? explicit
    : VIEW_STATUSES[view];
  const chooseView = (next: InvitationView) =>
    setParams(
      (old) => {
        const result = new URLSearchParams(old);
        result.delete(FILTER_KEY);
        if (next === 'open') result.delete(VIEW_KEY);
        else result.set(VIEW_KEY, next);
        return result;
      },
      { replace: true },
    );
  const viewCounts = useMemo(() => {
    const counts: Record<InvitationView, number> = {
      open: 0,
      accepted: 0,
      revoked: 0,
      all: all.length,
    };
    for (const row of all)
      for (const key of VIEWS)
        if (key !== 'all' && VIEW_STATUSES[key].includes(row.status))
          counts[key] += 1;
    return counts;
  }, [all]);
  const query = params.get(SEARCH_KEY) ?? '';
  const setParam = (key: string, value: string | undefined) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return all.filter(
      (row) =>
        (statuses.length === 0 || statuses.includes(row.status)) &&
        (!needle ||
          row.email.toLowerCase().includes(needle) ||
          row.invitedBy.name.toLowerCase().includes(needle)),
    );
  }, [all, statuses, query]);
  const filtered = explicit.length > 0 || view !== 'open' || Boolean(query);
  const listState = resolveListState(
    {
      data: request.data,
      error: request.error,
      isPending: request.loading && !request.data,
    },
    rows.length,
    filtered,
  );
  const summary = useSettingsData<{ data: UsersSummary }>(
    'erp/users/summary',
    canInvite,
  );
  // The plugin asks the original inviter for `assign-role` again when the invitation carries roles.
  const resendable = useMemo(
    () =>
      canInvite
        ? all.filter(
            (row) =>
              row.status === 'expired' &&
              (row.invitedBy.id !== selfId ||
                canAssign ||
                Object.keys(row.roleScopes).length === 0),
          )
        : [],
    [all, canInvite, canAssign, selfId],
  );
  /** One send of the hint's "Gửi lại cả N": whether the email went out. */
  const resendOne = async (row: InvitationRow): Promise<boolean> => {
    const result = await client.resendInvitation(row.id, true);
    return result.outcome === 'invited' && result.emailSent;
  };
  const pendingEmails = useMemo(
    () =>
      new Set(
        all
          .filter((row) => row.status === 'pending')
          .map((row) => row.email.toLowerCase()),
      ),
    [all],
  );

  const [inviting, setInviting] = useState(false);
  const [pending, setPending] = useState<Pending>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [link, setLink] = useState<{ email: string; url: string }>();

  const run = async () => {
    if (!pending) return;
    const { kind, row } = pending;
    setBusy(true);
    setError(undefined);
    try {
      if (kind === 'revoke') {
        await client.revokeInvitation(row.id);
        toaster.show({
          type: 'success',
          title: t('userAdmin.invitations.revoked', { email: row.email }),
        });
      } else {
        const result: UserInvitationResult = await client.resendInvitation(
          row.id,
          kind === 'resend',
        );
        const url = result.outcome === 'invited' ? result.inviteUrl : undefined;
        const sent = result.outcome === 'invited' && result.emailSent;
        if (kind === 'resend')
          toaster.show({
            type: sent ? 'success' : 'warning',
            title: t(
              sent
                ? 'userAdmin.invitations.resent'
                : 'userAdmin.invitations.resendFailed',
              { email: row.email },
            ),
          });
        // A link the inviter may hand over: shown at once, as after the first send.
        if (url && (kind === 'link' || !sent))
          setLink({ email: row.email, url });
      }
      setPending(undefined);
      request.reload();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  const actionsFor = useCallback(
    (row: InvitationRow) => {
      const open = row.status === 'pending' || row.status === 'expired';
      const own = Boolean(selfId) && row.invitedBy.id === selfId;
      // The plugin asks the original inviter for `assign-role` again when the invitation carries roles.
      const rolesOk =
        !own || canAssign || Object.keys(row.roleScopes).length === 0;
      return [
        open &&
          canInvite &&
          rolesOk && {
            key: 'resend',
            label: t('userAdmin.invitations.actions.resend'),
            onClick: () => setPending({ kind: 'resend', row }),
          },
        open &&
          canInvite &&
          rolesOk &&
          canTakeLink(row, selfId) && {
            key: 'link',
            label: t('userAdmin.invitations.actions.link'),
            onClick: () => setPending({ kind: 'link', row }),
          },
        row.status === 'accepted' &&
          row.acceptedUser && {
            key: 'profile',
            label: t('userAdmin.invitations.actions.profile'),
            render: <Link to={`${owner}/${row.acceptedUser.id}`} />,
          },
        open &&
          canInvite && {
            key: 'revoke',
            label: t('userAdmin.invitations.actions.revoke'),
            destructive: true,
            onClick: () => setPending({ kind: 'revoke', row }),
          },
      ];
    },
    [t, canInvite, canAssign, selfId, owner],
  );

  const columns = useMemo<ColumnDef<InvitationRow>[]>(
    () => [
      {
        id: 'email',
        accessorFn: (row) => row.email,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('userAdmin.invitations.columns.email')}
          />
        ),
        // The address wraps in two lines before the table scrolls or cuts it (components.md, R4-4): the place decides, not a fixed box.
        meta: {
          label: t('userAdmin.invitations.columns.email'),
          wrap: true,
          minWidth: 190,
          fitWidth: 260,
        },
        enableHiding: false,
        cell: ({ row }) => (
          <span className='flex min-w-0 flex-col whitespace-normal'>
            <span
              className='line-clamp-2 font-semibold break-all'
              title={row.original.email}
            >
              {row.original.email}
            </span>
            {row.original.acceptedUser ? (
              <span className='line-clamp-2 text-xs text-muted-foreground'>
                {t('userAdmin.invitations.acceptedAs', {
                  name: row.original.acceptedUser.name,
                })}
              </span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'status',
        accessorFn: (row) => INVITATION_STATUSES.indexOf(row.status),
        header: t('userAdmin.invitations.columns.status'),
        meta: {
          label: t('userAdmin.invitations.columns.status'),
          fitWidth: 120,
        },
        cell: ({ row }) => (
          <InvitationStatusBadge status={row.original.status} />
        ),
      },
      {
        id: 'roles',
        accessorFn: (row) =>
          invitationRoles(row, roles.scope?.key).map(roles.title).join(', '),
        header: t('userAdmin.invitations.columns.roles'),
        meta: {
          label: t('userAdmin.invitations.columns.roles'),
          fitWidth: 190,
        },
        cell: ({ row }) => {
          const keys = invitationRoles(row.original, roles.scope?.key);
          return keys.length ? (
            <RoleChips
              keys={keys}
              title={roles.title}
              tone={roleTone}
              max={1}
            />
          ) : (
            <span className='text-muted-foreground'>
              {t('userAdmin.invitations.noRoles')}
            </span>
          );
        },
      },
      {
        id: 'delivery',
        accessorFn: (row) =>
          ['failed', 'notSent', 'sent'].indexOf(row.delivery),
        header: t('userAdmin.invitations.columns.delivery'),
        // Vietnamese reads longer ("Đã gửi tuần trước", "Chưa gửi, chỉ có liên kết"): the column may wrap.
        meta: {
          label: t('userAdmin.invitations.columns.delivery'),
          wrap: true,
          minWidth: 130,
          fitWidth: 180,
        },
        cell: ({ row }) => <Delivery row={row.original} />,
      },
      {
        id: 'deadline',
        accessorFn: deadlineOf,
        header: t('userAdmin.invitations.columns.deadline'),
        meta: {
          label: t('userAdmin.invitations.columns.deadline'),
          wrap: true,
          minWidth: 130,
          fitWidth: 220,
        },
        cell: ({ row }) => <Deadline row={row.original} />,
      },
      {
        id: 'invitedBy',
        accessorFn: (row) => row.invitedBy.name,
        header: t('userAdmin.invitations.columns.invitedBy'),
        meta: {
          label: t('userAdmin.invitations.columns.invitedBy'),
          autoHide: 1,
          fitWidth: 120,
        },
        cell: ({ row }) => (
          <span className='whitespace-nowrap'>
            {row.original.invitedBy.id === selfId
              ? t('userAdmin.invitations.you')
              : row.original.invitedBy.name}
          </span>
        ),
      },
      {
        id: 'createdAt',
        accessorFn: (row) => row.createdAt,
        header: t('userAdmin.invitations.columns.createdAt'),
        meta: {
          label: t('userAdmin.invitations.columns.createdAt'),
          autoHide: 2,
          fitWidth: 110,
        },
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
          <RowActions
            label={t('userAdmin.invitations.actionsFor', {
              email: row.original.email,
            })}
            actions={actionsFor(row.original)}
          />
        ),
      },
    ],
    [t, i18n.language, roles.scope, roles.title, roleTone, selfId, actionsFor],
  );

  const confirmCopy = pending
    ? {
        resend: {
          title: t('userAdmin.invitations.confirm.resendTitle', {
            email: pending.row.email,
          }),
          description: t('userAdmin.invitations.confirm.resendHint'),
          label: t('userAdmin.invitations.actions.resend'),
        },
        link: {
          title: t('userAdmin.invitations.confirm.linkTitle', {
            email: pending.row.email,
          }),
          description: t('userAdmin.invitations.confirm.linkHint'),
          label: t('userAdmin.invitations.actions.link'),
        },
        revoke: {
          title: t('userAdmin.invitations.confirm.revokeTitle', {
            email: pending.row.email,
          }),
          description: t('userAdmin.invitations.confirm.revokeHint'),
          label: t('userAdmin.invitations.actions.revoke'),
        },
      }[pending.kind]
    : undefined;
  const refusal = invitationRefusalKey(error);

  return (
    <RouteChildPage>
      <PageContainer>
        <PageHeader
          title={t('settings.users')}
          primaryAction={
            canInvite
              ? {
                  label: t('userAdmin.invite.action'),
                  icon: MailPlus,
                  onClick: () => setInviting(true),
                }
              : undefined
          }
        />
        <UsersTabs
          active='invitations'
          canInvite={canInvite}
          usersPath={{ pathname: owner, search: ownerSearch }}
          invitationsPath={{ pathname: detail }}
          usersCount={summary.data?.data.total}
          // The tab counts what "Còn mở" counts: links still to be used, waiting and expired.
          invitationsCount={viewCounts.open}
        />
        <ExpiredInvitationsHint
          rows={resendable}
          resend={resendOne}
          onDone={request.reload}
        />
        <DataTable<InvitationRow>
          tableId='settings.users.invitations'
          cardsBelow='xl'
          columns={columns}
          data={rows}
          getRowId={(row) => row.id}
          loading={request.loading}
          listState={listState}
          onRetry={request.reload}
          filtered={filtered}
          conditions={{
            fields,
            value: filter.conditions,
            onChange: filter.setConditions,
          }}
          onClearFilters={() =>
            setParams(
              (old) => {
                const next = new URLSearchParams(old);
                next.delete(FILTER_KEY);
                next.delete(VIEW_KEY);
                next.delete(SEARCH_KEY);
                return next;
              },
              { replace: true },
            )
          }
          search={
            <DataTableSearch
              value={query}
              shortcut={false}
              onSearch={(value) =>
                setParam(SEARCH_KEY, value.trim() || undefined)
              }
              label={t('userAdmin.invitations.search')}
              placeholder={t('userAdmin.invitations.search')}
            />
          }
          // The state chips are the host's toolbar control: they follow the one "Lọc" on the toolbar's own wrapping row.
          // (They once sat inside `search`, whose slot is 15rem wide: the words broke per letter and a second "Lọc" overlapped.)
          toolbar={() => (
            <SegmentedButtons<InvitationView | 'custom'>
              ariaLabel={t('userAdmin.invitations.views.label')}
              value={explicit.length ? 'custom' : view}
              onChange={(next) => {
                if (next !== 'custom') chooseView(next);
              }}
              options={VIEWS.map((key) => ({
                value: key,
                label: (
                  <span className='inline-flex items-baseline gap-1.5 whitespace-nowrap'>
                    {t(`userAdmin.invitations.views.${key}`)}
                    <span className='font-normal text-muted-foreground tabular-nums'>
                      {viewCounts[key]}
                    </span>
                  </span>
                ),
              }))}
            />
          )}
          emptyState={
            <EmptyState
              icon={MailPlus}
              tone='blue'
              title={t('userAdmin.invitations.empty.title')}
              description={t('userAdmin.invitations.empty.description')}
              action={
                canInvite ? (
                  <Button onClick={() => setInviting(true)}>
                    <MailPlus aria-hidden />
                    {t('userAdmin.invite.action')}
                  </Button>
                ) : undefined
              }
            />
          }
          noResultsState={
            <EmptyState
              variant='filtered'
              icon={MailPlus}
              tone='blue'
              description={t('userAdmin.invitations.empty.filtered')}
              onClearFilters={() =>
                setParams(
                  (old) => {
                    const next = new URLSearchParams(old);
                    next.delete(FILTER_KEY);
                    next.delete(VIEW_KEY);
                    next.delete(SEARCH_KEY);
                    return next;
                  },
                  { replace: true },
                )
              }
            />
          }
          renderCard={(row, parts) => (
            <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
              <div className='flex items-start gap-2'>
                <div className='flex min-w-0 flex-1 flex-col'>
                  <span className='truncate font-semibold'>
                    {row.original.email}
                  </span>
                  <span className='text-xs text-muted-foreground'>
                    {t('userAdmin.invitations.invitedByLine', {
                      name:
                        row.original.invitedBy.id === selfId
                          ? t('userAdmin.invitations.you')
                          : row.original.invitedBy.name,
                      date: formatDate(row.original.createdAt, i18n.language),
                    })}
                  </span>
                </div>
                {parts.actions}
              </div>
              <div className='flex flex-wrap items-center gap-1.5'>
                <InvitationStatusBadge status={row.original.status} size='sm' />
                {invitationRoles(row.original, roles.scope?.key).length ? (
                  <RoleChips
                    keys={invitationRoles(row.original, roles.scope?.key)}
                    title={roles.title}
                    tone={roleTone}
                    max={1}
                  />
                ) : null}
              </div>
              <div className='flex flex-wrap gap-x-4 gap-y-1 text-xs'>
                <Delivery row={row.original} />
                <span className='text-muted-foreground'>
                  <Deadline row={row.original} />
                </span>
              </div>
              {row.original.acceptedUser ? (
                <span className='text-xs text-muted-foreground'>
                  {t('userAdmin.invitations.acceptedAs', {
                    name: row.original.acceptedUser.name,
                  })}
                </span>
              ) : null}
            </div>
          )}
        />
      </PageContainer>
      <InviteDialog
        open={inviting}
        pendingEmails={pendingEmails}
        profileHref={(userId) => `${owner}/${userId}`}
        onClose={(changed) => {
          setInviting(false);
          if (changed) request.reload();
        }}
      />
      <ConfirmAction
        open={Boolean(pending)}
        destructive={pending?.kind === 'revoke'}
        title={confirmCopy?.title ?? ''}
        description={confirmCopy?.description ?? ''}
        confirmLabel={confirmCopy?.label}
        busy={busy}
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
        onCancel={() => {
          setPending(undefined);
          setError(undefined);
        }}
        onConfirm={() => void run()}
      />
      <ConfirmDialog
        open={Boolean(link)}
        onClose={() => setLink(undefined)}
        informational
        size='md'
        lead={<TileLead icon={Link2} tone='blue' />}
        title={t('userAdmin.invitations.linkTitle')}
        description={t('userAdmin.invitations.linkHint', {
          email: link?.email ?? '',
        })}
        confirmLabel=''
        onConfirm={() => undefined}
      >
        {link ? (
          <div className='min-w-0'>
            <InviteLink url={link.url} email={link.email} />
          </div>
        ) : null}
      </ConfirmDialog>
    </RouteChildPage>
  );
}
