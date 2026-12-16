import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import {
  useAuthorizationRevision,
  useAuthorizationClient,
  type AuthorizationRequirement,
} from '@nocobase/app-plugin-authorization/client';
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useState } from 'react';
import { matchPath, matchRoutes, type RouteObject } from 'react-router';

import { useAccountingStatements } from '#hooks/use-accounting-framework';
import {
  frameworkHiddenKeys,
  frameworkHiddenNames,
} from '#lib/accounting-framework-routes';
import { EMPTY_ARRAY } from '#lib/constants';
import type { ModuleKey } from '#lib/module-map';
import {
  isPersonalSettingsShell,
  withSettingsShell,
} from './settings-shell.js';
import {
  organizeCatalog,
  organizeNavigation,
  settingsCatalog,
  settingsNavigation,
  type SettingsCategory,
  type SettingsModule,
} from '#lib/navigation-transform';
import { arrangeSettingsCatalog } from '#lib/settings-arrangement';

import { canAccess } from './document-view-access.js';
import { isSwitchableRoute } from './feature-routes.js';
import { useFeatures } from '#lib/features';

export interface RouteNavigationItem {
  /** Begin a separate sidebar group before this entry. */
  readonly startGroup?: boolean;
  /** Route keys represented by a single sidebar entry whose content uses tabs. */
  readonly activeRouteKeys?: readonly string[];
  readonly section?: boolean;
  /** A group drawn as one row that opens a panel of its pages, not listed in the column (owner, 2026-12-11). */
  readonly panel?: boolean;
  /** The subsystem whose column holds the entry; its links open the page from there (`#lib/subsystem`). */
  readonly subsystem?: ModuleKey;
  /** The route names of the pages a column's row stands for. */
  readonly pages?: readonly string[];
  /** A row that opens a page narrowed: the query that tells it apart. */
  readonly match?: Readonly<Record<string, string>>;
  /** A translation key: a caption above this row inside its group. */
  readonly heading?: string;
  readonly route: AppClientRegisteredRoute;
  readonly children: readonly RouteNavigationItem[];
}

/**
 * Application change (perf-load round 2, 2026-12-14): the navigation builders are pure functions of the registered routes
 * and the denied set, and the shell asks for the same answer several times in one load (the sidebar, the selection, the
 * command palette, the Home page), about 30 ms each at start-up. The answer is kept per pair of objects, so a new
 * permission answer (a new `denied` set) or a new route tree builds again. Callers must not change what they get back.
 */
function byRoutesAndDenied<T>(
  build: (
    registered: readonly AppClientRegisteredRoute[],
    denied: ReadonlySet<string>,
  ) => T,
): typeof build {
  const kept = new WeakMap<object, WeakMap<object, T>>();
  return (registered, denied) => {
    let byDenied = kept.get(registered);
    if (!byDenied) kept.set(registered, (byDenied = new WeakMap()));
    if (!byDenied.has(denied)) byDenied.set(denied, build(registered, denied));
    return byDenied.get(denied) as T;
  };
}

/**
 * Navigation helpers take the registered routes as they are or already gathered (`withSettingsShell`): settings pages
 * always appear under the application's Settings group.
 */
export const buildRouteNavigation = byRoutesAndDenied(
  function buildRouteNavigation(
    registered: readonly AppClientRegisteredRoute[],
    denied: ReadonlySet<string>,
  ): RouteNavigationItem[] {
    const routes = withSettingsShell(registered);
    // Personal settings open from the account menu, never from the application's menu.
    return organizeNavigation(
      visibleRouteNavigation(routes, denied).filter(
        (item) => !isPersonalSettingsShell(item.route),
      ),
    );
  },
);

/** Every page once under its owner subsystem (`organizeCatalog`): what Ctrl+K and the role editor list. */
export const buildPageNavigation = byRoutesAndDenied(
  function buildPageNavigation(
    registered: readonly AppClientRegisteredRoute[],
    denied: ReadonlySet<string>,
  ): RouteNavigationItem[] {
    return organizeCatalog(
      visibleRouteNavigation(withSettingsShell(registered), denied).filter(
        (item) => !isPersonalSettingsShell(item.route),
      ),
    );
  },
);

