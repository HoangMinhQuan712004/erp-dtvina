import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ShieldCheck } from 'lucide-react';
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import {
  Outlet,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router';

import {
  DataTableConditionFilter,
  matchesConditions,
  type DataTableFilterField,
  type FilterCondition,
} from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import {
  DetailHeader,
  DetailPane,
  DetailSkeleton,
  EmptyLine,
  ListDetail,
  TabBody,
} from '#components/list-detail';
import { Button } from '#components/ui/button';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';

import {
  useRolePermission,
  useSettingsData,
  useSettingsLeave,
} from '../hooks.js';
import {
  clearSubParams,
  HISTORY_PARAMS,
  subOf,
  useAdminItems,
  useCatalog,
  useRoles,
  useTitle,
} from './data.js';
import { GeneralHistory } from './log-tab.js';
import { ModuleAccess, type PermissionLayout } from './matrix/index.js';
import { useMatrixModel } from './matrix/use-model.js';
import type { Catalog, RoleSummary } from './model.js';
import { RoleListPane } from './role-nav.js';
import { RoleView } from './roles-tab.js';

// eslint-disable-next-line react-refresh/only-export-components -- shared with the log route check
export const PERMISSION_LOG = { type: 'settings', id: 'erp.permissionLog' };

export type Go = (
  next: Record<string, string | undefined>,
  replace?: boolean,
) => void;

/** What every view gets from the page: the address, and the one unsaved-changes guard. */
export interface PageControls {
  readonly params: URLSearchParams;
  /** Every navigation that may leave a draft (view, tab, role): asks "Bỏ các thay đổi chưa lưu?" while dirty. */
  readonly go: Go;
  /** A change of what is shown that keeps the draft (a filter, the open module): never asks. */
  readonly safeGo: Go;
  readonly onDirty: (dirty: boolean, busy: boolean) => void;
  readonly registerDiscard: (discard: (() => void) | undefined) => void;
}

const NO_CATALOG: Catalog = { types: [], highRiskActions: [] };

/** What the role dialog (a child route) tells the page. */
export interface PermissionsOutlet {
  readonly onRoleCreated: (key: string) => void;
}

/** What an older link with a preset stands for now (the owner dropped presets on 2026-11-22). */
const LEGACY_PRESETS: Readonly<Record<string, readonly FilterCondition[]>> = {
  unassigned: [{ field: 'holders', op: 'eq', value: '0' }],
};

type View = 'roles' | 'byModule' | 'log';

/**
 * System settings → Vai trò (docs/design/roles-page-ui.md, mục 4 and 5): the first page on the shared list-and-detail
 * pattern. The role list on the left (one line per role, then "Theo module" and "Lịch sử chung"), the role on the
 * right with its sticky head and the tabs Quyền, Người nhận, Lịch sử; no page title, description or page tabs, since
 * the shell's breadcrumb names the page. The view (`tab=roles|byModule|log`, `log` kept from the old page tab), the
 * role, its tab (`sub`) and each tab's own keys live in the address, so a reload or a shared link opens the same place.
 * Every navigation that may drop an unsaved matrix goes through the page's leave guard; a filter or the open module
 * keeps the draft. The list hides while the matrix shows its grid (from 1024px) and in "Theo module", whose tables need
 * the width; the role's name then opens the list.
 */
export default function PermissionsPage(): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const title = useTitle();
  const [params, setParams] = useSearchParams();
  const canLog = useCan({ resource: PERMISSION_LOG, action: 'read' }).can;
  const canCreate = useRolePermission('create');
  const canUpdate = useRolePermission('update');
  const requested = params.get('tab');
  const view: View =
    requested === 'log' && canLog
      ? 'log'
      : requested === 'byModule'
        ? 'byModule'
        : 'roles';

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
  // react-router makes a new `setParams` whenever the search changes. Through a ref `go` stays the same function, so
  // the matrix's handlers (and its 50 memoized rows) do not change each time a filter or the open module is written.
  const setParamsRef = useRef(setParams);
  useLayoutEffect(() => {
    setParamsRef.current = setParams;
  });
  const go = useCallback<Go>(
    (next, replace = false) =>
      setParamsRef.current(
        (current) => {
          const result = new URLSearchParams(current);
          for (const [key, value] of Object.entries(next))
            if (value === undefined) result.delete(key);
            else result.set(key, value);
          return result;
        },
        { replace },
      ),
    [],
  );
  // A safe change (a filter, the open module) keeps the draft: the leave guard lets it through. Changes sent before
  // the page has read the previous one back are merged, since react-router builds each from the last rendered search.
  // Two in a row used to ask "Bỏ các thay đổi?"; the patched navigation guard (.agents/rules/shell.md) fixed that.
  const { allow } = leave;
  const location = useLocation();
  const unreadRef = useRef<Record<string, string | undefined>>({});
  useLayoutEffect(() => {
    unreadRef.current = {};
  }, [location.key]);
  const safeGo = useCallback<Go>(
    (next, replace = true) => {
      unreadRef.current = { ...unreadRef.current, ...next };
      allow();
      go(unreadRef.current, replace);
    },
    [allow, go],
  );
  const controls: PageControls = useMemo(
    () => ({ params, go, safeGo, onDirty, registerDiscard }),
    [params, go, safeGo, onDirty, registerDiscard],
  );

  const roles = useRoles();
  const catalog = useCatalog();
  const admin = useAdminItems();
  const reloadRoles = roles.reload;
  // "Theo module": the left list of modules with how many roles hold each (read only while that view is open).
  const moduleModel = useMatrixModel(
    catalog.data?.data ?? NO_CATALOG,
    admin.items,
  );
  const holders = useSettingsData<{
    data: Record<string, { roles: string[]; people: number }>;
  }>('erp/permissions/moduleAccess/holders', { active: view === 'byModule' });
  const outlet = useMemo<PermissionsOutlet>(
    () => ({ onRoleCreated: () => reloadRoles() }),
    [reloadRoles],
  );

  // The one filter of the role list, Số người nhận (mục 5), in the address like every list's filter.
  const fields = useMemo<DataTableFilterField[]>(
    () => [
      {
        name: 'holders',
        label: t('permissionAdmin.filters.holders'),
        kind: 'integer',
        operators: ['eq', 'gt', 'gte', 'lt', 'lte'],
      },
    ],
    [t],
  );
  const filter = useTableFilterUrlState({
    fields,
    resetKeys: ['role', 'sub'],
    legacyPresets: { conditions: LEGACY_PRESETS },
  });
  const matches = (item: RoleSummary) =>
    matchesConditions(filter.conditions, fields, () => item.recipientCount);
  const list = roles.data?.data;
  const shown = list?.filter(matches);
  const requestedRole = params.get('role');
  const selected =
    list?.find((role) => role.key === requestedRole) ??
    (requestedRole ? undefined : shown?.[0]);
  const missing = Boolean(list && requestedRole && !selected);

  // The matrix says which layout it shows; the grid takes the list's room from 1024px (ListDetail decides by width).
  const [layout, setLayout] = useState<PermissionLayout>('overview');
  const onLayoutChange = useCallback(
    (next: PermissionLayout) => setLayout(next),
    [],
  );
  const onPermissions =
    view === 'roles' &&
    selected !== undefined &&
    subOf(selected, params.get('sub')) === 'permissions';
  const listHidden = onPermissions && layout === 'grid';

  const openCreate = (copy?: string) =>
    void navigate({
      pathname: 'roles/new',
      search: (() => {
        const next = new URLSearchParams(params);
        if (copy) next.set('copy', copy);
        else next.delete('copy');
        return `?${next.toString()}`;
      })(),
    });
  const leaveView = Object.fromEntries(
    HISTORY_PARAMS.map((key) => [key, undefined]),
  );

  const listPane = (
    <RoleListPane
      roles={shown}
      selected={selected?.key}
      view={view}
      title={(role) => title(role.title, role.key)}
      filter={
        <DataTableConditionFilter
          compact
          conditions={{
            fields,
            value: filter.conditions,
            onChange: filter.setConditions,
          }}
        />
      }
      filtered={filter.conditions.length > 0}
      onClearFilter={() => filter.setConditions([])}
      onSelect={(key) =>
        go({ tab: undefined, role: key, sub: undefined, ...clearSubParams() })
      }
      onCreate={canCreate ? () => openCreate() : undefined}
      onRoles={() =>
        go({
          ...clearSubParams(),
          tab: undefined,
          sub: undefined,
          module: undefined,
          role: selected?.key,
        })
      }
      onByModule={() =>
        go({
          ...clearSubParams(),
          ...leaveView,
          tab: 'byModule',
          sub: undefined,
        })
      }
      modules={
        catalog.data
          ? {
              sections: moduleModel.sections,
              holders: holders.data?.data,
              selected: params.get('module') ?? moduleModel.modules[0]?.key,
              // Not `safeGo`: with changes pending the leave guard still asks.
              onPick: (key) => go({ module: key }, true),
            }
          : undefined
      }
      onLog={
        canLog
          ? () =>
              go({
                ...clearSubParams(),
                tab: 'log',
                sub: undefined,
                module: undefined,
              })
          : undefined
      }
    />
  );

  const error = roles.error ?? catalog.error;
  let detail: ReactElement;
  if (view === 'log')
    detail = <GeneralHistory params={params} safeGo={safeGo} />;
  else if (view === 'byModule')
    detail = catalog.data ? (
      <DetailPane label={t('permissionAdmin.page.byModule')}>
        <ModuleAccess
          catalog={catalog.data.data}
          adminItems={admin.items}
          canEdit={canUpdate}
          params={params}
          safeGo={safeGo}
          onDirty={onDirty}
          registerDiscard={registerDiscard}
          onOpenRole={(roleKey, moduleKey) =>
            go({
              ...clearSubParams(),
              tab: undefined,
              module: undefined,
              role: roleKey,
              sub: undefined,
              m: moduleKey,
            })
          }
        />
      </DetailPane>
    ) : (
      <DetailSkeleton />
    );
  else if (error)
    detail = (
      <DetailPane>
        <TabBody>
          <EmptyLine
            tone='error'
            action={
              <Button
                variant='outline'
                size='sm'
                onClick={() => {
                  roles.reload();
                  catalog.reload();
                }}
              >
                {t('settings.retry')}
              </Button>
            }
          >
            {t('permissionAdmin.page.loadFailed')}
          </EmptyLine>
        </TabBody>
      </DetailPane>
    );
  else if (!list || !catalog.data) detail = <DetailSkeleton />;
  else if (selected)
    detail = (
      <RoleView
        key={selected.key}
        role={selected}
        name={title(selected.title, selected.key)}
        catalog={catalog.data.data}
        adminItems={admin.items}
        controls={controls}
        onLayoutChange={onLayoutChange}
        onRolesChanged={reloadRoles}
        onCopy={canCreate ? () => openCreate(selected.key) : undefined}
        onCreate={canCreate ? () => openCreate() : undefined}
        roleCount={roles.data?.data.length}
        onDeleted={() => {
          go({ role: undefined, sub: undefined, ...clearSubParams() }, true);
          reloadRoles();
        }}
      />
    );
  else
    detail = (
      <DetailPane>
        <DetailHeader
          tile={<IconTile icon={ShieldCheck} tone='violet' size={32} />}
          title={t('permissionAdmin.title')}
          switchLabel={t('permissionAdmin.page.switchRole')}
        />
        <TabBody>
          <EmptyLine
            tone={missing ? 'error' : 'muted'}
            action={
              !missing && !list.length && canCreate ? (
                <Button size='sm' onClick={() => openCreate()}>
                  {t('permissionAdmin.role.create')}
                </Button>
              ) : !missing && list.length ? (
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => filter.setConditions([])}
                >
                  {t('permissionAdmin.trail.clear')}
                </Button>
              ) : undefined
            }
          >
            {missing
              ? t('permissionAdmin.errors.ROLE_NOT_FOUND')
              : list.length
                ? t('permissionAdmin.role.filteredEmpty')
                : t('permissionAdmin.page.noRoles')}
          </EmptyLine>
        </TabBody>
      </DetailPane>
    );

  return (
    <>
      <ListDetail
        list={listPane}
        listLabel={t('permissionAdmin.role.listLabel')}
        listHidden={listHidden}
      >
        {detail}
      </ListDetail>
      {leave.dialog}
      <Outlet context={outlet} />
    </>
  );
}
