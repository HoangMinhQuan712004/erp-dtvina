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
import { ShieldCheck, ShieldPlus } from 'lucide-react';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { ScrollTabs } from '#components/scroll-tabs';
import { Tabs, TabsContent } from '#components/ui/tabs';

import { useRolePermission, useSettingsLeave } from '../hooks.js';
import { CompareTab } from './compare-tab.js';
import { LogTab } from './log-tab.js';
import { RolesTab } from './roles-tab.js';

const TABS = ['roles', 'compare', 'log'] as const;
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
 * System settings → Vai trò (docs/design/permissions.md, mục 4; access-redesign.md): tabs Vai trò, So sánh and Lịch sử
 * quyền. The route needs Roles view; Lịch sử quyền needs its own permission, so that tab appears only with it. A
 * person's access lives in their profile (Người dùng › hồ sơ › Quyền); an old `?tab=users` link lands on Vai trò. The tab, role, sub-tab,
 * subsystem and view live in the address, so a reload or a shared link opens the same place. Every change of the
 * address is a navigation, and the page's leave guard asks before one drops an unsaved matrix or assignment draft
 * (review response 5); a subsystem or view change keeps the draft and passes the guard.
 */
export default function PermissionsPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const canLog = useCan({ resource: PERMISSION_LOG, action: 'read' }).can;
  const tabs = TABS.filter((tab) => tab !== 'log' || canLog);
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
            <RolesTab {...controls} rolesRevision={rolesRevision} />
          ) : null}
        </TabsContent>
        <TabsContent value='compare' className='pt-4'>
          {tab === 'compare' ? <CompareTab {...controls} /> : null}
        </TabsContent>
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
