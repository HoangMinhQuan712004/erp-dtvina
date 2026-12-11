import type {
  AppClientRegisteredRoute,
  AppClientRouteComponentModule,
} from '@nocobase/app-client/plugins';
import { useEffect } from 'react';
import { matchPath, useHref } from 'react-router';

import { matchRouteTree } from './route-navigation.js';

type RouteLoader = NonNullable<AppClientRegisteredRoute['componentLoader']>;

/**
 * Application change (docs/design/perf-server.md, "Đợt 4"): one request for a page's module, whoever asks first.
 * `ClientRoute` asks while the permission snapshot is still on its way (it draws the page only once access is
 * allowed), and `prefetchRouteModules` asks for the whole chain of routes the address matches as soon as the session is
 * known, so a page nested under another does not wait for its parent to be drawn, which waited for the permissions.
 * A retry (`attempt` above 0) asks again and replaces what was kept, since a failed import is the reason for it.
 */
const loads = new WeakMap<
  RouteLoader,
  { attempt: number; promise: Promise<AppClientRouteComponentModule> }
>();

export function loadRouteModule(
  loader: RouteLoader,
  attempt = 0,
): Promise<AppClientRouteComponentModule> {
  const known = loads.get(loader);
  if (known && (attempt === 0 || known.attempt === attempt))
    return known.promise;
  const promise = loader();
  // A module nobody is allowed to see is never awaited; its failure is not an unhandled rejection.
  promise.catch(() => undefined);
  loads.set(loader, { attempt, promise });
  return promise;
}

/**
 * Starts loading the module of every route whose path matches `pathname`, and of the routes it sits under, so the
 * downloads run beside the permissions and the page's own first requests instead of after them. It decides nothing
 * about access: a route is still drawn only when `ClientRoute` finds it allowed.
 */
export function prefetchRouteModules(
  routes: readonly AppClientRegisteredRoute[],
  pathname: string,
  ancestors: readonly AppClientRegisteredRoute[] = [],
): void {
  const matched = routes.filter(
    (route) =>
      route.path && matchPath({ path: route.path, end: true }, pathname),
  );
  // Among routes that all fit, the router takes the one without a parameter or a star (`/invoices/new` over
  // `/invoices/:id`); loading the other would fetch a heavy page nobody opens.
  const fixed = matched.filter((route) => !/[:*]/u.test(route.path));
  for (const route of fixed.length ? fixed : matched)
    for (const member of [...ancestors, route])
      if (member.componentLoader) void loadRouteModule(member.componentLoader);
  for (const route of routes)
    if (route.children?.length)
      prefetchRouteModules(route.children, pathname, [...ancestors, route]);
}

/**
 * Application change (.agents/rules/performance.md, browser item 15): resting on, touching or focusing a link starts
 * loading that page's modules, so the click does not wait for them. Matching the address here also leaves it
 * remembered for the click (`matchRouteTree`). Like `prefetchRouteModules`, it decides nothing about access.
 */
export function useLinkPrefetch(
  routes: readonly AppClientRegisteredRoute[],
  enabled: boolean,
): void {
  const base = useHref('/').replace(/\/$/u, '');
  useEffect(() => {
    if (!enabled) return;
    const asked = new Set<string>();
    const warm = (event: Event) => {
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.origin !== window.location.origin) return;
      const { pathname } = link;
      if (base && pathname !== base && !pathname.startsWith(`${base}/`)) return;
      const address = pathname.slice(base.length).replace(/\/+$/u, '') || '/';
      if (asked.has(address)) return;
      asked.add(address);
      for (const { route } of matchRouteTree(routes, address) ?? [])
        if (route.componentLoader) void loadRouteModule(route.componentLoader);
    };
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('focusin', warm);
    return () => {
      document.removeEventListener('pointerover', warm);
      document.removeEventListener('focusin', warm);
    };
  }, [routes, enabled, base]);
}
