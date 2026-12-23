import {
  ApiClientError,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { UsersClient } from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useResolvedPath,
  useSearchParams,
} from 'react-router';

import { PropertyGroup } from '#components/record-frame/groups';
import {
  DetailHeader,
  DetailPane,
  DetailSkeleton,
  DetailTabs,
  EmptyLine,
  InfoTip,
  TabBody,
} from '#components/list-detail';
import { DRAWER_WIDTH } from '#components/drawer-widths';
import { PersonAvatar } from '#components/person-avatar';
import { RouteDrawer } from '#components/route-drawer';
import { RowActions } from '#components/row-actions';
import { Button } from '#components/ui/button';

import { useAncestorSearch } from '../../../routing/route-context.js';
import { useSettingsData, useUserPermission } from '../hooks.js';
import { HISTORY_PARAMS } from '../permissions/data.js';
import { AccessPanel, SignIns } from '../permissions/person-access.js';
import { ConfirmAction } from '../shared.js';
import { AccountTab } from './account-tab.js';
import { LockAccountDialog } from './lock-dialog.js';
import { ModuleAccess } from './module-access.js';
import { HeldTab } from './held-tab.js';
import { PhoneSeat } from './phone-seat.js';
import type { WorkItem } from '#components/assignment/model';
import { usePhone } from '#components/list-toolbar/use-phone';
import { useFeatureOff } from '#lib/features';
import { DeleteUsersDialog } from './bulk.js';
import { useSelfId, useUnitTone } from './hooks.js';
import { refusalKey, USER_LIST_KEYS, type ErpUser } from './model.js';
import { PositionChip, UnitChip, UserStateBadge } from './parts.js';
import { ResetPasswordDialog } from './password.js';
import { LOG_EVENT_PARAM, UserLog } from './log-tab.js';
import { listKeysOf, useProfileSiblings } from './profile-siblings.js';
import { SessionsTab } from './sessions-tab.js';
import { UnitsTab } from './units-tab.js';

// The order of access-redesign.md, "Hồ sơ": Tài khoản, Quyền, Đơn vị, Phiên và đăng nhập, Nhật ký. The change log is
// its own tab, key `log` (components.md, "A record's change log is its own Nhật ký tab"); the old `history` redirects.
const TABS = ['account', 'access', 'units', 'held', 'sessions', 'log'] as const;
/**
 * The short edition has four tabs (mock `mo-ho-so`). "Đăng nhập" also carries the account's fields and the person's
 * departments, so `account` and `units` open it.
 */
const SHORT_TABS = ['access', 'held', 'sessions', 'log'] as const;
type Tab = (typeof TABS)[number];

/** "Trưởng phòng" of "Phòng Kho" reads "Trưởng phòng Kho"; another unit name stands after a comma. */
const seatWords = (position: string, unit: string): string =>
  unit.startsWith('Phòng ')
    ? `${position.replace(/ phòng$/u, '')} phòng ${unit.slice('Phòng '.length)}`
    : `${position}, ${unit}`;

/** The profile's own address keys: closing the drawer drops them and keeps the page's. */
const PROFILE_KEYS = ['userTab', ...HISTORY_PARAMS, LOG_EVENT_PARAM] as const;

/**
 * One profile per person (access-redesign.md, "Hồ sơ") in the right-hand drawer over the page it was opened from
 * (docs/design/drawer.md, "Mở bản ghi bằng ngăn ở các module", 2026-11-22; chosen again by the owner on 2026-11-24 over
 * a child page, roles-page-ui.md, mục 4, "Biến thể"). The drawer is `bare`: the list-and-detail head (`DetailHeader`)
 * holds its expand and close buttons in the name's row (components.md, Route drawer) and never scrolls: the person, their state, primary unit and job title, their
 * place in the filtered Users list with Trước and Sau (only when opened from that list), and the account actions
 * under ⋯. Five tabs, in the address as `userTab`, each with a body that is the one part that scrolls. Tabs the viewer
 * may not read are left out. It is wider by default than other drawers (1024px from 1280px, 768px below), for the
 * effective-access table, and every route that shows it keeps one width (`resizeKey`). Unsaved account fields ask
 * before every way of closing.
 */
export default function UserProfile(): ReactElement {
  return <ProfileDrawer inList />;
}

/**
 * The profile drawer for its route. `inList`: opened from the Users list, so Trước and Sau walk it; elsewhere (Vai
 * trò, Tổ chức) there is no list to walk. `defaultTab`: the tab without `userTab` in the address.
 */
