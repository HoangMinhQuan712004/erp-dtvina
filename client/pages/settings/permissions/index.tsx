import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ShieldCheck } from 'lucide-react';
import {
  useCallback,
  useEffect,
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
import { prefetchRemembered } from '#hooks/use-list-data';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';
import { recall } from '#lib/remembered-answers';

import {
  useRolePermission,
  useSettingsData,
  useSettingsLeave,
} from '../hooks.js';
import {
  clearSubParams,
  HISTORY_PARAMS,
  rolePath,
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

/** An address change the page shows before it writes it. */
interface SoftChange {
  /** The router's search it was made from: once that changes, the change is stale. */
  readonly base: URLSearchParams;
  readonly next: Record<string, string | undefined>;
  readonly replace: boolean;
}
const SOFT_DELAY_MS = 250;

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
  const [routerParams, setParams] = useSearchParams();
  // A change of role, tab or view shows at once and the address follows 250 ms later (see `goSoft` below): the
  // router draws the whole shell again on every address change, and that cost stays off the click's frame.
  const [soft, setSoft] = useState<SoftChange>();
  const params = useMemo(() => {
    if (!soft || soft.base !== routerParams) return routerParams;
    const result = new URLSearchParams(routerParams);
    for (const [key, value] of Object.entries(soft.next))
      if (value === undefined) result.delete(key);
      else result.set(key, value);
    return result;
  }, [routerParams, soft]);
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
  const softRef = useRef<SoftChange | undefined>(undefined);
  const routerParamsRef = useRef(routerParams);
  const dirtyRef = useRef(false);
  useLayoutEffect(() => {
    routerParamsRef.current = routerParams;
    dirtyRef.current = state.dirty || state.busy;
  });
  const softTimerRef = useRef<number | undefined>(undefined);
  const { allow } = leave;
  const location = useLocation();
  const unreadRef = useRef<Record<string, string | undefined>>({});
  useLayoutEffect(() => {
    unreadRef.current = {};
  }, [location.key]);
  const safeGo = useCallback<Go>(
    (next, replace = true) => {
      // An unwritten role or tab change goes out with it, or the write would make it stale.
      const waiting =
        softRef.current?.base === routerParamsRef.current
          ? softRef.current.next
          : undefined;
      window.clearTimeout(softTimerRef.current);
      unreadRef.current = { ...unreadRef.current, ...waiting, ...next };
      allow();
      go(unreadRef.current, replace);
    },
    [allow, go],
  );
  // Every change that may leave a draft goes through the leave guard at once while changes are pending (it asks "Bỏ
  // các thay đổi?" before anything moves). With nothing pending the page state changes first and the address is
  // written once, 250 ms after the last change (quick clicks through several roles make one write). Back and Forward
  // are the router's own: an address change from outside drops the unwritten change.
  const goSoft = useCallback<Go>(
    (next, replace = false) => {
      if (dirtyRef.current) {
        go(next, replace);
        return;
      }
      const old = softRef.current;
      const kept = old?.base === routerParamsRef.current ? old : undefined;
      softRef.current = {
        base: routerParamsRef.current,
        next: { ...kept?.next, ...next },
        replace: (kept?.replace ?? true) && replace,
      };
      setSoft(softRef.current);
      window.clearTimeout(softTimerRef.current);
      softTimerRef.current = window.setTimeout(() => {
        const pending = softRef.current;
        if (pending?.base !== routerParamsRef.current) return;
        go(pending.next, pending.replace);
      }, SOFT_DELAY_MS);
    },
    [go],
  );
  useEffect(() => () => window.clearTimeout(softTimerRef.current), []);
  const controls: PageControls = useMemo(
    () => ({ params, go: goSoft, safeGo, onDirty, registerDiscard }),
    [params, goSoft, safeGo, onDirty, registerDiscard],
  );

  const roles = useRoles();
  const catalog = useCatalog();
  const admin = useAdminItems();
  const reloadRoles = roles.reload;
  // "Theo module": the left list of modules with how many roles hold each (read with the page, so opening Theo mô-đun finds it ready).
  const moduleModel = useMatrixModel(
    catalog.data?.data ?? NO_CATALOG,
    admin.items,
  );
  const holders = useSettingsData<{
    data: Record<string, { roles: string[]; people: number }>;
  }>('erp/permissions/moduleAccess/holders');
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
  // Each role's detail is read ahead, one at a time once the page is quiet, so switching roles finds it remembered
  // (`useListData` with `remember`) instead of waiting for the server (performance.md, 18).
  const api = useApiClient();
  useEffect(() => {
    if (!list || view !== 'roles') return;
    const stop = new AbortController();
    const timer = window.setTimeout(() => {
      void (async () => {
        for (const role of list.slice(0, 24)) {
          if (stop.signal.aborted) return;
          if (recall(api, rolePath(role.key)) === undefined)
            await prefetchRemembered(api, rolePath(role.key), stop.signal);
        }
      })();
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      stop.abort();
    };
  }, [api, list, view]);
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
        goSoft({
          tab: undefined,
          role: key,
          sub: undefined,
          ...clearSubParams(),
        })
      }
      onCreate={canCreate ? () => openCreate() : undefined}
      onRoles={() =>
        goSoft({
          ...clearSubParams(),
          tab: undefined,
          sub: undefined,
          module: undefined,
          role: selected?.key,
        })
      }
      onByModule={() =>
        goSoft({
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
              onPick: (key) => goSoft({ module: key }, true),
            }
          : undefined
      }
      onLog={
        canLog
          ? () =>
              goSoft({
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
            goSoft({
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
          goSoft(
            { role: undefined, sub: undefined, ...clearSubParams() },
            true,
          );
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
