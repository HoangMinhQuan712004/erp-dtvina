import { useApiClient, type ApiClient } from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useEffect } from 'react';
import { useHref } from 'react-router';

import { prefetchDrawerSettings } from '#hooks/use-drawer-settings';
import { warmRead } from '#hooks/use-list-data';
import { prefetchTableSettings } from '#hooks/use-table-settings';
import { whenQuiet } from '#lib/when-quiet';

import { loadRouteModule } from './route-modules.js';
import { matchRouteTree } from './route-navigation.js';

/**
 * Application change (.agents/rules/performance.md): opening a new document was a chain, each step waiting for the one
 * before (the page's code, the drawer's settings, the type's description, its form settings). On a list that has a
 * child route `new`, all of it is asked together when nothing else is downloading, and again when the pointer or the focus
 * reaches the link to it. It decides nothing about access: the server checks every read, and the route is still drawn
 * only when allowed.
 */
export function warmCreate(
  api: ApiClient,
  routes: readonly AppClientRegisteredRoute[],
  listAddress: string,
): void {
  const list = matchRouteTree(routes, listAddress)?.at(-1)?.route;
  const create = list?.children?.find((child) =>
    /(^|\/)new$/u.test(child.path),
  );
  if (!list || !create?.componentLoader) return;
  void loadRouteModule(create.componentLoader);
  prefetchDrawerSettings(api, create.name);
  const authz = list.authz;
  const resource = typeof authz === 'object' ? authz.resource.id : undefined;
  if (!resource?.startsWith('doc.')) return;
  const type = resource.slice('doc.'.length);
  warmRead(api, `documents/${type}`);
  prefetchDrawerSettings(api, `documents.${type}`);
  prefetchTableSettings(api, `${type}.short`);
  const area = listAddress.split('/')[1];
  if (area === 'sales' || area === 'purchasing')
    warmRead(api, `${area}/formSettings`);
}

export function useCreateWarmup(
  routes: readonly AppClientRegisteredRoute[],
  pathname: string,
  enabled: boolean,
): void {
  const api = useApiClient();
  const base = useHref('/').replace(/\/$/u, '');

  // The list on screen, once it has everything it asked for.
  useEffect(() => {
    if (!enabled) return;
    return whenQuiet(() => warmCreate(api, routes, pathname));
  }, [api, routes, pathname, enabled]);

  // The link to a new document, from any page: the answers kept from the idle moment may be old by now.
  useEffect(() => {
    if (!enabled) return;
    const warm = (event: Event) => {
      const link = (event.target as Element | null)?.closest?.('a[href]');
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.origin !== window.location.origin) return;
      if (!link.pathname.endsWith('/new')) return;
      warmCreate(api, routes, link.pathname.slice(base.length, -'/new'.length));
    };
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('focusin', warm);
    return () => {
      document.removeEventListener('pointerover', warm);
      document.removeEventListener('focusin', warm);
    };
  }, [api, routes, base, enabled]);
}
