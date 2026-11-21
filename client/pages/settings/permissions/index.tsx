import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { Link, Outlet, useLocation, useSearchParams } from 'react-router';
import {
  ShieldAlert,
  ShieldCheck,
  ShieldPlus,
  ShieldQuestion,
} from 'lucide-react';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { ScrollTabs } from '#components/scroll-tabs';
import { StatTile } from '#components/stat-tile';
import { Button } from '#components/ui/button';
import { Tabs, TabsContent } from '#components/ui/tabs';

import {
  useRolePermission,
  useSettingsLeave,
  useUserPermission,
} from '../hooks.js';
import { useRoles } from './data.js';
import { CompareTab } from './compare-tab.js';
import { LogTab } from './log-tab.js';
import { RolesTab } from './roles-tab.js';
import { UsersTab } from './users-tab.js';

const TABS = ['roles', 'compare', 'users', 'log'] as const;
type Tab = (typeof TABS)[number];
// eslint-disable-next-line react-refresh/only-export-components -- shared with the log route check
export const PERMISSION_LOG = { type: 'settings', id: 'erp.permissionLog' };

export type Go = (
  next: Record<string, string | undefined>,
  replace?: boolean,
) => void;

/** What every tab gets from the page: the address, and the one unsaved-changes guard. */
export interface PageControls {
  readonly params: URLSearchParams;
  /** Every navigation that may leave a draft (tab, sub-tab, role): asks "Bỏ các thay đổi chưa lưu?" while dirty. */
  readonly go: Go;
  /** A change of what is shown that keeps the draft (subsystem, view): never asks. */
  readonly safeGo: Go;
  readonly onDirty: (dirty: boolean, busy: boolean) => void;
  readonly registerDiscard: (discard: (() => void) | undefined) => void;
}

/** What the role dialog (a child route) tells the page. */
export interface PermissionsOutlet {
  readonly onRoleCreated: (key: string) => void;
}

/**
 * System settings → Phân quyền (docs/design/permissions.md, mục 4). The route needs Roles view; Người dùng needs
 * Users view and Nhật ký đổi quyền its own permission, so those tabs appear only with them. The tab, role, sub-tab,
 * subsystem and view live in the address, so a reload or a shared link opens the same place. Every change of the
 * address is a navigation, and the page's leave guard asks before one drops an unsaved matrix or assignment draft
 * (review response 5); a subsystem or view change keeps the draft and passes the guard.
 */
export default function PermissionsPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const canUsers = useUserPermission('read');
  const canLog = useCan({ resource: PERMISSION_LOG, action: 'read' }).can;
  const tabs = TABS.filter(
    (tab) => (tab !== 'users' || canUsers) && (tab !== 'log' || canLog),
  );
  const requested = params.get('tab');
  const tab: Tab = tabs.find((item) => item === requested) ?? 'roles';

  const [state, setState] = useState({ dirty: false, busy: false });
  const discardRef = useRef<(() => void) | undefined>(undefined);
  const leave = useSettingsLeave(state.dirty, state.busy, () =>
    discardRef.current?.(),
  );
  const onDirty = useCallback(
    (dirty: boolean, busy: boolean) =>
      setState((old) =>
        old.dirty === dirty && old.busy === busy ? old : { dirty, busy },
      ),
    [],
  );
  const registerDiscard = useCallback((discard: (() => void) | undefined) => {
    discardRef.current = discard;
  }, []);

  const go = useCallback<Go>(
    (next, replace = false) =>
      setParams(
        (current) => {
          const result = new URLSearchParams(current);
          for (const [key, value] of Object.entries(next))
            if (value === undefined) result.delete(key);
            else result.set(key, value);
          return result;
        },
        { replace },
      ),
    [setParams],
  );
  const { allow } = leave;
  const safeGo = useCallback<Go>(
    (next, replace = true) => {
      allow();
      go(next, replace);
    },
    [allow, go],
  );
  const [rolesRevision, setRolesRevision] = useState(0);
  const outlet = useMemo<PermissionsOutlet>(
    () => ({ onRoleCreated: () => setRolesRevision((value) => value + 1) }),
    [],
  );
  const location = useLocation();
  const canCreateRole = useRolePermission('create');
  // The two figures an administrator acts on: roles nobody holds, and roles that bypass every check (F16). They
  // filter the role list, so they show on the Vai trò tab only.
  const roles = useRoles();
  const list = roles.data?.data;
  const unassigned = list?.filter((role) => role.assignments === 0).length;
  const privileged = list?.filter((role) => role.unrestricted).length;
  const roleFilter = params.get('roleFilter');
  const filterTile = (value: string) => (pressed: boolean) =>
    go({ roleFilter: pressed ? value : undefined, role: undefined }, true);
  const controls: PageControls = {
    params,
    go,
    safeGo,
    onDirty,
    registerDiscard,
  };

  return (
    <PageContainer>
      <PageHeader
        icon={ShieldCheck}
        tone='violet'
        title={t('permissionAdmin.title')}
        description={t('permissionAdmin.description')}
        primaryAction={
          canCreateRole
            ? {
                label: t('permissionAdmin.role.create'),
                icon: ShieldPlus,
                render: (
                  <Link
                    to={{ pathname: 'roles/new', search: location.search }}
                  />
                ),
              }
            : undefined
        }
        stats={
          tab === 'roles' && list ? (
            <>
              <StatTile
                icon={ShieldQuestion}
                tone='amber'
                label={t('permissionAdmin.stats.unassigned')}
                value={unassigned ?? 0}
                hint={t('permissionAdmin.stats.unassignedHint')}
                pressed={roleFilter === 'unassigned'}
                onPressedChange={filterTile('unassigned')}
              />
              <StatTile
                icon={ShieldAlert}
                tone='rose'
                label={t('permissionAdmin.stats.privileged')}
                value={privileged ?? 0}
                hint={t('permissionAdmin.stats.privilegedHint')}
                pressed={roleFilter === 'privileged'}
                onPressedChange={filterTile('privileged')}
              />
            </>
          ) : undefined
        }
        actions={
          tab === 'users' ? (
            <Button
              variant='outline'
              nativeButton={false}
              render={<Link to='/settings/users' />}
            >
              {t('permissionAdmin.users.manageAccounts')}
            </Button>
          ) : null
        }
      />
      <Tabs
        value={tab}
        onValueChange={(value) =>
          go({ tab: value === 'roles' ? undefined : String(value) })
        }
      >
        <ScrollTabs
          label={t('permissionAdmin.title')}
          value={tab}
          tabs={tabs.map((item) => ({
            value: item,
            label: t(`permissionAdmin.tabs.${item}`),
          }))}
        />
        <TabsContent value='roles' className='pt-4'>
          {tab === 'roles' ? (
            <RolesTab
              {...controls}
              rolesRevision={rolesRevision}
              onRolesChanged={roles.reload}
            />
          ) : null}
        </TabsContent>
        <TabsContent value='compare' className='pt-4'>
          {tab === 'compare' ? <CompareTab {...controls} /> : null}
        </TabsContent>
        {canUsers ? (
          <TabsContent value='users' className='pt-4'>
            {tab === 'users' ? <UsersTab {...controls} /> : null}
          </TabsContent>
        ) : null}
        {canLog ? (
          <TabsContent value='log' className='pt-4'>
            {tab === 'log' ? <LogTab {...controls} /> : null}
          </TabsContent>
        ) : null}
      </Tabs>
      {leave.dialog}
      <Outlet context={outlet} />
    </PageContainer>
  );
}