/** The settings home's categories and modules the viewer may open (`settingsCatalog`). */
export const buildSettingsCatalog = byRoutesAndDenied(
  function buildSettingsCatalog(
    registered: readonly AppClientRegisteredRoute[],
    denied: ReadonlySet<string>,
  ): SettingsCategory[] {
    const routes = withSettingsShell(registered);
    // Application change: order, short names and the Công ty shortcut of the four groups (`#lib/settings-arrangement`).
    return arrangeSettingsCatalog(
      settingsCatalog(visibleRouteNavigation(routes, denied)),
      routes,
      (route) => !denied.has(routeKey(route)),
    );
  },
);

/** The settings navigation (`settingsNavigation`) the viewer may open. */
export function buildSettingsNavigation(
  registered: readonly AppClientRegisteredRoute[],
  denied: ReadonlySet<string>,
): RouteNavigationItem[] {
  const routes = withSettingsShell(registered);
  return settingsNavigation(buildSettingsCatalog(routes, denied), routes);
}

/**
 * The personal settings navigation the viewer may open: each category under the application's personal settings group a
 * headed section, each page or module one entry, laid out like the system settings navigation.
 */
export function buildPersonalSettingsNavigation(
  registered: readonly AppClientRegisteredRoute[],
  denied: ReadonlySet<string>,
): RouteNavigationItem[] {
  const routes = withSettingsShell(registered);
  const personal = visibleRouteNavigation(routes, denied).find((item) =>
    isPersonalSettingsShell(item.route),
  );
  if (!personal) return [];
  const catalog: SettingsCategory[] = [];
  const loose: SettingsModule[] = [];
  for (const child of personal.children) {
    if (child.route.componentLoader) loose.push(...toModules(child));
    else
      catalog.push({
        route: child.route,
        modules: child.children.flatMap(toModules),
      });
  }
  if (loose.length) catalog.push({ route: personal.route, modules: loose });
  return settingsNavigation(
    catalog.filter((category) => category.modules.length > 0),
    routes,
  );
}

function toModules(item: RouteNavigationItem): SettingsModule[] {
  if (item.route.componentLoader)
    return [{ route: item.route, target: item.route }];
  const target = firstNavigationPage(item.children);
  return target ? [{ route: item.route, target }] : [];
}

/** The first page in a navigation, such as where a settings area's root leads. */
export function firstNavigationPage(
  items: readonly RouteNavigationItem[],
): AppClientRegisteredRoute | undefined {
  for (const item of items) {
    if (item.route.componentLoader) return item.route;
    const nested = firstNavigationPage(item.children);
    if (nested) return nested;
  }
  return undefined;
}

function visibleRouteNavigation(
  routes: readonly AppClientRegisteredRoute[],
  denied: ReadonlySet<string>,
): RouteNavigationItem[] {
  return routes.flatMap((route) => {
    if (denied.has(routeKey(route))) return [];
    const children = visibleRouteNavigation(
      route.children ?? EMPTY_ARRAY,
      denied,
    );
    return route.navigation && (route.componentLoader || children.length)
      ? [{ route, children }]
      : children;
  });
}

