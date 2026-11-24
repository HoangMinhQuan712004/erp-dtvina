import {
  ApiClientError,
  useApiClient,
  usePageBreadcrumb,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { UsersClient } from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
  useResolvedPath,
  useSearchParams,
} from 'react-router';

import {
  DetailHeader,
  DetailPane,
  DetailSkeleton,
  DetailTabs,
  EmptyLine,
  InfoTip,
  TabBody,
  useListDetailWidth,
} from '#components/list-detail';
import { PersonAvatar } from '#components/person-avatar';
import { RouteChildPage } from '#components/route-child-page';
import { RowActions } from '#components/row-actions';
import { Button } from '#components/ui/button';

import { useAncestorSearch } from '../../../routing/route-context.js';
import { useSettingsData, useUserPermission } from '../hooks.js';
import { AccessPanel, SignIns } from '../permissions/person-access.js';
import { ConfirmAction } from '../shared.js';
import { AccountTab } from './account-tab.js';
import { DeleteUsersDialog } from './bulk.js';
import { useSelfId, useUnitTone } from './hooks.js';
import { refusalKey, USER_LIST_KEYS, type ErpUser } from './model.js';
import { PositionChip, UnitChip, UserStateBadge } from './parts.js';
import { ResetPasswordDialog } from './password.js';
import { UserLog } from './log-tab.js';
import { listKeysOf, useProfileSiblings } from './profile-siblings.js';
import { SessionsTab } from './sessions-tab.js';
import { UnitsTab } from './units-tab.js';

// The order of access-redesign.md, "Hồ sơ": Tài khoản, Quyền, Đơn vị, Phiên và đăng nhập, Nhật ký. The change log is
// its own tab, key `log` (components.md, "A record's change log is its own Nhật ký tab"); the old `history` redirects.
const TABS = ['account', 'access', 'units', 'sessions', 'log'] as const;
type Tab = (typeof TABS)[number];

/**
 * One profile per person (access-redesign.md, "Hồ sơ"), on the wide-list variant of the list-and-detail pattern
 * (docs/design/roles-page-ui.md, mục 4, "Danh sách rộng" and "Người dùng theo khuôn"): a child page over the Users
 * list, so the list keeps its filters, scroll and selection underneath. The head (`DetailHeader`) never scrolls: ‹ back
 * to the list as it was filtered, the person, their state, primary unit and job title, their place in the filtered
 * list with Trước and Sau, and the account actions under ⋯. Five tabs, in the URL as `userTab`, each with a body that
 * is the one part that scrolls. Tabs the viewer may not read are left out.
 *
 * Application change (roles-page-ui.md, 2026-11-24): until then the profile was a right-hand drawer
 * (docs/design/drawer.md, 2026-11-22); the route now declares a `child-page` presentation at the same address, so
 * links and page grants stay.
 */
export default function UserProfile(): ReactElement {
  const { userId = '' } = useParams();
  // A new person (Trước, Sau) starts clean: no dialog, draft or tab state carries over.
  return <Profile key={userId} userId={userId} />;
}

