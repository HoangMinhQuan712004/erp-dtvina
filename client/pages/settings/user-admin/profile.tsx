import {
  ApiClientError,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { UsersClient } from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Building2,
  History,
  KeyRound,
  MonitorSmartphone,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import {
  Link,
  Outlet,
  useNavigate,
  useParams,
  useResolvedPath,
  useSearchParams,
} from 'react-router';

import { DRAWER_WIDTH } from '#components/drawer-widths';
import { EmptyState } from '#components/empty-state';
import { PersonAvatar } from '#components/person-avatar';
import { RouteDrawer } from '#components/route-drawer';
import { RowActions } from '#components/row-actions';
import { cn } from '#lib/utils';
import { ScrollTabs } from '#components/scroll-tabs';
import { Button } from '#components/ui/button';
import { Tabs, TabsContent } from '#components/ui/tabs';

import { useAncestorSearch } from '../../../routing/route-context.js';
import { useSettingsData, useUserPermission } from '../hooks.js';
import { AccessPanel, SignIns } from '../permissions/person-access.js';
import { TrailList } from '../permissions/trail.js';
import {
  useAdminItems,
  useAdminLabel,
  useRoleTone,
} from '../permissions/data.js';
import { ConfirmAction, SettingsError, SettingsLoading } from '../shared.js';
import { DeleteUsersDialog } from './bulk.js';
import { AccountTab } from './account-tab.js';
import {
  formatDate,
  refusalKey,
  rolesIn,
  USER_LIST_KEYS,
  type ErpUser,
} from './model.js';
import {
  LastActive,
  PositionChip,
  RoleChips,
  UnitChip,
  UserStateBadge,
} from './parts.js';
import { useRoleCatalog, useSelfId, useUnitTone } from './hooks.js';
import { ResetPasswordDialog } from './password.js';
import { RolesEditor } from './roles-editor.js';
import { SessionsTab } from './sessions-tab.js';
import { UnitsTab } from './units-tab.js';

const TABS = ['account', 'units', 'access', 'sessions', 'history'] as const;
type Tab = (typeof TABS)[number];

function Fact({
  label,
  children,
  className,
}: {
  readonly label: string;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <dt className='text-xs text-muted-foreground'>{label}</dt>
      <dd className='min-w-0 text-sm'>{children}</dd>
    </div>
  );
}

/**
 * One profile per person (UX review F5, design.md §3.2), reached from Người dùng and from Phân quyền › Người dùng: the
 * header names the person and holds the account actions, a row of facts answers "who is this" at a glance, and five
 * tabs (in the URL as `userTab`) hold the account, units, roles and effective access, sessions and history. Tabs the
 * viewer may not read are left out.
 *
 * Application change (docs/design/drawer.md, "Mở bản ghi bằng ngăn ở các module", 2026-11-22): the profile opens in the
 * right-hand drawer over the list it came from, at the same address as the child page it was. It is wider by default
 * than other drawers, for the effective-access table, and both routes keep one width (`resizeKey`).
 */
export default function UserProfile(): ReactElement {
  const { t, i18n } = useTranslation();
  const { userId = '' } = useParams();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const client = useMemo(() => new UsersClient(api), [api]);
  const [params, setParams] = useSearchParams();
  const self = useSelfId() === userId;
  const owner = useResolvedPath('..').pathname;
  const detail = useResolvedPath('.').pathname;
  const fromPermissions = /\/permissions\/?$/u.test(owner);
  const ownerSearch = useAncestorSearch(owner, USER_LIST_KEYS);
  const detailSearch = useAncestorSearch(detail, USER_LIST_KEYS);

  const account = useSettingsData<{ data: ErpUser }>(
    `users/${encodeURIComponent(userId)}`,
  );
  const user = account.data?.data;
  // The list row carries the organisation and sign-in columns; the email finds exactly this person.
  const row = useSettingsData<{ data: readonly ErpUser[] }>(
    `erp/users?pageSize=5&q=${encodeURIComponent(user?.email ?? '')}`,
    { active: Boolean(user?.email) },
  );
  const enriched = row.data?.data.find((item) => item.id === userId);
  // Counts on the tabs (review D12), refreshed when the tab changes something: units, direct roles, open sessions.
  const sessions = useSettingsData<{ data: readonly unknown[] }>(
    `erp/users/${encodeURIComponent(userId)}/sessions`,
  );
  const roles = useRoleCatalog();
  const unitTone = useUnitTone();
  const roleToneOf = useRoleTone();
  const admin = useAdminItems();
  const adminLabel = useAdminLabel(admin.items);

  const listLevel = {
    label: fromPermissions ? t('permissionAdmin.title') : t('settings.users'),
    to: {
      pathname: owner,
      search: fromPermissions ? '?tab=users' : ownerSearch,
    },
  };
  const recordLevel = {
    label: user?.name ?? t('userAdmin.profile.title'),
    to: { pathname: detail, search: detailSearch },
  };
  // No breadcrumb of its own: a drawer is not a destination (overlay.md, 2.1); the list's trail stays.

  const canOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'read',
  }).can;
  const canLog = useCan({
    resource: { type: 'settings', id: 'erp.permissionLog' },
    action: 'read',
  }).can;
  const canAudit = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;
  const canAccess = useCan({
    resource: { type: 'settings', id: 'authorization.permission-sets' },
    action: 'read',
  }).can;
  const canAssign = useUserPermission('assign-role', userId);
  const canReset = useUserPermission('reset-password', userId);
  const canRevoke = useUserPermission('revoke-sessions', userId);
  const canDisable = useUserPermission('disable', userId);
  const canEnable = useUserPermission('enable', userId);
  const canDelete = useUserPermission('delete', userId);

  const visible: Tab[] = TABS.filter(
    (tab) =>
      (tab !== 'units' || canOrg) &&
      (tab !== 'access' || canAccess || canAssign) &&
      (tab !== 'history' || canLog || canAudit),
  );
  const requested = params.get('userTab') as Tab | null;
  const tab: Tab =
    requested && visible.includes(requested) ? requested : 'account';
  const setTab = (next: string) =>
    setParams(
      (old) => {
        const copy = new URLSearchParams(old);
        if (next === 'account') copy.delete('userTab');
        else copy.set('userTab', next);
        return copy;
      },
      { replace: true },
    );

  const [action, setAction] = useState<'disable' | 'enable' | 'revoke'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [resetting, setResetting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const submission = useSubmission();
  const reload = () => {
    account.reload();
    row.reload();
    sessions.reload();
  };
  const run = async () => {
    if (!action || !user) return;
    setBusy(true);
    setError(undefined);
    try {
      const done = await submission.run({ action, id: userId }, async (key) => {
        if (action === 'revoke') await client.revokeSessions(userId, key);
        else await client[action](userId, key);
        return true;
      });
      if (!done) return;
      toaster.show({
        type: 'success',
        title: t(
          action === 'revoke'
            ? 'settings.userActionSaved.revokeSessions'
            : `settings.userActionSaved.${action}`,
          { name: user.name },
        ),
      });
      setAction(undefined);
      reload();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  const missing =
    account.error instanceof ApiClientError && account.error.status === 404;
  let body: ReactNode;
  if (missing)
    body = (
      <EmptyState
        icon={UserRound}
        tone='blue'
        title={t('userAdmin.profile.missing')}
        description={t('userAdmin.profile.missingHint')}
        action={
          <Button
            variant='outline'
            nativeButton={false}
            render={<Link to={listLevel.to} />}
          >
            {t('userAdmin.profile.backToList', { list: listLevel.label })}
          </Button>
        }
      />
    );
  else if (account.error)
    body = <SettingsError error={account.error} retry={account.reload} />;
  else if (!user) body = <SettingsLoading />;
  else {
    const userRoles = rolesIn(user);
    body = (
      <div className='flex flex-col gap-5'>
        {/* The drawer's title names the person; the head here shows who it is at a glance and the account actions. Laid
            out by the drawer's width (drawer.md, "Co giãn" item 7). */}
        <header className='flex flex-col gap-4 @xl/drawer:flex-row @xl/drawer:items-start'>
          <div className='flex min-w-0 flex-1 items-start gap-3'>
            <PersonAvatar id={user.id} name={user.name} size={48} decorative />
            <div className='flex min-w-0 flex-col gap-1'>
              <div className='flex flex-wrap items-center gap-2'>
                <UserStateBadge user={user} />
                {self ? (
                  <span className='text-sm text-muted-foreground'>
                    {t('userAdmin.you')}
                  </span>
                ) : null}
              </div>
              <div className='flex flex-wrap gap-x-3 text-sm text-muted-foreground'>
                {user.username ? <span>{user.username}</span> : null}
                <span className='break-all'>{user.email}</span>
              </div>
            </div>
          </div>
          <div className='flex items-center gap-2'>
            {canReset ? (
              <Button variant='outline' onClick={() => setResetting(true)}>
                <KeyRound />
                {t('userAdmin.actions.resetPassword')}
              </Button>
            ) : null}
            <RowActions
              label={t('settings.actionsFor', { name: user.name })}
              actions={[
                canRevoke && {
                  key: 'revoke',
                  label: t('settings.revokeSessions'),
                  destructive: true,
                  onClick: () => setAction('revoke'),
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
                    onClick: () => setDeleting(true),
                  },
              ]}
            />
          </div>
        </header>
        {self ? (
          <p className='text-sm text-muted-foreground'>
            {t('userAdmin.profile.selfNote')}
          </p>
        ) : null}
        <dl className='grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border bg-card p-4 @xl/drawer:grid-cols-3 @4xl/drawer:grid-cols-5'>
          <Fact label={t('userAdmin.columns.unit')}>
            {enriched?.primaryUnit ? (
              <span className='flex flex-wrap items-center gap-1'>
                <UnitChip
                  id={enriched.primaryUnit.id}
                  title={enriched.primaryUnit.title}
                  tone={unitTone}
                />
                {(enriched.unitCount ?? 1) > 1 ? (
                  <span className='text-xs text-muted-foreground'>
                    +{(enriched.unitCount ?? 1) - 1}
                  </span>
                ) : null}
              </span>
            ) : (
              <span className='text-muted-foreground'>
                {row.loading ? '…' : t('userAdmin.noUnit')}
              </span>
            )}
          </Fact>
          <Fact label={t('userAdmin.units.jobTitle')}>
            <span className='flex flex-wrap items-center gap-1'>
              {enriched?.jobTitle ?? (
                <span className='text-muted-foreground'>
                  {t('userAdmin.none')}
                </span>
              )}
              <PositionChip position={enriched?.position} />
            </span>
          </Fact>
          {/* Role names are long: the whole row on a phone, and the chips wrap inside their cell (audit 2026-11-21). */}
          <Fact
            label={t('userAdmin.columns.roles')}
            className='col-span-2 @xl/drawer:col-span-1'
          >
            <RoleChips
              keys={userRoles}
              title={roles.title}
              tone={roleToneOf}
              max={2}
              className='flex-wrap [&>*]:max-w-full'
            />
          </Fact>
          <Fact label={t('userAdmin.columns.lastSignIn')}>
            {enriched ? <LastActive iso={enriched.lastSignInAt} /> : '…'}
          </Fact>
          <Fact label={t('userAdmin.columns.created')}>
            <span className='tabular-nums'>
              {formatDate(user.createdAt, i18n.language)}
            </span>
          </Fact>
        </dl>
        <Tabs value={tab} onValueChange={(next) => setTab(String(next))}>
          <ScrollTabs
            label={t('userAdmin.profile.tabs.label')}
            value={tab}
            tabs={visible.map((value) => ({
              value,
              label: t(`userAdmin.profile.tabs.${value}`),
              count:
                value === 'units'
                  ? enriched?.unitCount
                  : value === 'access'
                    ? Object.values(user.roleScopes).reduce<number>(
                        (sum, held) =>
                          sum +
                          (Array.isArray(held) ? held.length : held ? 1 : 0),
                        0,
                      )
                    : value === 'sessions'
                      ? sessions.data?.data.length
                      : undefined,
              icon: {
                account: UserRound,
                units: Building2,
                access: ShieldCheck,
                sessions: MonitorSmartphone,
                history: History,
              }[value],
            }))}
          />
          <TabsContent value='account' className='pt-4'>
            <AccountTab key={user.updatedAt} user={user} onSaved={reload} />
          </TabsContent>
          {canOrg ? (
            <TabsContent value='units' className='pt-4'>
              <UnitsTab userId={user.id} onSaved={reload} />
            </TabsContent>
          ) : null}
          {canAccess || canAssign ? (
            <TabsContent value='access' className='flex flex-col gap-6 pt-4'>
              {tab === 'access' ? (
                <>
                  <RolesEditor user={user} onSaved={reload} />
                  {canAccess ? (
                    <AccessPanel key={user.updatedAt} userId={user.id} />
                  ) : null}
                </>
              ) : null}
            </TabsContent>
          ) : null}
          <TabsContent value='sessions' className='pt-4'>
            {tab === 'sessions' ? (
              <SessionsTab user={user} onChanged={sessions.reload} />
            ) : null}
          </TabsContent>
          <TabsContent value='history' className='flex flex-col gap-6 pt-4'>
            {tab === 'history' ? (
              <>
                {canLog ? (
                  <section className='flex flex-col gap-2'>
                    <h2 className='text-sm font-semibold'>
                      {t('userAdmin.profile.permissionHistory')}
                    </h2>
                    <TrailList
                      query={{ userId: user.id }}
                      adminLabel={adminLabel}
                    />
                  </section>
                ) : null}
                {canAudit ? <SignIns userId={user.id} /> : null}
              </>
            ) : null}
          </TabsContent>
        </Tabs>
      </div>
    );
  }

  const refusal = refusalKey(error);
  return (
    <RouteDrawer
      title={user?.name ?? t('userAdmin.profile.title')}
      className={DRAWER_WIDTH.userProfile}
      resizeKey='userProfile'
    >
      {body}
      {user ? (
        <>
          <ConfirmAction
            open={Boolean(action)}
            destructive={action !== 'enable'}
            title={t(
              action === 'disable'
                ? 'settings.disableTitle'
                : action === 'enable'
                  ? 'settings.enableTitle'
                  : 'settings.revokeTitle',
              { name: user.name },
            )}
            description={t(
              action === 'disable'
                ? 'settings.disableHint'
                : action === 'enable'
                  ? 'settings.enableHint'
                  : self
                    ? 'userAdmin.actions.revokeSelfHint'
                    : 'settings.revokeHint',
            )}
            error={
              error ? (
                <p role='alert' className='text-sm text-destructive'>
                  {refusal ? t(refusal) : t('settings.failed')}
                </p>
              ) : undefined
            }
            confirmLabel={t(
              action === 'enable'
                ? 'userAdmin.actions.enable'
                : action === 'disable'
                  ? 'userAdmin.actions.disable'
                  : 'settings.revokeSessions',
            )}
            busy={busy}
            onCancel={() => {
              setAction(undefined);
              setError(undefined);
            }}
            onConfirm={() => void run()}
          />
          <ResetPasswordDialog
            user={user}
            open={resetting}
            onClose={() => setResetting(false)}
          />
          <DeleteUsersDialog
            people={
              deleting
                ? [
                    {
                      id: user.id,
                      name: user.name,
                      disabledAt: user.disabledAt,
                    },
                  ]
                : undefined
            }
            onClose={(changed) => {
              setDeleting(false);
              if (!changed) return;
              // Deleted: the profile is gone, back to the list. Disabled instead: stay and show the new state.
              void api
                .request({ path: `users/${encodeURIComponent(userId)}` })
                .then(reload)
                .catch(() => navigate(listLevel.to, { replace: true }));
            }}
          />
        </>
      ) : null}
      <Outlet context={{ listLevel, recordLevel, reload }} />
    </RouteDrawer>
  );
}