export function selectedNavigationId(
  registered: readonly AppClientRegisteredRoute[],
  pathname: string,
  denied: ReadonlySet<string> = new Set(),
  /** The menu the selection is for; defaults to the application's navigation. */
  items: readonly RouteNavigationItem[] = buildRouteNavigation(
    registered,
    denied,
  ),
): string | undefined {
  const routes = withSettingsShell(registered);
  const matches = matchRouteTree(routes, pathname);
  const represented = (
    nodes: readonly RouteNavigationItem[],
  ): AppClientRegisteredRoute | undefined => {
    for (const item of nodes) {
      if (
        item.activeRouteKeys?.some((key) =>
          matches?.some(({ route }) => routeKey(route) === key),
        )
      )
        return item.route;
      const child = represented(item.children);
      if (child) return child;
    }
    return undefined;
  };
  const active = represented(items);
  if (active) return routeKey(active);
  const pages = navigationPages(items);
  const visible = new Set(pages.map(routeKey));
  const selected =
    matches
      ?.map(({ route }) => route)
      .reverse()
      .find(
        (route) =>
          route.componentLoader &&
          route.navigation &&
          visible.has(routeKey(route)),
      ) ??
    (matches
      ? undefined
      : pages
          .filter((route) =>
            matchPath({ path: route.path, end: false }, pathname),
          )
          .sort((a, b) => b.path.length - a.path.length)[0]);
  return selected ? routeKey(selected) : undefined;
}

function navigationPages(
  items: readonly RouteNavigationItem[],
): AppClientRegisteredRoute[] {
  return items.flatMap(({ route, children }) => [
    ...(route.componentLoader ? [route] : []),
    ...navigationPages(children),
  ]);
}

const NONE_DENIED: ReadonlySet<string> = new Set();

export function useRouteNavigation(
  routes: readonly AppClientRegisteredRoute[],
) {
  const client = useAuthorizationClient();
  const api = useApiClient();
  // Recheck mounted menus after session or realtime permission invalidation.
  const revision = useAuthorizationRevision();
  const guards = useMemo(() => {
    const collect = (
      nodes: readonly AppClientRegisteredRoute[],
    ): { id: string; check: AuthorizationRequirement }[] =>
      // `unrestricted` pages are checked like any other: hidden unless the snapshot is unrestricted.
      nodes.flatMap((route) => [
        ...(route.componentLoader && route.authz !== 'skip'
          ? [{ id: routeKey(route), check: route.authz }]
          : []),
        ...collect(route.children ?? EMPTY_ARRAY),
      ]);
    return collect(routes);
  }, [routes]);
  const [result, setResult] = useState<{
    client: typeof client;
    guards: typeof guards;
    revision: number;
    denied: ReadonlySet<string>;
  }>();
  useEffect(() => {
    if (!guards.length) return;
    let active = true;
    void Promise.all(
      guards.map(async ({ id, check }) => {
        try {
          return (await canAccess(api, client, check)) ? undefined : id;
        } catch {
          return id;
        }
      }),
    ).then((ids) => {
      if (active)
        setResult({
          client,
          guards,
          revision,
          denied: new Set(ids.filter((id) => id !== undefined)),
        });
    });
    return () => {
      active = false;
    };
  }, [api, client, guards, revision]);
  // Application change (.agents/rules/features.md): until what is off is known the menu waits with the permissions;
  // when it cannot be read, what a switch could remove is left out.
  const features = useFeatures().status;
  const loading =
    features === 'pending' ||
    Boolean(
      guards.length &&
      (result?.client !== client ||
        result.guards !== guards ||
        result.revision !== revision),
    );
  const unreadHidden = useMemo(() => {
    const keys: string[] = [];
    const walk = (nodes: readonly AppClientRegisteredRoute[]) => {
      for (const route of nodes) {
        if (isSwitchableRoute(route)) keys.push(routeKey(route));
        walk(route.children ?? EMPTY_ARRAY);
      }
    };
    if (features === 'failed') walk(routes);
    return keys;
  }, [features, routes]);
  // Application change (docs/design/accounting-fields/tt133.md 5, .agents/rules/accounting.md "Hai chế độ kế toán"): the statements of the
  // other accounting regime are kept from the viewer like a page the permissions refuse, so the menu shows one set only.
  // The statements also follow the basis of the current fiscal year (bctc-bo-sung.md 1): going concern, not a going concern, micro.
  const statements = useAccountingStatements();
  const regimeHidden = useMemo(
    () =>
      frameworkHiddenKeys(
        routes,
        frameworkHiddenNames(
          statements?.framework,
          statements?.forms.length ? statements.forms : undefined,
        ),
        routeKey,
      ),
    [routes, statements],
  );
  // A stable empty set keeps consumers that memoize on `denied` from recomputing on every render.
  const granted = (guards.length && result?.denied) || NONE_DENIED;
  const denied = useMemo(
    () =>
      regimeHidden.size || unreadHidden.length
        ? new Set([...granted, ...regimeHidden, ...unreadHidden])
        : granted,
    [granted, regimeHidden, unreadHidden],
  );
  return {
    loading,
    items: loading ? [] : buildRouteNavigation(routes, denied),
    denied,
  };
}