export function ProfileDrawer({
  inList,
  defaultTab = 'account',
}: {
  readonly inList: boolean;
  readonly defaultTab?: Tab;
}): ReactElement {
  const { userId = '' } = useParams();
  // A new person (Trước, Sau) starts clean: no dialog, draft or tab state carries over.
  return (
    <Profile
      key={userId}
      userId={userId}
      inList={inList}
      defaultTab={defaultTab}
    />
  );
}

function Profile({
  userId,
  inList,
  defaultTab,
}: {
  readonly userId: string;
  readonly inList: boolean;
  readonly defaultTab: Tab;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useMemo(() => new UsersClient(api), [api]);
  const [params, setParams] = useSearchParams();
  const self = useSelfId() === userId;
  const owner = useResolvedPath('..').pathname;
  const ownerSearch = useAncestorSearch(owner, inList ? USER_LIST_KEYS : []);
  // Trước and Sau move the list's page in this address, so once it carries the list's keys they are the list's state.
  const listSearch = inList ? listKeysOf(location.search) || ownerSearch : '';
  // Closing returns to the page underneath as it was: its own keys stay, the profile's go.
  const closeTo = useMemo(() => {
    const next = new URLSearchParams(location.search);
    for (const key of PROFILE_KEYS) next.delete(key);
    const search = next.toString();
    return { pathname: owner, search: search ? `?${search}` : '' };
  }, [location.search, owner]);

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
  const siblings = useProfileSiblings(userId, listSearch, inList);

  // No breadcrumb of its own: a drawer is not a destination (overlay.md, 2.1); the page's trail stays.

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
  const short = useFeatureOff('fullEntry');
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

  const phone = usePhone();
  // What the person holds is read by whoever may lock the account (the same right the server asks).
  const held = useSettingsData<{ data: { items: readonly WorkItem[] } }>(
    `work/items?view=mine&limit=200&userId=${encodeURIComponent(userId)}`,
    { active: short && canDisable },
  );
  const visible: Tab[] = (short ? SHORT_TABS : TABS).filter(
    (tab) =>
      (tab !== 'held' || (short && canDisable)) &&
      (tab !== 'units' || canOrg) &&
      (tab !== 'access' || canAccess || canAssign) &&
      (tab !== 'log' || canLog),
  );
  // The short edition opens a person on what they may do.
  const home: Tab = short && defaultTab === 'account' ? 'access' : defaultTab;
  // "Lịch sử" became "Nhật ký" on 2026-11-24: an old link opens the new tab, and the address follows.
  const rawTab = params.get('userTab');
  const asked = (rawTab === 'history' ? 'log' : rawTab) as Tab | null;
  const requested =
    short && (asked === 'account' || asked === 'units') ? 'sessions' : asked;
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
    requested && visible.includes(requested)
      ? requested
      : visible.includes(home)
        ? home
        : short
          ? 'sessions'
          : 'account';
  const setTab = (next: string) =>
    setParams(
      (old) => {
        const copy = new URLSearchParams(old);
        // Another tab closes the details a Nhật ký line opened.
        copy.delete(LOG_EVENT_PARAM);
        if (next === home) copy.delete('userTab');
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
  const [accountDirty, setAccountDirty] = useState(false);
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
              render={<Link to={closeTo} />}
            >
              {t('userAdmin.profile.backToList', {
                list: t('settings.users'),
              })}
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
  else if (tab === 'account' || (short && tab === 'sessions'))
    // The tab draws its own body and, while editing, the SaveBar under it.
    content = (
      <AccountTab
        key={user.updatedAt}
        user={user}
        lastSignInAt={enriched ? enriched.lastSignInAt : undefined}
        passwordChangedAt={
          enriched ? (enriched.passwordChangedAt ?? null) : undefined
        }
        onSaved={reload}
        onDirtyChange={setAccountDirty}
        actions={{
          resetPassword: canReset ? () => setResetting(true) : undefined,
          // The short edition has "Cho nghỉ" at the foot of the drawer.
          lock:
            !short && canDisable && !self && !user.disabledAt
              ? () => setAction('disable')
              : undefined,
          unlock:
            canEnable && user.disabledAt
              ? () => setAction('enable')
              : undefined,
        }}
      >
        {short ? (
          <>
            {canOrg ? (
              <PropertyGroup title={t('shortForms.units.unit')}>
                <UnitsTab
                  userId={user.id}
                  userName={user.name}
                  onSaved={reload}
                />
              </PropertyGroup>
            ) : null}
            <SessionsTab user={user} onChanged={sessions.reload} />
            {canAudit ? <SignIns userId={user.id} /> : null}
          </>
        ) : null}
      </AccountTab>
    );
  else if (tab === 'held')
    content = (
      <HeldTab
        items={held.data?.data.items}
        loading={held.loading}
        error={held.error}
        onRetry={held.reload}
      />
    );
  else if (tab === 'units')
    content = (
      <TabBody>
        <UnitsTab userId={user.id} userName={user.name} onSaved={reload} />
      </TabBody>
    );
  else if (tab === 'access')
    content = short ? (
      <ModuleAccess user={user} canRead={canAccess} onSaved={reload} />
    ) : (
      <AccessPanel user={user} canRead={canAccess} onSaved={reload} />
    );
  else if (tab === 'sessions')
    content = (
      <TabBody className='flex flex-col gap-6'>
        <SessionsTab user={user} onChanged={sessions.reload} />
        {/* The latest sign-ins belong with the sessions; Nhật ký holds the changes made to the person's access. */}
        {canAudit ? <SignIns userId={user.id} /> : null}
      </TabBody>
    );
  else content = <UserLog userId={user.id} canAudit={canAudit} />;

  const unitCount = enriched?.unitCount ?? 1;
  const refusal = refusalKey(error);
  return (
    <RouteDrawer
      title={name}
      bare
      expandable
      resizeKey='userProfile'
      className={DRAWER_WIDTH.userProfile}
      closeTo={closeTo}
      dirty={accountDirty}
    >
      <DetailPane label={name} className='h-full'>
        {!user && !account.error ? (
          <DetailSkeleton />
        ) : (
          <>
            <DetailHeader
              kind={t('recordKind.user')}
              facts={
                user
                  && !short
                  ? [
                      { label: t('settings.email'), value: user.email },
                      ...(user.username
                        ? [
                            {
                              label: t('settings.username'),
                              value: user.username,
                            },
                          ]
                        : []),
                    ]
                  : undefined
              }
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
                short && phone && user ? (
                  <PhoneSeat user={user} onSaved={reload} />
                ) : short && user ? (
                  // "Trưởng phòng Kho, kien@congty.vn" (mock `mo-ho-so`).
                  <span className='break-words'>
                    {[
                      enriched?.primaryUnit
                        ? seatWords(
                            t(
                              `shortForms.userCells.positions.${enriched.position ?? 'staff'}`,
                            ),
                            enriched.primaryUnit.title,
                          )
                        : undefined,
                      user.email,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                ) : enriched?.primaryUnit || enriched?.jobTitle ? (
                  <span className='flex flex-wrap items-center gap-1.5'>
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
                      label: short
                        ? t(`shortForms.profile.tabs.${value}`)
                        : t(`userAdmin.profile.tabs.${value}`),
                      // A count only on a tab that is a list (mục 4, `DetailTabs`).
                      count:
                        value === 'units'
                          ? enriched?.unitCount
                          : value === 'sessions'
                            ? sessions.data?.data.length
                            : value === 'held'
                              ? held.data?.data.items.length
                              : undefined,
                    }))}
                  />
                ) : undefined
              }
            />
            {content}
            {/* The two things done most to a person, at the foot (mock `mo-ho-so`); the Account tab has its own. */}
            {short && user && !user.disabledAt ? (
              <div className='flex shrink-0 flex-wrap gap-2 border-t bg-background px-4 py-3'>
                {canDisable && !self ? (
                  <Button
                    variant='outline'
                    onClick={() => setAction('disable')}
                  >
                    <Lock aria-hidden />
                    {t('shortForms.handover.leave')}
                  </Button>
                ) : null}
                {canReset ? (
                  <Button variant='outline' onClick={() => setResetting(true)}>
                    {t('userAdmin.actions.resetPassword')}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </DetailPane>
      {user ? (
        <>
          {action === 'disable' ? (
            <LockAccountDialog
              user={user}
              onClose={() => setAction(undefined)}
              onDone={() => {
                setAction(undefined);
                reload();
              }}
            />
          ) : null}
          <ConfirmAction
            open={Boolean(action) && action !== 'disable'}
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
                .catch(() => navigate(closeTo, { replace: true }));
            }}
          />
        </>
      ) : null}
    </RouteDrawer>
  );
}
