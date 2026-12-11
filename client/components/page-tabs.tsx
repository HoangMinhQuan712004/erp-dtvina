import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useMemo, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { ScrollTabs } from '#components/scroll-tabs';
import { Tabs } from '#components/ui/tabs';
import { pageTabsOf } from '#lib/page-tabs';
import { openState } from '#lib/subsystem';

import {
  useRouteAccess,
  useRouteTrail,
  useRouteTree,
} from '../routing/route-context.js';
import { routeKey } from '../routing/route-navigation.js';

function find(
  routes: readonly AppClientRegisteredRoute[],
  name: string,
): AppClientRegisteredRoute | undefined {
  for (const route of routes) {
    if (route.name === name) return route;
    const nested = find(route.children ?? [], name);
    if (nested) return nested;
  }
  return undefined;
}

/**
 * The common tab strip (docs/design/cai-dat-gon.md, "Dải tab chung"; `#lib/page-tabs`), drawn by the App layout above
 * the page. It stays mounted while its tabs are switched, so it never blinks. Only the tabs the viewer may open show;
 * with one left there is no strip. Each tab is a page with its own address.
 */
export function PageTabs(): ReactElement | null {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const trail = useRouteTrail();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const current = pageTabsOf(trail.map(({ route }) => route.name));
  const tabs = useMemo(() => {
    const strip = pageTabsOf(trail.map(({ route }) => route.name))?.strip;
    return strip && !loading
      ? strip.tabs.flatMap((tab) => {
          const route = find(routes, tab.page);
          return route && !denied.has(routeKey(route))
            ? [{ ...tab, route }]
            : [];
        })
      : [];
  }, [trail, routes, denied, loading]);
  const shown = tabs.length > 1;
  // The other tabs' code is fetched ahead, so a switch paints at once.
  useEffect(() => {
    if (!shown) return;
    for (const tab of tabs)
      if (tab.page !== current?.page)
        void tab.route.componentLoader?.().catch(() => undefined);
  }, [shown, tabs, current?.page]);
  if (!current || !shown) return null;
  return (
    <div
      data-slot='page-tabs'
      data-page-tabs={current.strip.key}
      className='shrink-0 px-4 pt-2 sm:px-6 md:px-8'
    >
      <Tabs
        value={current.page}
        onValueChange={(next) => {
          const tab = tabs.find((candidate) => candidate.page === next);
          if (tab && tab.page !== current.page)
            // The page shows in its owner subsystem, as a link from a menu would.
            void navigate(
              tab.search
                ? { pathname: tab.route.path, search: tab.search }
                : tab.route.path,
              { state: openState(null) },
            );
        }}
      >
        <ScrollTabs
          value={current.page}
          label={t(current.strip.title)}
          tabs={tabs.map((tab) => ({ value: tab.page, label: t(tab.title) }))}
        />
      </Tabs>
    </div>
  );
}