/**
 * Application change (performance.md, browser item 15): the matches of an address are remembered per route tree.
 * React Router compiles a pattern for every registered route on each call (7 to 11 ms here), and one navigation asks
 * about eight times (the layout, the breadcrumbs, the command palette, each guarded link).
 */
export function matchRouteTree(
  routes: readonly AppClientRegisteredRoute[],
  pathname: string,
) {
  let cache = MATCHED.get(routes);
  if (!cache) {
    cache = { objects: toRouteObjects(routes), matches: new Map() };
    MATCHED.set(routes, cache);
  }
  if (cache.matches.has(pathname)) return cache.matches.get(pathname);
  const found = matchObjects(cache.objects, pathname);
  // Record addresses are unbounded; the ones asked about together are few.
  if (cache.matches.size >= MATCHED_ADDRESSES)
    cache.matches.delete(cache.matches.keys().next().value!);
  cache.matches.set(pathname, found);
  return found;
}

const MATCHED_ADDRESSES = 50;
const MATCHED = new WeakMap<
  readonly AppClientRegisteredRoute[],
  {
    readonly objects: RouteObject[];
    readonly matches: Map<string, ReturnType<typeof matchObjects>>;
  }
>();

function matchObjects(objects: RouteObject[], pathname: string) {
  return matchRoutes(objects, pathname)?.map((match) => ({
    ...match,
    route: match.route.handle as AppClientRegisteredRoute,
  }));
}

function toRouteObjects(
  nodes: readonly AppClientRegisteredRoute[],
  parentPath = '',
): RouteObject[] {
  return nodes.map((route) => ({
    path: relativeRoutePath(route, parentPath),
    handle: route,
    children: toRouteObjects(
      route.children ?? EMPTY_ARRAY,
      childRouteParentPath(route, parentPath),
    ),
  }));
}

/**
 * A registered route's path relative to its parent's, as the router nests it. Registered paths are absolute; a route at
 * its parent's own path (a group's home page, a pathless group) nests with an empty path.
 */
export function relativeRoutePath(
  route: AppClientRegisteredRoute,
  parentPath: string,
): string {
  if (!parentPath) return route.path;
  if (
    route.path === parentPath ||
    parentPath.startsWith(`${route.path.replace(/\/$/, '')}/`)
  )
    return '';
  return route.path.slice(parentPath === '/' ? 1 : parentPath.length + 1);
}

/** The path a route's children are relative to. */
export function childRouteParentPath(
  route: AppClientRegisteredRoute,
  parentPath: string,
): string {
  return parentPath.startsWith(`${route.path.replace(/\/$/, '')}/`)
    ? parentPath
    : route.path;
}

export function routeKey(route: AppClientRegisteredRoute): string {
  return `${route.packageName}:${route.path}:${route.id}`;
}

/** Pure groups can span shells; a page and its descendants always share their shell. */
export function filterRouteTree(
  routes: readonly AppClientRegisteredRoute[],
  predicate: (route: AppClientRegisteredRoute) => boolean,
): AppClientRegisteredRoute[] {
  return routes.flatMap((route) => {
    if (route.componentLoader) return predicate(route) ? [route] : [];
    const children = filterRouteTree(route.children ?? EMPTY_ARRAY, predicate);
    // A group declared empty, such as a settings category waiting for modules, stays so its title is still known.
    return children.length || !route.children?.length
      ? [{ ...route, children }]
      : [];
  });
}