function Profile({ userId }: { readonly userId: string }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useMemo(() => new UsersClient(api), [api]);
  const [params, setParams] = useSearchParams();
  const width = useListDetailWidth();
  const self = useSelfId() === userId;
  const owner = useResolvedPath('..').pathname;
  const detail = useResolvedPath('.').pathname;
  const ownerSearch = useAncestorSearch(owner, USER_LIST_KEYS);
  // Trước and Sau move the list's page in this address, so once it carries the list's keys they are the list's state.
  const listSearch = listKeysOf(location.search) || ownerSearch;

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
  // The count on Phiên và đăng nhập, refreshed when the tab revokes a session.
  const sessions = useSettingsData<{ data: readonly unknown[] }>(
    `erp/users/${encodeURIComponent(userId)}/sessions`,
  );
  const unitTone = useUnitTone();
  const siblings = useProfileSiblings(userId, listSearch);

  const listLevel = {
    label: t('settings.users'),
    to: { pathname: owner, search: listSearch },
  };
  const recordLevel = {
    label: user?.name ?? t('userAdmin.profile.title'),
    to: { pathname: detail, search: location.search },
  };
  usePageBreadcrumb([listLevel, recordLevel]);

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
      (tab !== 'log' || canLog),
  );
  // "Lịch sử" became "Nhật ký" on 2026-11-24: an old link opens the new tab, and the address follows.
  const rawTab = params.get('userTab');
  const requested = (rawTab === 'history' ? 'log' : rawTab) as Tab | null;
  useEffect(() => {
    if (rawTab !== 'history') return;
    setParams(
      (old) => {
        const copy = new URLSearchParams(old);
        copy.set('userTab', 'log');
        return copy;
      },
      { replace: true },
    );
  }, [rawTab, setParams]);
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
  const [stepping, setStepping] = useState(false);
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
  /** Trước and Sau: the next person in the filtered list, at the same tab, the list's page following along. */
  const step = async (delta: 1 | -1) => {
    setStepping(true);
    try {
      const sibling = await siblings.step(delta);
      if (!sibling) return;
      const next = new URLSearchParams(listSearch);
      if (sibling.page > 1) next.set('page', String(sibling.page));
      else next.delete('page');
      const userTab = params.get('userTab');
      if (userTab) next.set('userTab', userTab);
      await navigate({
        pathname: `${owner}/${encodeURIComponent(sibling.id)}`,
        search: `?${next}`,
      });
    } catch {
      toaster.show({ type: 'error', title: t('settings.failed') });
    } finally {
      setStepping(false);
    }
  };

  const missing =
    account.error instanceof ApiClientError && account.error.status === 404;
  const name = user?.name ?? t('userAdmin.profile.title');
  const back =
    width === 'phone'
      ? // A phone has the shell's parent arrow at the same place (navigation.md): no second back button.
        undefined
      : {
          label: t('userAdmin.profile.back'),
          onClick: () => void navigate(listLevel.to),
        };

  const pager =
    siblings.position !== undefined ? (
      <div className='flex items-center gap-0.5'>
        <span
          className='px-1 text-xs text-muted-foreground tabular-nums max-md:hidden'
          aria-label={t('userAdmin.profile.positionLabel', {
            index: siblings.position,
            total: siblings.total,
          })}
        >
          {t('userAdmin.profile.position', {
            index: siblings.position,
            total: siblings.total,
          })}
        </span>
        <Button
          variant='ghost'
          size='icon-sm'
          className='pointer-coarse:size-11'
          disabled={!siblings.hasPrevious || stepping}
          aria-label={t('userAdmin.profile.previous')}
          title={t('userAdmin.profile.previous')}
          onClick={() => void step(-1)}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant='ghost'
          size='icon-sm'
          className='pointer-coarse:size-11'
          disabled={!siblings.hasNext || stepping}
          aria-label={t('userAdmin.profile.next')}
          title={t('userAdmin.profile.next')}
          onClick={() => void step(1)}
        >
          <ChevronRight />
        </Button>
      </div>
    ) : undefined;

  let content: ReactNode;
  if (missing)
    content = (
      <TabBody>
        <EmptyLine
          action={
            <Button
              variant='outline'
              size='sm'
              nativeButton={false}
              render={<Link to={listLevel.to} />}
            >
              {t('userAdmin.profile.backToList', { list: listLevel.label })}
            </Button>
          }
        >
          {t('userAdmin.profile.missing')}
        </EmptyLine>
      </TabBody>
    );
  else if (account.error)
    content = (
      <TabBody>
        <EmptyLine
          tone='error'
          action={
            <Button variant='outline' size='sm' onClick={account.reload}>
              {t('settings.retry')}
            </Button>
          }
        >
          {t('userAdmin.profile.loadFailed')}
        </EmptyLine>
      </TabBody>
    );
  else if (!user) content = <DetailSkeleton header={false} />;
  else if (tab === 'account')
    content = (
      <TabBody>
        <AccountTab
          key={user.updatedAt}
          user={user}
          lastSignInAt={enriched ? enriched.lastSignInAt : undefined}
          onSaved={reload}
        />
      </TabBody>
    );
  else if (tab === 'units')
    content = (
      <TabBody>
        <UnitsTab userId={user.id} userName={user.name} onSaved={reload} />
      </TabBody>
    );
  else if (tab === 'access')
    content = <AccessPanel user={user} canRead={canAccess} onSaved={reload} />;
  else if (tab === 'sessions')
    content = (
      <TabBody className='flex flex-col gap-6'>
        <SessionsTab user={user} onChanged={sessions.reload} />
        {/* The latest sign-ins belong with the sessions; Nhật ký holds the changes made to the person's access. */}
        {canAudit ? <SignIns userId={user.id} /> : null}
      </TabBody>
    );
  else content = <UserLog userId={user.id} />;

  const unitCount = enriched?.unitCount ?? 1;
  const refusal = refusalKey(error);
  return (
    <RouteChildPage>
      <DetailPane label={name} className='h-full'>
        {!user && !account.error ? (
          <DetailSkeleton />
        ) : (
          <>
            <DetailHeader
              tile={
                <PersonAvatar
                  id={userId}
                  name={user?.name}
                  size={32}
                  decorative
                />
              }
              title={name}
              switchLabel={t('userAdmin.profile.title')}
              back={back}
              badge={
                user ? (
                  <>
                    <UserStateBadge user={user} size='sm' />
                    {self ? (
                      <span className='inline-flex items-center text-sm text-muted-foreground'>
                        {t('userAdmin.you')}
                        <InfoTip label={t('userAdmin.profile.selfNoteLabel')}>
                          {t('userAdmin.profile.selfNote')}
                        </InfoTip>
                      </span>
                    ) : null}
                  </>
                ) : undefined
              }
              description={
                enriched?.primaryUnit || enriched?.jobTitle ? (
                  <span className='inline-flex items-center gap-1.5'>
                    {enriched.primaryUnit ? (
                      <>
                        <UnitChip
                          id={enriched.primaryUnit.id}
                          title={enriched.primaryUnit.title}
                          tone={unitTone}
                        />
                        {unitCount > 1 ? (
                          <span
                            className='text-xs tabular-nums'
                            title={t('userAdmin.profile.moreUnits', {
                              count: unitCount - 1,
                            })}
                          >
                            +{unitCount - 1}
                          </span>
                        ) : null}
                      </>
                    ) : null}
                    {enriched.jobTitle ? (
                      <span className='text-foreground'>
                        {enriched.jobTitle}
                      </span>
                    ) : null}
                    <PositionChip position={enriched.position} />
                  </span>
                ) : undefined
              }
              pager={pager}
              menu={
                user ? (
                  <RowActions
                    label={t('settings.actionsFor', { name: user.name })}
                    actions={[
                      canReset && {
                        key: 'reset',
                        label: t('userAdmin.actions.resetPassword'),
                        onClick: () => setResetting(true),
                      },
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
                ) : undefined
              }
              tabs={
                user ? (
                  <DetailTabs
                    label={t('userAdmin.profile.tabs.label')}
                    value={tab}
                    onChange={setTab}
                    tabs={visible.map((value) => ({
                      value,
                      label: t(`userAdmin.profile.tabs.${value}`),
                      // A count only on a tab that is a list (mục 4, `DetailTabs`).
                      count:
                        value === 'units'
                          ? enriched?.unitCount
                          : value === 'sessions'
                            ? sessions.data?.data.length
                            : undefined,
                    }))}
                  />
                ) : undefined
              }
            />
            {content}
          </>
        )}
      </DetailPane>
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
          {/* Mounted only while open and allowed: the dialog reads the password policy, which a viewer without
              reset-password is refused (a 403 on every profile otherwise). */}
          {canReset && resetting ? (
            <ResetPasswordDialog
              user={user}
              open
              onClose={() => setResetting(false)}
            />
          ) : null}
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
    </RouteChildPage>
  );
}
